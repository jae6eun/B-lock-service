-- 합성 DB 또는 테스트 계정 A·B UUID를 대입한 SQL Editor에서 실행. 종료 시 롤백한다.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
create temporary table place_fixture(id uuid);
insert into place_fixture
select id from public.save_block_context(null,
  '{"google_place_id":"fixture_place","starts_at":"2026-12-01T00:00Z","ends_at":"2026-12-01T01:00Z","start_is_estimated":false,"end_is_estimated":false,"amount_krw":0}',
  '{}','{}','[]');
do $$
declare target uuid := (select id from place_fixture);
begin
  if not exists(select from public.blocks where id=target and place_name is null and google_place_id='fixture_place') then
    raise exception 'Place ID 단독 저장 실패';
  end if;
  perform public.save_block_context(target,'{"place_name":"내 별칭"}','{}','{}','[]');
  if not exists(select from public.blocks where id=target and place_name='내 별칭' and google_place_id='fixture_place' and amount_krw=0) then
    raise exception '별칭 또는 원본 보존 실패';
  end if;
  perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
  if exists(select from public.blocks where id=target) or exists(select from public.save_block_context(target,'{"google_place_id":null}','{}','{}','[]')) then
    raise exception '다른 사용자 접근';
  end if;
end $$;
rollback;
