begin;

create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null check(length(trim(title)) between 1 and 160),
  strict_mode boolean not null,
  target_ms bigint check(target_ms between 60000 and 86400000),
  plan_id uuid,
  logbook_id uuid,
  -- Alternating start / pause / resume timestamps in epoch milliseconds.
  marks bigint[] not null,
  ended_ms bigint,
  foreign key(user_id,plan_id) references public.planner_items(user_id,id) on delete set null(plan_id),
  foreign key(user_id,logbook_id) references public.archives(user_id,id) on delete set null(logbook_id)
);
create unique index focus_one_active on public.focus_sessions(user_id) where ended_ms is null;
alter table public.focus_sessions enable row level security;
revoke all on public.focus_sessions from public,anon,authenticated;
grant select on public.focus_sessions to authenticated;
create policy focus_owner on public.focus_sessions for select to authenticated using(user_id=auth.uid());

create function public.focus_elapsed(marks bigint[], stop_ms bigint) returns bigint
language sql immutable set search_path='' as $$
  select sum(least(coalesce(marks[i+1],stop_ms),stop_ms)-marks[i])::bigint
  from generate_series(1,cardinality(marks),2) i
$$;

create function public.focus_command(action text, session uuid, options jsonb)
returns public.focus_sessions language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid(); s public.focus_sessions; t bigint; due bigint; running boolean;
begin
  if uid is null then raise insufficient_privilege; end if;
  if action='start' then
    if options->>'plan' is not null and not exists(select from public.planner_items where user_id=uid and id=(options->>'plan')::uuid and kind<>'deadline') then raise foreign_key_violation; end if;
    if options->>'logbook' is not null and not exists(select from public.archives where user_id=uid and id=(options->>'logbook')::uuid and kind='collection') then raise foreign_key_violation; end if;
    t:=floor(extract(epoch from clock_timestamp())*1000);
    insert into public.focus_sessions(id,user_id,title,strict_mode,target_ms,plan_id,logbook_id,marks)
      values(session,uid,options->>'title',(options->>'strict')::boolean,(options->>'target')::bigint,
        (options->>'plan')::uuid,(options->>'logbook')::uuid,array[t]) returning * into s;
    return s;
  end if;
  select * into strict s from public.focus_sessions where id=session and user_id=uid for update;
  if s.ended_ms is not null then return s; end if;
  running:=cardinality(s.marks)%2=1;
  t:=greatest(s.marks[cardinality(s.marks)],floor(extract(epoch from clock_timestamp())*1000)::bigint);
  if running and s.target_ms is not null then
    due:=t+s.target_ms-public.focus_elapsed(s.marks,t);
  end if;
  if t>=due then s.ended_ms:=due;
  elsif action='stop' then s.ended_ms:=t;
  elsif action='pause' and running and not s.strict_mode then s.marks:=array_append(s.marks,t);
  elsif action='resume' and not running then s.marks:=array_append(s.marks,t);
  elsif action='sync' then return s;
  else raise invalid_parameter_value;
  end if;
  update public.focus_sessions set marks=s.marks,ended_ms=s.ended_ms where id=s.id;
  return s;
end $$;
revoke all on function public.focus_command(text,uuid,jsonb) from public,anon;
grant execute on function public.focus_command(text,uuid,jsonb) to authenticated;

alter table public.block_sources drop constraint block_sources_focused_ms_check;
alter table public.block_sources add check(focused_ms >= 0);
-- Existing historical source rows stay readable. New links must reference a finished, owned session.
create function public.attach_focus_source() returns trigger language plpgsql security invoker set search_path='' as $$
declare s public.focus_sessions; b public.blocks;
begin
  if new.session_id is null then return new; end if;
  select * into strict s from public.focus_sessions where id=new.session_id and user_id=auth.uid() and ended_ms is not null;
  select * into strict b from public.blocks where id=new.block_id and user_id=auth.uid() for update;
  if exists(select from public.block_sources where block_id=b.id and session_id is not null) then raise unique_violation; end if;
  if b.starts_at<>date_trunc('minute',to_timestamp(s.marks[1]/1000.0))
     or b.ends_at<>date_trunc('minute',to_timestamp(s.ended_ms/1000.0)) then raise invalid_parameter_value; end if;
  new.focused_ms:=public.focus_elapsed(s.marks,s.ended_ms);
  new.snapshot:=jsonb_build_object('marks',s.marks,'endedMs',s.ended_ms,'title',s.title,'plan',s.plan_id);
  if s.logbook_id is not null then
    insert into public.archive_links(archive_id,block_id) values(s.logbook_id,b.id) on conflict(archive_id,block_id) do nothing;
  end if;
  return new;
end $$;
create trigger attach_focus before insert on public.block_sources for each row execute function public.attach_focus_source();
create view public.focus_history with (security_invoker=true) as
  select f.*, (src.id is not null) as recorded from public.focus_sessions f
  left join public.block_sources src on src.user_id=f.user_id and src.session_id=f.id;
revoke all on public.focus_history from public,anon,authenticated;
grant select on public.focus_history to authenticated;
-- Resolve a timer that expired while all browser tabs were closed.
create function public.focus_page(page_offset integer) returns setof public.focus_history
language plpgsql security invoker set search_path='' as $$
declare active uuid;
begin
  if page_offset < 0 or page_offset is null then raise invalid_parameter_value; end if;
  if page_offset=0 then
    select id into active from public.focus_sessions
      where user_id=auth.uid() and ended_ms is null and target_ms is not null and cardinality(marks)%2=1;
    if found then perform public.focus_command('sync',active,'{}'); end if;
  end if;
  return query select * from public.focus_history where user_id=auth.uid()
    order by ended_ms desc nulls first,id desc limit 100 offset page_offset;
end $$;
revoke all on function public.focus_page(integer) from public,anon;
grant execute on function public.focus_page(integer) to authenticated;
commit;
