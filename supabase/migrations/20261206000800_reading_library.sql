begin;
alter table public.archives
 add column author text check (length(btrim(author)) between 1 and 160),
 add column total_pages integer check(total_pages>0),
 add column reading_status text check(reading_status in ('to_read','reading','finished')),
 add column cover_image text check(length(cover_image)<=65536 and cover_image ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$'),
 add constraint reading_fields_only check(kind='reading' or num_nonnulls(author,total_pages,reading_status,cover_image)=0);
grant insert(author,total_pages,reading_status,cover_image),update(author,total_pages,reading_status,cover_image) on public.archives to authenticated;
-- Preserve legacy books with unknown status. New books created from a Block also get a shelf status.
create function public.default_reading_status() returns trigger language plpgsql set search_path='' as $$
begin
 new.reading_status:=coalesce(new.reading_status,'to_read'); return new;
end $$;
create trigger default_reading_status before insert on public.archives for each row when (new.kind='reading') execute function public.default_reading_status();
revoke all on function public.default_reading_status() from public,anon,authenticated;

create or replace function public.place_archive_note() returns trigger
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
    if not exists(select from public.archives where id=new.archive_id and user_id=new.user_id and kind in ('collection','reading')) then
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
alter policy logbook_note_edits on public.archive_notes to authenticated
  using (exists(select from public.archives a where a.id=archive_id and a.user_id=auth.uid() and a.kind in ('collection','reading')))
  with check (exists(select from public.archives a where a.id=archive_id and a.user_id=auth.uid() and a.kind in ('collection','reading')));

create trigger detach_deleted_book after delete on public.archives for each row when (old.kind='reading')
 execute function public.detach_deleted_logbook();
commit;
