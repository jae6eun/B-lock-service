-- Dashboard의 postgres 역할에서 실행한다. 아래 두 UUID를 서로 다른 테스트 계정 ID로 바꾼다.
begin;

select set_config('block_test.user_a', '11111111-1111-4111-8111-111111111111', true);
select set_config('block_test.user_b', '22222222-2222-4222-8222-222222222222', true);

do $$
begin
  if (select count(*) from auth.users where id in (
    current_setting('block_test.user_a')::uuid, current_setting('block_test.user_b')::uuid
  )) <> 2 then
    raise exception '서로 다른 두 테스트 계정의 UUID를 입력하세요.';
  end if;
end $$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$
begin
  begin
    perform id from public.blocks;
    raise exception '익명 조회가 허용되었습니다.';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.blocks (activity_name, starts_at, ends_at, start_is_estimated, end_is_estimated)
    values ('합성 기록', '2026-12-01 13:00+09', '2026-12-01 14:00+09', false, false);
    raise exception '익명 생성이 허용되었습니다.';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('block_test.user_a'), true);
select set_config('request.jwt.claims', json_build_object(
  'role', 'authenticated', 'sub', current_setting('block_test.user_a')
)::text, true);

do $$
declare
  block public.blocks%rowtype;
  invalid_input record;
begin
  insert into public.blocks (
    place_name, starts_at, ends_at, start_is_estimated, end_is_estimated, people, menus, amount_krw
  )
  values (
    '합성 장소 A', '2026-12-01 23:30+09', '2026-12-02 00:30+09',
    true, false, array['가람', '나래'], array['차', '빵'], 0
  )
  returning * into block;

  if block.user_id is distinct from auth.uid()
    or block.starts_at <> '2026-12-01 14:30+00'::timestamptz
    or block.ends_at - block.starts_at <> interval '1 hour'
    or not block.start_is_estimated or block.end_is_estimated
    or block.amount_krw is distinct from 0::numeric
    or block.people is distinct from array['가람', '나래']
    or block.menus is distinct from array['차', '빵'] then
    raise exception '사용자 A의 소유권 또는 입력 데이터가 보존되지 않았습니다.';
  end if;
  perform set_config('block_test.block_a', block.id::text, true);

  -- 같은 시작 시각과 겹침을 허용하고 미입력 금액을 NULL로 보존한다.
  insert into public.blocks (activity_name, starts_at, ends_at, start_is_estimated, end_is_estimated)
  values ('합성 활동 A', '2026-12-01 23:30+09', '2026-12-02 00:00+09', false, true)
  returning * into block;
  if block.amount_krw is not null or block.place_name is not null then
    raise exception '선택 정보가 임의로 채워졌습니다.';
  end if;

  for invalid_input in
    select * from (values
      (E' \t', '2026-12-01 14:00+09'::timestamptz, 0::numeric),
      ('합성 활동', '2026-12-01 14:00:01+09'::timestamptz, 0::numeric),
      ('합성 활동', '2026-12-01 12:59+09'::timestamptz, 0::numeric),
      ('합성 활동', '2026-12-01 14:00+09'::timestamptz, -1::numeric),
      ('합성 활동', '2026-12-01 14:00+09'::timestamptz, 1.5::numeric)
    ) as samples(activity, ending, amount)
  loop
    begin
      insert into public.blocks (
        activity_name, starts_at, ends_at, start_is_estimated, end_is_estimated, amount_krw
      ) values (invalid_input.activity, '2026-12-01 13:00+09', invalid_input.ending, false, false, invalid_input.amount);
      raise exception '잘못된 입력이 저장되었습니다.';
    exception when check_violation then null;
    end;
  end loop;
end $$;

select set_config('request.jwt.claim.sub', current_setting('block_test.user_b'), true);
select set_config('request.jwt.claims', json_build_object(
  'role', 'authenticated', 'sub', current_setting('block_test.user_b')
)::text, true);

do $$
declare
  a_id uuid := current_setting('block_test.block_a')::uuid;
  b_id uuid;
begin
  if exists (select 1 from public.blocks where id = a_id)
    or exists (select 1 from public.blocks where user_id <> auth.uid()) then
    raise exception '사용자 B에게 타인의 기록이 보입니다.';
  end if;

  insert into public.blocks (activity_name, starts_at, ends_at, start_is_estimated, end_is_estimated)
  values ('합성 활동 B', '2026-12-01 13:00+09', '2026-12-01 14:00+09', false, false)
  returning id into b_id;
  if not exists (select 1 from public.blocks where id = b_id and user_id = auth.uid()) then
    raise exception '사용자 B가 본인 기록을 조회할 수 없습니다.';
  end if;
  perform set_config('block_test.block_b', b_id::text, true);

  begin
    insert into public.blocks (user_id, activity_name, starts_at, ends_at, start_is_estimated, end_is_estimated)
    values (current_setting('block_test.user_a')::uuid, '합성 활동', '2026-12-01 13:00+09', '2026-12-01 14:00+09', false, false);
    raise exception '다른 사용자 소유로 생성할 수 있습니다.';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.blocks set memo = '합성 변경' where id = b_id;
    raise exception 'Block 수정이 허용되었습니다.';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.blocks where id = b_id;
    raise exception 'Block 삭제가 허용되었습니다.';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', current_setting('block_test.user_a'), true);
select set_config('request.jwt.claims', json_build_object(
  'role', 'authenticated', 'sub', current_setting('block_test.user_a')
)::text, true);

do $$
begin
  if not exists (select 1 from public.blocks where id = current_setting('block_test.block_a')::uuid)
    or exists (select 1 from public.blocks where id = current_setting('block_test.block_b')::uuid)
    or exists (select 1 from public.blocks where user_id <> auth.uid()) then
    raise exception '사용자 A의 본인 조회 또는 타인 차단에 실패했습니다.';
  end if;
end $$;

reset role;
select 'Block 제약과 역할별 접근 검증 통과' as result;
rollback;
