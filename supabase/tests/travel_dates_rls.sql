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
declare trip uuid; b uuid; initial_count integer;
begin
  select count(*) into initial_count from public.blocks;
  insert into public.archives(kind,title) values ('travel','합성 여행') returning id into trip;
  perform set_config('test.trip',trip::text,true);
  update public.archives set departure_date='2026-12-04',end_date='2026-12-08' where id=trip;
  if (select count(*) from public.blocks)<>initial_count then raise exception '여행 기간이 Block을 생성했습니다'; end if;
  insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
    values ('합성 여행 활동','2026-12-05 10:00+09','2026-12-05 11:00+09',false,false) returning id into b;
  insert into public.archive_links(archive_id,block_id) values(trip,b);
  update public.archives set end_date='2026-12-09' where id=trip;
  if (select sum(ends_at-starts_at) from public.blocks join public.archive_links l on l.block_id=blocks.id where l.archive_id=trip)
    is distinct from interval '1 hour' then raise exception '활동 시간이 달라졌습니다'; end if;
  begin
    update public.archives set end_date='2026-12-01' where id=trip;
    raise exception '역순 기간이 허용됐습니다';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('test.owner_b'),true);
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.owner_b'),'role','authenticated')::text,true);
do $$ begin
  if exists(select from public.archives where id=current_setting('test.trip')::uuid) then raise exception '타인 여행이 노출됐습니다'; end if;
  update public.archives set end_date='2026-12-10' where id=current_setting('test.trip')::uuid;
  if found then raise exception '타인 여행 기간이 수정됐습니다'; end if;
end $$;
rollback;
