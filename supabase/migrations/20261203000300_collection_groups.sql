begin;

create table public.collection_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  unique (user_id, id)
);
alter table public.collection_groups enable row level security;
revoke all on public.collection_groups from public, anon, authenticated, service_role;
grant select, insert (title) on public.collection_groups to authenticated;
create policy groups_own on public.collection_groups to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.archives add column group_id uuid,
  add constraint collection_group_kind check (group_id is null or kind = 'collection'),
  add foreign key (user_id, group_id) references public.collection_groups(user_id, id);
grant insert (group_id), update (group_id) on public.archives to authenticated;
commit;
