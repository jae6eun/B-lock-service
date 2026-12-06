begin;
alter table public.blog_entries
  add column paired_text_id uuid unique references public.blog_entries(id) on delete set null,
  add column deletion_batch uuid,
  add column delete_after timestamptz,
  add check (paired_text_id is null or (photo is not null and block_id is null)),
  add check ((deletion_batch is null) = (delete_after is null));
create index blog_pending_removal on public.blog_entries(delete_after) where delete_after is not null;

create or replace function public.daily_blog_read(d date) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('title',coalesce(m.title,''),'starred',coalesce(m.starred,false),'revision',coalesce(m.revision,0),
   'undo',coalesce((select jsonb_agg(jsonb_build_object('id',batch,'until',until_at)) from
     (select distinct deletion_batch as batch,delete_after as until_at from public.blog_entries
      where user_id=auth.uid() and day=d and delete_after>clock_timestamp()) pending),'[]'::jsonb),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'slot',e.slot,'position',e.position,
     'textId',e.paired_text_id,'body',e.body,'photo',split_part(o.name,'/',2),'blockId',e.block_id) order by e.slot,e.position,e.id)
     from public.blog_entries e left join storage.objects o on o.id=e.photo
     where e.delete_after is null and e.user_id=auth.uid() and ((e.block_id is null and e.day=d) or exists(
       select from public.blocks b where b.id=e.block_id and b.user_id=auth.uid() and b.delete_after is null
       and (b.starts_at at time zone 'Asia/Seoul')::date<=d
       and ((b.ends_at at time zone 'Asia/Seoul')::date=d and b.starts_at=b.ends_at
            or b.ends_at>(d::timestamp at time zone 'Asia/Seoul'))))), '[]'::jsonb))
 from (select 1) base left join public.blog_days m on m.user_id=auth.uid() and m.day=d
$$;

-- 날짜 단위 버전 비교와 배치 변경을 한 트랜잭션으로 묶는다.
create or replace function public.daily_blog_write(d date, expected bigint, change jsonb) returns jsonb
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
 elsif op in ('pair','unpair','removeRow','undo') then
   if op='undo' then
     update public.blog_entries set deletion_batch=null,delete_after=null
      where user_id=u and day=d and deletion_batch=target and delete_after>statement_timestamp();
     if not found then raise invalid_parameter_value; end if;
   else
     select * into strict old_entry from public.blog_entries where id=target and user_id=u and day=d
       and photo is not null and block_id is null and delete_after is null for update;
     if op='pair' then
       if old_entry.paired_text_id is not null then raise invalid_parameter_value; end if;
       select id into strict asset from public.blog_entries where id=(change->>'textId')::uuid and user_id=u
         and day=d and body is not null and block_id is null and delete_after is null for update;
       update public.blog_entries set paired_text_id=asset where id=target;
       -- Reserve a real position after the photo so unlinking keeps the visible order.
       update public.blog_entries set position=position+1 where user_id=u and day=d and block_id is null
         and slot=old_entry.slot and position>old_entry.position and id<>asset;
       update public.blog_entries set slot=old_entry.slot,position=old_entry.position+1 where id=asset;
     elsif op='unpair' then
       update public.blog_entries set paired_text_id=null where id=target;
     else
       if old_entry.paired_text_id is null then raise invalid_parameter_value; end if;
       update public.blog_entries set deletion_batch=target,delete_after=statement_timestamp()+interval '8 seconds'
         where id in (target,old_entry.paired_text_id) and user_id=u and day=d and delete_after is null;
       get diagnostics n=row_count;
       if n<>2 then raise invalid_parameter_value; end if;
     end if;
   end if;
 elsif op in ('save','remove','move') then
   select * into old_entry from public.blog_entries where id=target and user_id=u for update;
   if found then
     if old_entry.delete_after is not null then raise invalid_parameter_value; end if;
     if old_entry.block_id is null and old_entry.day<>d then raise insufficient_privilege; end if;
     if op='save' and (old_entry.photo is null) <> (change->>'photo' is null) then raise invalid_parameter_value; end if;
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
   if op='remove' and block_key is null then
     update public.blog_entries set deletion_batch=target,delete_after=statement_timestamp()+interval '8 seconds' where id=target;
   elsif op='remove' then delete from public.blog_entries where user_id=u and id=target;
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
         where id=(item->>'id')::uuid and user_id=u and day=d and block_id is null and delete_after is null;
       if not found then raise insufficient_privilege; end if;
       ids:=array_append(ids,(item->>'id')::uuid); n:=n+1;
     end loop;
     if n<>(select count(*) from public.blog_entries where user_id=u and day=d and block_id is null and delete_after is null)
       then raise invalid_parameter_value; end if;
   end if;
 else raise invalid_parameter_value;
 end if;
 update public.blog_days set revision=revision+1 where user_id=u and day=d;
 return public.daily_blog_read(d);
end $$;
revoke all on function public.daily_blog_read(date),public.daily_blog_write(date,bigint,jsonb) from public,anon;
grant execute on function public.daily_blog_read(date),public.daily_blog_write(date,bigint,jsonb) to authenticated;
select cron.schedule('b-lock-finalize-blog-deletions','* * * * *',
  'delete from public.blog_entries where delete_after <= clock_timestamp()');
commit;
