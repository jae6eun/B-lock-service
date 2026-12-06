begin;
-- Legacy kinds remain readable. New schedules may have neither date nor time.
alter table public.planner_items drop constraint planner_items_kind_check,
 drop constraint planner_items_check;
alter table public.planner_items add check(kind in ('schedule','deadline','activity','event','task')),
 add check(kind in ('schedule','task') or day is not null);
create table public.plan_series (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id),
 rule jsonb not null,
 unique(user_id,id)
);
alter table public.plan_series enable row level security;
revoke all on public.plan_series from public,anon,authenticated;
grant select,insert(rule) on public.plan_series to authenticated;
create policy own_series on public.plan_series to authenticated
 using(user_id=auth.uid()) with check(user_id=auth.uid());
alter table public.planner_items
 add column series_id uuid,
 add column occurrence_day date,
 add column draft jsonb not null default '{}' check(jsonb_typeof(draft)='object'),
 add column outcome text not null default 'pending' check(outcome in ('pending','skipped','later','recorded')),
 add foreign key(user_id,series_id) references public.plan_series(user_id,id),
 add unique(series_id,occurrence_day);
grant insert(series_id,occurrence_day,draft),update(draft,outcome) on public.planner_items to authenticated;

-- The entire series is created in one transaction. A date or count bounds generation.
create function public.create_plan_series(item jsonb, rule jsonb) returns setof public.planner_items
language plpgsql security invoker set search_path='' as $$
declare sid uuid; first_day date := (item->>'day')::date; d date := first_day;
 n integer := 0; step integer := 0; cutoff date := (rule->>'until')::date;
 maximum integer := (rule->>'count')::integer; freq text := rule->>'frequency';
begin
 if first_day is null or freq is null or freq not in ('daily','weekly','monthly','yearly')
 or (maximum is null and cutoff is null) or maximum not between 1 and 1000 or cutoff<first_day
 then raise invalid_parameter_value; end if;
 insert into public.plan_series(rule) values(rule) returning id into sid;
 loop
   exit when d>cutoff or n>=maximum;
   if freq<>'weekly' or (coalesce(jsonb_array_length(rule->'weekdays'),0)=0 and extract(isodow from d)=extract(isodow from first_day))
      or (rule->'weekdays') @> jsonb_build_array(extract(isodow from d)::int) then
     n:=n+1;
     if n>1000 then raise invalid_parameter_value; end if;
     return query insert into public.planner_items(kind,title,day,start_time,end_time,series_id,occurrence_day,draft)
       values(item->>'kind',item->>'title',d,(item->>'start_time')::time,(item->>'end_time')::time,sid,d,coalesce(item->'draft','{}')) returning *;
   end if;
   step:=step+1;
   if step>10000 then raise invalid_parameter_value; end if;
   d:=case freq when 'monthly' then (first_day+make_interval(months=>step))::date
     when 'yearly' then (first_day+make_interval(years=>step))::date else first_day+step end;
 end loop;
 if n=0 then raise invalid_parameter_value; end if;
end $$;

create function public.change_plan_scope(target uuid, scope text, patch jsonb, removing boolean)
returns setof public.planner_items language plpgsql security invoker set search_path='' as $$
declare base public.planner_items%rowtype;
begin
 select * into base from public.planner_items where id=target and user_id=auth.uid() for update;
 if not found then return; end if;
 if scope not in ('one','future','all') or scope is null then raise invalid_parameter_value; end if;
 if removing then
   delete from public.planner_items where user_id=auth.uid() and (id=target or
     (series_id=base.series_id and (scope='all' or (scope='future' and occurrence_day>=base.occurrence_day))));
 else
   update public.planner_items set title=case when base.title is distinct from patch->>'title' then patch->>'title' else title end,
     kind=case when base.kind is distinct from patch->>'kind' then patch->>'kind' else kind end,
     day=case when base.series_id is null then (patch->>'day')::date else day+((patch->>'day')::date-base.day) end,
     start_time=case when base.start_time is distinct from (patch->>'start_time')::time then (patch->>'start_time')::time else start_time end,
     end_time=case when base.end_time is distinct from (patch->>'end_time')::time then (patch->>'end_time')::time else end_time end,
     draft=case when id=target then coalesce(patch->'draft',draft) when patch->'draft' ? 'place' and base.draft->>'place' is distinct from patch->'draft'->>'place' then jsonb_set(draft,'{place}',patch->'draft'->'place') else draft end
   where user_id=auth.uid() and (id=target or (series_id=base.series_id and
     (scope='all' or (scope='future' and occurrence_day>=base.occurrence_day))));
 end if;
 if not removing then select * into base from public.planner_items where id=target; end if;
 return next base;
end $$;
revoke all on function public.create_plan_series(jsonb,jsonb),public.change_plan_scope(uuid,text,jsonb,boolean) from public,anon;
grant execute on function public.create_plan_series(jsonb,jsonb),public.change_plan_scope(uuid,text,jsonb,boolean) to authenticated;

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
