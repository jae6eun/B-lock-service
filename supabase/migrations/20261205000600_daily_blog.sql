begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('daily-blog','daily-blog',false,3145728,array['image/jpeg','image/png','image/webp']);

create table public.blog_days (
  user_id uuid not null references auth.users(id), day date not null,
  title text not null default '' check(length(title)<=160), starred boolean not null default false,
  revision bigint not null default 0, primary key(user_id,day)
);
create table public.blog_entries (
  id uuid primary key, user_id uuid not null references auth.users(id), day date not null,
  slot int not null check(slot>=0), position int not null check(position>=0),
  body text check(length(body) between 1 and 60000),
  photo uuid references storage.objects(id) on delete restrict,
  block_id uuid references public.blocks(id) on delete cascade,
  check (num_nonnulls(body,photo)=1 and (block_id is null or photo is not null))
);
create index blog_day_order on public.blog_entries(user_id,day,slot,position);
create index blog_block_photos on public.blog_entries(block_id) where block_id is not null;
create index blog_photo_refs on public.blog_entries(photo) where photo is not null;
alter table public.blog_days enable row level security;
alter table public.blog_entries enable row level security;
revoke all on public.blog_days,public.blog_entries from public,anon,authenticated;
grant select on public.blog_days,public.blog_entries to authenticated;
create policy blog_days_owner on public.blog_days for select to authenticated using(user_id=(select auth.uid()));
create policy blog_entries_owner on public.blog_entries for select to authenticated using(user_id=(select auth.uid()));
create policy blog_photos_read on storage.objects for select to authenticated
 using(bucket_id='daily-blog' and split_part(name,'/',1)=(select auth.uid())::text);
create policy blog_photos_insert on storage.objects for insert to authenticated
 with check(bucket_id='daily-blog' and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f]{64}$'));
create policy blog_photos_remove on storage.objects for delete to authenticated
 using(bucket_id='daily-blog' and split_part(name,'/',1)=(select auth.uid())::text
 and not exists(select from public.blog_entries e where e.photo=storage.objects.id));

create function public.daily_blog_read(d date) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('title',coalesce(m.title,''),'starred',coalesce(m.starred,false),'revision',coalesce(m.revision,0),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'slot',e.slot,'position',e.position,
     'body',e.body,'photo',split_part(o.name,'/',2),'blockId',e.block_id) order by e.slot,e.position,e.id)
     from public.blog_entries e left join storage.objects o on o.id=e.photo
     where e.user_id=auth.uid() and ((e.block_id is null and e.day=d) or exists(
       select from public.blocks b where b.id=e.block_id and b.user_id=auth.uid() and b.delete_after is null
       and (b.starts_at at time zone 'Asia/Seoul')::date<=d
       and ((b.ends_at at time zone 'Asia/Seoul')::date=d and b.starts_at=b.ends_at
            or b.ends_at>(d::timestamp at time zone 'Asia/Seoul'))))), '[]'::jsonb))
 from (select 1) base left join public.blog_days m on m.user_id=auth.uid() and m.day=d
$$;

-- 날짜 단위 버전 비교와 배치 변경을 한 트랜잭션으로 묶는다.
create function public.daily_blog_write(d date, expected bigint, change jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); op text:=change->>'op'; target uuid:=(change->>'id')::uuid;
 block_key uuid:=(change->>'blockId')::uuid; asset uuid; current_version bigint;
 old_entry public.blog_entries; item jsonb; n int:=0; ids uuid[]:='{}';
begin
 if u is null or d is null or expected is null then raise insufficient_privilege; end if;
 insert into public.blog_days(user_id,day) values(u,d) on conflict do nothing;
 select revision into current_version from public.blog_days where user_id=u and day=d for update;
 if expected<>current_version then raise exception using errcode='40001',message='changed'; end if;
 if op='meta' then
   update public.blog_days set title=coalesce(change->>'title',title),starred=coalesce((change->>'starred')::boolean,starred)
    where user_id=u and day=d;
 elsif op in ('save','remove','move') then
   select * into old_entry from public.blog_entries where id=target and user_id=u for update;
   if found then
     if old_entry.block_id is null and old_entry.day<>d then raise insufficient_privilege; end if;
     if op='save' and old_entry.block_id is distinct from block_key then raise insufficient_privilege; end if;
     if old_entry.photo is not null and op in ('save','remove') and not exists(
       select from storage.objects where id=old_entry.photo and bucket_id='daily-blog' and name=u::text||'/'||(change->>'previousPhoto'))
       then raise exception using errcode='40001',message='changed'; end if;
     block_key:=old_entry.block_id;
   elsif op='save' and (change->>'editing')::boolean is true then
     raise exception using errcode='40001',message='changed';
   elsif op<>'save' then raise no_data_found;
   end if;
   if block_key is not null and not exists(select from public.blocks where id=block_key and user_id=u
     and delete_after is null and (starts_at at time zone 'Asia/Seoul')::date<=d
     and (ends_at>(d::timestamp at time zone 'Asia/Seoul') or starts_at=ends_at and (starts_at at time zone 'Asia/Seoul')::date=d))
     then raise insufficient_privilege; end if;
   if op='remove' then delete from public.blog_entries where user_id=u and id=target;
   elsif op='save' then
     if change->>'photo' is not null then
       select id into strict asset from storage.objects where bucket_id='daily-blog'
         and name=u::text||'/'||(change->>'photo') for key share;
     end if;
     if old_entry.id is null then
       insert into public.blog_entries(id,user_id,day,block_id,photo,body,slot,position)
        values(target,u,d,block_key,asset,change->>'body',0,0);
     else
       update public.blog_entries set body=change->>'body',photo=asset where id=target and user_id=u;
     end if;
   end if;
   if change ? 'order' then
     for item in select value from jsonb_array_elements(change->'order') loop
       if (item->>'id')::uuid=any(ids) then raise invalid_parameter_value; end if;
       update public.blog_entries set slot=(item->>'slot')::int,position=n
         where id=(item->>'id')::uuid and user_id=u and day=d and block_id is null;
       if not found then raise insufficient_privilege; end if;
       ids:=array_append(ids,(item->>'id')::uuid); n:=n+1;
     end loop;
     if n<>(select count(*) from public.blog_entries where user_id=u and day=d and block_id is null)
       then raise invalid_parameter_value; end if;
   end if;
 else raise invalid_parameter_value;
 end if;
 update public.blog_days set revision=revision+1 where user_id=u and day=d;
 return public.daily_blog_read(d);
end $$;
revoke all on function public.daily_blog_read(date),public.daily_blog_write(date,bigint,jsonb) from public,anon;
grant execute on function public.daily_blog_read(date),public.daily_blog_write(date,bigint,jsonb) to authenticated;
-- 중단된 업로드와 Block 삭제로 남은 파일은 소유자가 Blog를 다시 열 때 Storage API로 정리한다.
create function public.daily_blog_unused() returns table(hash text)
language sql stable security invoker set search_path='' as $$
 select split_part(o.name,'/',2) from storage.objects o where o.bucket_id='daily-blog'
 and split_part(o.name,'/',1)=auth.uid()::text and o.created_at<now()-interval '1 day'
 and not exists(select from public.blog_entries e where e.photo=o.id)
 order by o.created_at limit 20
$$;
revoke all on function public.daily_blog_unused() from public,anon;
grant execute on function public.daily_blog_unused() to authenticated;
commit;
