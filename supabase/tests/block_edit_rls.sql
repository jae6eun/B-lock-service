-- Dashboard postgres 역할에서 실행한다. 두 UUID를 서로 다른 테스트 계정 ID로 바꾼다.
begin;

select set_config('block_test.user_a', '11111111-1111-4111-8111-111111111111', true);
select set_config('block_test.user_b', '22222222-2222-4222-8222-222222222222', true);

do $$
begin
  if (select count(*) from auth.users where id in (
    current_setting('block_test.user_a')::uuid, current_setting('block_test.user_b')::uuid
  )) <> 2 then
    raise exception '서로 다른 두 테스트 계정 ID가 필요합니다.';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('block_test.user_a'), true);
select set_config('request.jwt.claims', json_build_object('role', 'authenticated',
  'sub', current_setting('block_test.user_a'))::text, true);

with fixture as (
  insert into public.blocks (place_name, starts_at, ends_at, start_is_estimated, end_is_estimated)
  values ('합성 장소', '2026-12-03 23:30+09', '2026-12-04 00:30+09', true, false)
  returning id
)
select set_config('block_test.id', id::text, true) from fixture;

do $$
declare fixture_id uuid := current_setting('block_test.id')::uuid;
begin
  if not exists (select from public.blocks where id = fixture_id and category is null) then
    raise exception '미분류 Block을 조회할 수 없습니다.';
  end if;
  update public.blocks set category = 'learning', amount_krw = 0 where id = fixture_id;
  if not found then raise exception '소유자 수정 실패'; end if;
  begin
    update public.blocks set category = 'invalid' where id = fixture_id;
    raise exception '잘못된 분류가 저장되었습니다.';
  exception when check_violation then null;
  end;
  begin
    update public.blocks set user_id = current_setting('block_test.user_b')::uuid where id = fixture_id;
    raise exception '소유권 변경이 허용되었습니다.';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', current_setting('block_test.user_b'), true);
select set_config('request.jwt.claims', json_build_object('role', 'authenticated',
  'sub', current_setting('block_test.user_b'))::text, true);

do $$
declare fixture_id uuid := current_setting('block_test.id')::uuid;
begin
  update public.blocks set place_name = '변조' where id = fixture_id;
  if found then raise exception '타인 수정이 허용되었습니다.'; end if;
  delete from public.blocks where id = fixture_id;
  if found then raise exception '타인 삭제가 허용되었습니다.'; end if;
end $$;

reset role;
set local role anon;

do $$
begin
  begin
    update public.blocks set category = null;
    raise exception '미인증 수정이 허용되었습니다.';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.blocks;
    raise exception '미인증 삭제가 허용되었습니다.';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('block_test.user_a'), true);
select set_config('request.jwt.claims', json_build_object('role', 'authenticated',
  'sub', current_setting('block_test.user_a'))::text, true);

do $$
declare fixture_id uuid := current_setting('block_test.id')::uuid;
begin
  if not exists (select from public.blocks where id = fixture_id and category = 'learning'
    and amount_krw = 0 and start_is_estimated and place_name = '합성 장소') then
    raise exception '원본 ID, 값 또는 소유자 수정 결과가 보존되지 않았습니다.';
  end if;
  delete from public.blocks where id = fixture_id;
  if not found then raise exception '소유자 삭제 실패'; end if;
end $$;

rollback;
