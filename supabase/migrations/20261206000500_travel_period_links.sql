begin;

-- Both dates are inclusive Korean calendar dates. Even a partial overlap with a
-- second trip makes the choice ambiguous.
create function public.travel_covering(first_day date,last_day date) returns uuid
language sql stable security invoker set search_path='' as $$
  select case when count(*)=1 and bool_and(departure_date<=first_day and end_date>=last_day)
    then (array_agg(id))[1] end
  from public.archives where user_id=auth.uid() and kind='travel' and first_day<=last_day
    and departure_date<=last_day and end_date>=first_day
$$;

create function public.link_new_travel_block() returns trigger
language plpgsql security invoker set search_path='' as $$
declare trip uuid;
begin
  if new.user_id<>auth.uid() or new.details->>'여행 연결 선택'='직접' then return null; end if;
  if exists(select from public.archive_links l join public.archives a on a.id=l.archive_id
    where l.block_id=new.id and a.kind='travel') then return null; end if;
  trip:=public.travel_covering((new.starts_at at time zone 'Asia/Seoul')::date,(new.ends_at at time zone 'Asia/Seoul')::date);
  if trip is not null then
    insert into public.archive_links(archive_id,block_id) values(trip,new.id) on conflict(archive_id,block_id) do nothing;
  end if;
  return null;
end $$;
-- Wait for explicit links and newly registered trips in the same Block save.
create constraint trigger travel_on_block_insert after insert on public.blocks
deferrable initially deferred for each row execute function public.link_new_travel_block();

create function public.link_new_travel_plan() returns trigger
language plpgsql security invoker set search_path='' as $$
declare trip uuid; ids jsonb:=coalesce(new.draft->'archiveIds','[]');
begin
  if new.kind='deadline' or new.day is null or new.user_id<>auth.uid()
    or new.draft->'details'->>'여행 연결 선택'='직접'
    or exists(select from public.archives a where a.kind='travel' and ids ? a.id::text)
    or exists(select from jsonb_array_elements(coalesce(new.draft->'newArchives','[]')) x where x->>'kind'='travel')
    then return new; end if;
  trip:=public.travel_covering(new.day,new.day+coalesce((new.draft->>'endOffset')::int,0));
  if trip is not null then
    new.draft:=coalesce(new.draft,'{}') || jsonb_build_object('archiveIds',ids||jsonb_build_array(trip),
      'details',coalesce(new.draft->'details','{}')||jsonb_build_object('자동 연결 여행',trip));
  end if;
  return new;
end $$;
create trigger travel_on_plan_insert before insert on public.planner_items
for each row execute function public.link_new_travel_plan();

revoke all on function public.travel_covering(date,date),public.link_new_travel_plan(),public.link_new_travel_block() from public,anon;
grant execute on function public.travel_covering(date,date) to authenticated;
commit;
