-- Dashboard postgres에서 합성 계정 UUID 두 개를 바꿔 실행한다.
begin;
select set_config('test.owner_a', '11111111-1111-4111-8111-111111111111', true);
select set_config('test.owner_b', '22222222-2222-4222-8222-222222222222', true);

do $$
begin
  if (select count(*) from auth.users where id in (current_setting('test.owner_a')::uuid,
    current_setting('test.owner_b')::uuid)) <> 2 then
    raise exception '테스트 계정 ID 두 개가 필요합니다.';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('test.owner_a'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.owner_a'), 'role', 'authenticated')::text, true);
do $$
declare
  plan_id uuid;
  block_id uuid;
  archive_id uuid;
begin
  insert into public.planner_items(kind, title, day, start_time, end_time)
  values ('activity', '합성 예정', '2026-12-04', '09:00', '10:00') returning id into plan_id;
  update public.planner_items set done = true where id = plan_id;
  if not exists(select from public.planner_items where id = plan_id and done) then raise exception '계획 완료 실패'; end if;
  perform set_config('test.plan', plan_id::text, true);
  if exists(select from public.blocks where activity_name = '합성 예정') then raise exception '계획이 실제 기록에 반영됨'; end if;
  insert into public.blocks(activity_name, starts_at, ends_at, start_is_estimated, end_is_estimated)
  values ('합성 아카이브 활동', '2026-12-04 09:00+09', '2026-12-04 10:00+09', false, false) returning id into block_id;
  insert into public.archives(kind, title) values ('collection', '합성 모음') returning id into archive_id;
  insert into public.archive_links(archive_id, block_id) values (archive_id, block_id);
  insert into public.archive_notes(archive_id, title, content) values (archive_id, '노트', '합성 본문');
  perform set_config('test.archive', archive_id::text, true);
  perform set_config('test.block', block_id::text, true);
end $$;

select set_config('request.jwt.claim.sub', current_setting('test.owner_b'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.owner_b'), 'role', 'authenticated')::text, true);
do $$
declare b_archive uuid;
begin
  if exists(select from public.planner_items where id = current_setting('test.plan')::uuid)
    or exists(select from public.archives where id = current_setting('test.archive')::uuid)
    or exists(select from public.archive_links l where l.archive_id = current_setting('test.archive')::uuid)
    or exists(select from public.archive_notes n where n.archive_id = current_setting('test.archive')::uuid)
  then raise exception '타인 데이터 조회'; end if;
  update public.planner_items set done = false where id = current_setting('test.plan')::uuid;
  if found then raise exception '타인 계획 수정'; end if;
  delete from public.archives where id = current_setting('test.archive')::uuid;
  if found then raise exception '타인 아카이브 삭제'; end if;
  insert into public.archives(kind, title) values ('reading', '합성 책') returning id into b_archive;
  begin
    insert into public.archive_links(archive_id, block_id) values (b_archive, current_setting('test.block')::uuid);
    raise exception '타인 Block 연결';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.archive_notes(archive_id, title, content) values (current_setting('test.archive')::uuid, '노트', '합성');
    raise exception '타인 아카이브에 글 추가';
  exception when foreign_key_violation then null; end;
end $$;

reset role;
set local role anon;
do $$
begin
  begin
    perform id from public.planner_items;
    raise exception '익명 조회 허용';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('test.owner_a'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.owner_a'), 'role', 'authenticated')::text, true);
do $$
begin
  delete from public.archives where id = current_setting('test.archive')::uuid;
  if not found or not exists(select from public.blocks where id = current_setting('test.block')::uuid) then
    raise exception '아카이브 삭제 시 원본 Block 보존 실패';
  end if;
  if exists(select from public.archive_links l where l.archive_id = current_setting('test.archive')::uuid)
    or exists(select from public.archive_notes n where n.archive_id = current_setting('test.archive')::uuid)
  then raise exception '아카이브 종속 행 정리 실패'; end if;
end $$;
rollback;
