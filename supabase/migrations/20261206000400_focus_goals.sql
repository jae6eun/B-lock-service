begin;
alter table public.focus_sessions
  add column mode text check(mode in ('timer','stopwatch')),
  add column goal_notified boolean not null default false;
alter table public.focus_sessions drop constraint focus_sessions_target_ms_check,
  add check(target_ms between 60000 and 9007199254740991);
create or replace function public.focus_command(action text, session uuid, options jsonb)
returns public.focus_sessions language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid(); s public.focus_sessions; t bigint; running boolean;
begin
  if uid is null then raise insufficient_privilege; end if;
  if action='start' then
    if options->>'mode'='timer' and options->>'target' is null then raise invalid_parameter_value; end if;
    if options->>'plan' is not null and not exists(select from public.planner_items where user_id=uid and id=(options->>'plan')::uuid and kind<>'deadline') then raise foreign_key_violation; end if;
    if options->>'logbook' is not null and not exists(select from public.archives where user_id=uid and id=(options->>'logbook')::uuid and kind='collection') then raise foreign_key_violation; end if;
    t:=floor(extract(epoch from clock_timestamp())*1000);
    insert into public.focus_sessions(id,user_id,title,strict_mode,target_ms,mode,plan_id,logbook_id,marks)
      values(session,uid,options->>'title',(options->>'strict')::boolean,(options->>'target')::bigint,coalesce(options->>'mode',case when options->>'target' is null then 'stopwatch' else 'timer' end),
        (options->>'plan')::uuid,(options->>'logbook')::uuid,array[t]) returning * into s;
    return s;
  end if;
  select * into strict s from public.focus_sessions where id=session and user_id=uid for update;
  if s.ended_ms is not null then return s; end if;
  running:=cardinality(s.marks)%2=1;
  t:=greatest(s.marks[cardinality(s.marks)],floor(extract(epoch from clock_timestamp())*1000)::bigint);
  if action='stop' then s.ended_ms:=t;
  elsif action='pause' and running and not s.strict_mode then s.marks:=array_append(s.marks,t);
  elsif action='resume' and not running then s.marks:=array_append(s.marks,t);
  elsif action='sync' then return s;
  else raise invalid_parameter_value;
  end if;
  update public.focus_sessions set marks=s.marks,ended_ms=s.ended_ms where id=s.id;
  return s;
end $$;

create or replace view public.focus_history with (security_invoker=true) as
  select f.id,f.user_id,f.title,f.strict_mode,f.target_ms,f.plan_id,f.logbook_id,f.marks,f.ended_ms,
    (src.id is not null) as recorded,
    coalesce(f.mode,case when f.target_ms is null then 'stopwatch' else 'timer' end) as mode,f.goal_notified
  from public.focus_sessions f left join public.block_sources src on src.user_id=f.user_id and src.session_id=f.id;

create or replace function public.focus_page(page_offset integer) returns setof public.focus_history
language plpgsql security invoker set search_path='' as $$
begin
  if page_offset < 0 or page_offset is null then raise invalid_parameter_value; end if;
  return query select * from public.focus_history where user_id=auth.uid()
    order by ended_ms desc nulls first,id desc limit 100 offset page_offset;
end $$;

-- Concurrent tabs compete for one notification, using the database clock and pause history.
create function public.claim_focus_goal(session uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  update public.focus_sessions set goal_notified=true
    where id=session and user_id=auth.uid() and ended_ms is null and not goal_notified
    and public.focus_elapsed(marks,floor(extract(epoch from clock_timestamp())*1000)::bigint)>=target_ms;
  return found;
end $$;
revoke all on function public.claim_focus_goal(uuid) from public,anon;
grant execute on function public.claim_focus_goal(uuid) to authenticated;
commit;
