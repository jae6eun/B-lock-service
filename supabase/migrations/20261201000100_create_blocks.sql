begin;

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  activity_name text,
  place_name text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  start_is_estimated boolean not null,
  end_is_estimated boolean not null,
  people text[],
  menus text[],
  amount_krw numeric,
  memo text,
  constraint blocks_has_activity_or_place check (
    coalesce(activity_name, '') ~ '[^[:space:]]'
    or coalesce(place_name, '') ~ '[^[:space:]]'
  ),
  constraint blocks_minute_precision check (
    isfinite(starts_at) and isfinite(ends_at)
    and extract(second from starts_at at time zone 'UTC') = 0
    and extract(second from ends_at at time zone 'UTC') = 0
  ),
  -- 현재 임시 폼과 동일하게 같은 시각은 허용한다.
  constraint blocks_time_order check (ends_at >= starts_at),
  constraint blocks_amount_krw check (
    amount_krw >= 0
    and amount_krw < 'Infinity'::numeric
    and amount_krw = trunc(amount_krw)
  )
);

create index blocks_user_starts_at_idx on public.blocks (user_id, starts_at);

alter table public.blocks enable row level security;
revoke all on table public.blocks from public, anon, authenticated, service_role;
grant select on table public.blocks to authenticated;
grant insert (
  activity_name, place_name, starts_at, ends_at,
  start_is_estimated, end_is_estimated, people, menus, amount_krw, memo
) on table public.blocks to authenticated;

create policy blocks_select_own on public.blocks
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy blocks_insert_own on public.blocks
  for insert to authenticated
  with check (user_id = (select auth.uid()));

commit;
