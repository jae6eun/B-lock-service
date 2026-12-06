begin;

alter table public.blocks
  add column category text constraint blocks_category check (
    category in ('sleep-rest', 'daily', 'learning', 'work', 'relationships', 'self-care', 'gap', 'other')
  );

grant insert (category) on public.blocks to authenticated;
grant update (
  activity_name, place_name, starts_at, ends_at, start_is_estimated, end_is_estimated,
  people, menus, amount_krw, memo, category
) on public.blocks to authenticated;
grant delete on public.blocks to authenticated;

create policy blocks_update_own on public.blocks for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy blocks_delete_own on public.blocks for delete to authenticated
  using (user_id = (select auth.uid()));

commit;
