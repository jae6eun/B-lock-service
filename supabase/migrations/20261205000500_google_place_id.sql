begin;
alter table public.blocks add column google_place_id text
  check (length(google_place_id) <= 1024 and google_place_id ~ '^[A-Za-z0-9_-]+$');
alter table public.blocks drop constraint blocks_has_activity_or_place,
  add constraint blocks_has_activity_or_place check (
    coalesce(activity_name,'') ~ '[^[:space:]]' or
    coalesce(place_name,'') ~ '[^[:space:]]' or google_place_id is not null);
grant insert (google_place_id), update (google_place_id) on public.blocks to authenticated;
create index blocks_user_google_place on public.blocks(user_id,google_place_id)
  where google_place_id is not null;

create or replace function public.save_block_context(target uuid, fields jsonb, additions uuid[], removals uuid[], new_archives jsonb)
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
    insert into public.blocks(creation_key,activity_name,place_name,google_place_id,starts_at,ends_at,start_is_estimated,end_is_estimated,people,menus,amount_krw,memo,category,activity_type,details)
    values(b.creation_key,b.activity_name,b.place_name,b.google_place_id,b.starts_at,b.ends_at,b.start_is_estimated,b.end_is_estimated,b.people,b.menus,b.amount_krw,b.memo,b.category,b.activity_type,coalesce(b.details,'{}'))
    returning id into target;
  else
    update public.blocks set activity_name=b.activity_name,place_name=b.place_name,google_place_id=b.google_place_id,starts_at=b.starts_at,ends_at=b.ends_at,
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
    perform 1 from public.planner_items where id=(fields->'source'->>'plan')::uuid and user_id=auth.uid() for update;
    if exists(select 1 from public.block_sources where plan_id=(fields->'source'->>'plan')::uuid and user_id=auth.uid() and block_id is distinct from target) then
      raise unique_violation;
    end if;
    insert into public.block_sources(block_id,plan_id,snapshot)
      select target,p.id,to_jsonb(p)-'user_id' from public.planner_items p
      where p.kind<>'deadline' and p.id=(fields->'source'->>'plan')::uuid and p.user_id=auth.uid();
    if not found then raise foreign_key_violation; end if;
    update public.planner_items set done=true,outcome='recorded' where id=(fields->'source'->>'plan')::uuid and user_id=auth.uid();
  elsif fields->'source'->>'session' is not null then
    insert into public.block_sources(block_id,session_id,focused_ms,snapshot)
      values(target,(fields->'source'->>'session')::uuid,(fields->'source'->>'focusedMs')::bigint,fields->'source');
  end if;
  return query select * from public.blocks where id=target and user_id=auth.uid();
end $$;
commit;
