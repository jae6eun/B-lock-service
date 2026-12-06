begin;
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
    if not exists(select from public.archives where id=new.archive_id and user_id=new.user_id and kind in ('collection','reading','travel')) then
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
  using (exists(select from public.archives a where a.id=archive_id and a.user_id=auth.uid() and a.kind in ('collection','reading','travel')))
  with check (exists(select from public.archives a where a.id=archive_id and a.user_id=auth.uid() and a.kind in ('collection','reading','travel')));


create trigger detach_deleted_travel after delete on public.archives for each row when (old.kind='travel')
 execute function public.detach_deleted_logbook();

-- The thumbnail and the full photo both use the existing owner-protected object.
create view public.travel_block_photos with (security_invoker=true) as
select a.user_id, a.id as trip_id,b.id as block_id,b.starts_at,e.id as entry_id,e.position,
       split_part(o.name,'/',2) as photo
from public.archives a join public.archive_links l on l.archive_id=a.id and l.user_id=a.user_id
join public.blocks b on b.id=l.block_id and b.user_id=a.user_id
join public.blog_entries e on e.block_id=b.id and e.user_id=a.user_id
join storage.objects o on o.id=e.photo and o.bucket_id='daily-blog' and split_part(o.name,'/',1)=a.user_id::text
where a.kind='travel' and b.delete_after is null;
revoke all on public.travel_block_photos from public,anon;
grant select on public.travel_block_photos to authenticated;
commit;
