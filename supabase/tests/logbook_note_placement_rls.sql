-- Replace the two account UUIDs with synthetic test accounts in Dashboard.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare
  book uuid; other_book uuid; reading uuid; other_note uuid; b uuid; link uuid;
  left_id uuid; right_id uuid; second_right uuid; first_order bigint;
  moved timestamptz:='2026-12-06 00:15+09'; a uuid:=auth.uid(); foreign_book uuid;
begin
  insert into public.archives(kind,title) values('collection','합성 일지') returning id into book;
  insert into public.archives(kind,title) values('collection','다른 일지') returning id into other_book;
  insert into public.archives(kind,title) values('reading','독서') returning id into reading;
  insert into public.archive_notes(archive_id,title,content) values(reading,'독서 노트','원문') returning id into other_note;
  update public.archive_notes set title='잘못된 변경' where id=other_note;
  if found then raise exception 'Reading 편집 범위 오류'; end if;
  insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
    values('원본','2026-12-05 10:00+09','2026-12-05 11:00+09',false,false) returning id into b;
  insert into public.archive_links(archive_id,block_id) values(book,b) returning id into link;
  insert into public.archive_notes(archive_id,title,content,anchor_link_id,placement,record_date)
    values(book,'앞','앞 원문',link,'before','2026-12-04') returning id into left_id;
  insert into public.archive_notes(archive_id,title,content,anchor_link_id,placement)
    values(book,'뒤','뒤 원문',link,'after') returning id,placement_order into right_id,first_order;
  insert into public.archive_notes(archive_id,title,content,anchor_link_id,placement)
    values(book,'뒤 둘','삭제 대상',link,'after') returning id into second_right;
  if not exists(select from public.archive_notes where id=second_right and placement_order>first_order) then raise exception '동률 정렬 오류'; end if;
  update public.archive_notes set content='수정 원문' where id=right_id;
  delete from public.archive_notes where id=second_right;
  if not found then raise exception '개별 삭제 실패'; end if;
  begin
    insert into public.archive_notes(archive_id,title,content,anchor_link_id,placement) values(other_book,'x','x',link,'before');
    raise exception '다른 일지 연결 허용';
  exception when foreign_key_violation then null; end;
  perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
  if exists(select from public.archive_notes where id=left_id) then raise exception '타인 조회 허용'; end if;
  update public.archive_notes set content='x' where id=left_id;
  if found then raise exception '타인 수정 허용'; end if;
  delete from public.archive_notes where id=left_id;
  if found then raise exception '타인 삭제 허용'; end if;
  insert into public.archives(kind,title) values('collection','계정 B') returning id into foreign_book;
  begin
    insert into public.archive_notes(archive_id,title,content,anchor_link_id,placement) values(foreign_book,'x','x',link,'after');
    raise exception '타인 링크 허용';
  exception when foreign_key_violation then null; end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  update public.blocks set starts_at=moved,ends_at=moved+interval '30 minutes' where id=b;
  if (select count(*) from public.archive_notes where anchor_link_id=link and display_at=moved)<>2 then raise exception '표시 시각 이동 실패'; end if;
  delete from public.archive_links where id=link;
  if not exists(select from public.archive_notes where id=left_id and content='앞 원문' and record_date='2026-12-04' and
     anchor_link_id is null and placement='before' and display_at=moved) then raise exception '해제 후 앞 글 손실'; end if;
  if not exists(select from public.archive_notes where id=right_id and content='수정 원문' and anchor_link_id is null and
     display_at=moved and placement_order=first_order and placement='after') then raise exception '해제 후 뒤 글 손실'; end if;
  insert into public.archive_links(archive_id,block_id) values(book,b) returning id into link;
  update public.archive_notes set anchor_link_id=link,placement='before' where id=right_id;
  update public.blocks set starts_at=moved+interval '10 minutes' where id=b;
  delete from public.blocks where id=b;
  if not exists(select from public.archive_notes where id=right_id and content='수정 원문' and anchor_link_id is null and
     placement_block_id=b and display_at=moved+interval '10 minutes') then raise exception '원본 삭제 후 위치 손실'; end if;
  if not exists(select from public.archive_notes where id=left_id and display_at=moved) then raise exception '독립 글이 원본을 따라감'; end if;
end $$;
rollback;
