-- Replace the two synthetic account IDs before running in Dashboard.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare book uuid; block uuid; plan uuid;
begin
 insert into public.archives(kind,title) values('collection','합성 일지') returning id into book;
 insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
 values('원본','2091-06-02 10:00+09','2091-06-02 11:00+09',false,false) returning id into block;
 insert into public.archive_links(archive_id,block_id) values(book,block);
 insert into public.archive_notes(archive_id,title,content) values(book,'합성 글','내용');
 insert into public.planner_items(kind,title,draft) values('schedule','예정',jsonb_build_object('archiveIds',jsonb_build_array(book))) returning id into plan;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 update public.archives set title='타인 변경' where id=book;
 if found then raise exception '타인 수정';end if;
 delete from public.archives where id=book;
 if found then raise exception '타인 삭제';end if;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 update public.archives set title='수정 이름' where id=book;
 if not found then raise exception '이름 수정 실패';end if;
 delete from public.archives where id=book;
 if not exists(select from public.blocks where id=block) or exists(select from public.archive_notes where archive_id=book)
 or exists(select from public.archive_links where archive_id=book) or exists(select from public.planner_items where id=plan and draft->'archiveIds' ? book::text)
 then raise exception '삭제 후 원본 또는 연결 오류';end if;
end $$;
rollback;
