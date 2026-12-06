-- Run with two synthetic account IDs. All changes are rolled back.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare book uuid; original uuid; note uuid; status text;
begin
 insert into public.archives(kind,title) values('reading','합성 책') returning id,reading_status into book,status;
 if status is distinct from 'to_read' then raise exception 'missing initial status';end if;
 update public.archives set author='합성 저자',total_pages=120,reading_status='finished' where id=book;
 begin
  update public.archives set total_pages=0 where id=book;
  raise exception 'invalid page count';exception when check_violation then null;
 end;
 insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
 values('합성 독서','2091-01-01 23:30+09','2091-01-02 00:30+09',false,false) returning id into original;
 insert into public.archive_links(archive_id,block_id) values(book,original);
 insert into public.archive_notes(archive_id,title,content,record_date) values(book,'독서 노트','원문','2091-01-02') returning id into note;
 update public.archive_notes set content='수정' where id=note;
 if not found then raise exception 'note not editable';end if;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 if exists(select from public.archives where id=book) or exists(select from public.archive_notes where id=note) then raise exception 'book data leaked';end if;
 delete from public.archives where id=book;
 if found then raise exception 'cross-account delete';end if;
 update public.archive_notes set content='타인' where id=note;
 if found then raise exception 'cross-account note edit';end if;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 delete from public.archives where id=book;
 if exists(select from public.archive_notes where id=note) or exists(select from public.archive_links where archive_id=book)
 or not exists(select from public.blocks where id=original) then raise exception 'book cleanup';end if;
end $$;
rollback;
