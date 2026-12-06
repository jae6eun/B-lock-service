begin;
alter table public.blocks add column creation_key uuid, add unique(user_id,creation_key), add column activity_type text check (activity_type in ('독서','공부','프로젝트','식사','이동','만남','수면','운동')),
  add column details jsonb not null default '{}' check (jsonb_typeof(details)='object');
grant insert(creation_key,activity_type,details), update(activity_type,details) on public.blocks to authenticated;

alter table public.planner_items add unique (user_id,id);
create table public.block_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  block_id uuid,
  plan_id uuid,
  session_id uuid,
  focused_ms bigint check (focused_ms > 0),
  snapshot jsonb not null,
  unique(user_id,session_id),
  unique(block_id,plan_id),
  foreign key(user_id,block_id) references public.blocks(user_id,id) on delete set null (block_id),
  foreign key(user_id,plan_id) references public.planner_items(user_id,id) on delete set null (plan_id)
);
alter table public.block_sources enable row level security;
revoke all on public.block_sources from public,anon,authenticated,service_role;
grant select,insert(block_id,plan_id,session_id,focused_ms,snapshot) on public.block_sources to authenticated;
create policy own_source on public.block_sources to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));

create function public.save_block_context(target uuid, fields jsonb, additions uuid[], removals uuid[], new_archives jsonb)
returns setof public.blocks language plpgsql security invoker set search_path = '' as $$
declare
  b public.blocks%rowtype;
  item jsonb;
  archive uuid;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  if target is null and fields->>'creation_key' is not null then
    perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || (fields->>'creation_key'),0));
    return query select * from public.blocks where user_id=auth.uid() and creation_key=(fields->>'creation_key')::uuid;
    if found then return; end if;
  end if;
  if target is not null then
    select * into b from public.blocks where id=target and user_id=auth.uid() for update;
    if not found then return; end if;
  end if;
  -- Only explicitly writable columns below are copied into the stored row.
  b := jsonb_populate_record(b,fields);
  if target is null then
    insert into public.blocks(creation_key,activity_name,place_name,starts_at,ends_at,start_is_estimated,end_is_estimated,people,menus,amount_krw,memo,category,activity_type,details)
    values(b.creation_key,b.activity_name,b.place_name,b.starts_at,b.ends_at,b.start_is_estimated,b.end_is_estimated,b.people,b.menus,b.amount_krw,b.memo,b.category,b.activity_type,coalesce(b.details,'{}'))
    returning id into target;
  else
    update public.blocks set activity_name=b.activity_name,place_name=b.place_name,starts_at=b.starts_at,ends_at=b.ends_at,
      start_is_estimated=b.start_is_estimated,end_is_estimated=b.end_is_estimated,people=b.people,menus=b.menus,
      amount_krw=b.amount_krw,memo=b.memo,category=b.category,activity_type=b.activity_type,details=b.details
      where id=target and user_id=auth.uid();
  end if;
  delete from public.archive_links where block_id=target and user_id=auth.uid() and archive_id=any(removals);
  for item in select value from jsonb_array_elements(new_archives) loop
    insert into public.archives(kind,title) values(item->>'kind',item->>'title') returning id into archive;
    additions := array_append(additions,archive);
  end loop;
  insert into public.archive_links(archive_id,block_id)
    select distinct entry,target from unnest(additions) entry on conflict (archive_id,block_id) do nothing;
  if fields->'source'->>'plan' is not null then
    insert into public.block_sources(block_id,plan_id,snapshot)
      select target,p.id,to_jsonb(p)-'user_id' from public.planner_items p
      where p.kind='activity' and p.id=(fields->'source'->>'plan')::uuid and p.user_id=auth.uid();
    if not found then raise foreign_key_violation; end if;
  elsif fields->'source'->>'session' is not null then
    insert into public.block_sources(block_id,session_id,focused_ms,snapshot)
      values(target,(fields->'source'->>'session')::uuid,(fields->'source'->>'focusedMs')::bigint,fields->'source');
  end if;
  return query select * from public.blocks where id=target and user_id=auth.uid();
end $$;
revoke all on function public.save_block_context(uuid,jsonb,uuid[],uuid[],jsonb) from public,anon;
grant execute on function public.save_block_context(uuid,jsonb,uuid[],uuid[],jsonb) to authenticated;
commit;
