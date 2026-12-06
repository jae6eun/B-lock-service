begin;

create table public.planner_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  kind text not null check (kind in ('activity', 'event', 'deadline', 'task')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  day date,
  start_time time,
  end_time time,
  done boolean not null default false,
  check (kind = 'task' or day is not null),
  check (start_time is null or day is not null),
  check (end_time is null or (start_time is not null and end_time >= start_time)),
  check (kind <> 'activity' or (start_time is not null and end_time is not null)),
  check (kind <> 'deadline' or end_time is null),
  check (extract(second from start_time) = 0 and start_time < '24:00'),
  check (extract(second from end_time) = 0 and end_time < '24:00')
);

create table public.archives (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  kind text not null check (kind in ('collection', 'reading', 'travel')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  unique (user_id, id)
);

alter table public.blocks add constraint blocks_owner_and_id unique (user_id, id);

create table public.archive_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  archive_id uuid not null,
  block_id uuid not null,
  unique (archive_id, block_id),
  foreign key (user_id, archive_id) references public.archives(user_id, id) on delete cascade,
  foreign key (user_id, block_id) references public.blocks(user_id, id) on delete cascade
);

create table public.archive_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  archive_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  content text not null check (char_length(btrim(content)) between 1 and 20000),
  foreign key (user_id, archive_id) references public.archives(user_id, id) on delete cascade
);

do $$
declare resource text;
begin
  foreach resource in array array['planner_items', 'archives', 'archive_links', 'archive_notes'] loop
    execute format('alter table public.%I enable row level security', resource);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', resource);
    execute format('grant select, delete on public.%I to authenticated', resource);
    execute format('create policy own_rows on public.%I to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', resource);
    execute format('create index on public.%I (user_id, id)', resource);
  end loop;
end $$;

grant insert (kind, title, day, start_time, end_time), update (kind, title, day, start_time, end_time, done)
  on public.planner_items to authenticated;
grant insert (kind, title) on public.archives to authenticated;
grant insert (archive_id, block_id) on public.archive_links to authenticated;
grant insert (archive_id, title, content) on public.archive_notes to authenticated;

commit;
