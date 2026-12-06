begin;

-- No backfill: legacy documents have no known writing date or placement.
alter table public.archive_notes
  add column record_date date,
  add column anchor_link_id uuid references public.archive_links(id) on delete set null,
  add column placement text check (placement in ('before','after')),
  add column placement_order bigint,
  add column display_at timestamptz,
  add column placement_block_id uuid, -- stable sorting key even after unlinking
  add column created_at timestamptz,
  add column updated_at timestamptz;
alter table public.archive_notes alter column created_at set default now();
create sequence public.logbook_placement_order;
revoke all on sequence public.logbook_placement_order from public, anon, authenticated;
create index archive_notes_anchor_idx on public.archive_notes(anchor_link_id) where anchor_link_id is not null;
create index archive_links_block_idx on public.archive_links(block_id);

-- Derived placement fields are never client-writable. Lock the original Block
-- and link so a concurrent move/delete cannot leave a stale snapshot.
create function public.place_archive_note() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  reposition boolean;
begin
  if new.anchor_link_id is not null and new.placement is null then raise check_violation; end if;
  if tg_op='INSERT' then
    reposition:=new.anchor_link_id is not null;
    if new.anchor_link_id is null and new.placement is not null then raise check_violation; end if;
  else
    reposition:=new.anchor_link_id is not null and
      (new.anchor_link_id is distinct from old.anchor_link_id or new.placement is distinct from old.placement);
    if new.anchor_link_id is null and new.placement is distinct from old.placement then raise check_violation; end if;
  end if;
  if reposition or (new.record_date is not null and (tg_op='INSERT' or new.record_date is distinct from old.record_date)) then
    if not exists(select from public.archives where id=new.archive_id and user_id=new.user_id and kind='collection') then
      raise check_violation;
    end if;
  end if;
  if reposition then
    select b.starts_at,b.id into new.display_at,new.placement_block_id
      from public.archive_links l join public.blocks b on b.id=l.block_id and b.user_id=l.user_id
      where l.id=new.anchor_link_id and l.archive_id=new.archive_id and l.user_id=new.user_id
      for share of b,l;
    if not found then raise foreign_key_violation; end if;
    new.placement_order:=nextval('public.logbook_placement_order');
  end if;
  if tg_op='UPDATE' then
    if (new.title,new.content,new.record_date) is distinct from (old.title,old.content,old.record_date) or reposition then
      new.updated_at:=clock_timestamp();
    end if;
  end if;
  return new;
end $$;
create trigger place_archive_note before insert or update of title,content,record_date,anchor_link_id,placement
  on public.archive_notes for each row execute function public.place_archive_note();

create function public.move_logbook_notes() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.archive_notes n set display_at=new.starts_at
    from public.archive_links l
    where l.block_id=new.id and l.user_id=new.user_id and n.anchor_link_id=l.id and n.user_id=l.user_id;
  return null;
end $$;
create trigger move_logbook_notes after update of starts_at on public.blocks
  for each row when (old.starts_at is distinct from new.starts_at) execute function public.move_logbook_notes();

revoke all on function public.place_archive_note(),public.move_logbook_notes() from public, anon, authenticated;
grant insert(record_date,anchor_link_id,placement),update(title,content,record_date,anchor_link_id,placement)
  on public.archive_notes to authenticated;
-- The existing permissive ownership policy still applies to every operation.
create policy logbook_note_edits on public.archive_notes as restrictive for update to authenticated
  using (exists(select from public.archives a where a.id=archive_id and a.user_id=auth.uid() and a.kind='collection'))
  with check (exists(select from public.archives a where a.id=archive_id and a.user_id=auth.uid() and a.kind='collection'));
commit;
