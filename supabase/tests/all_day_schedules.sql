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
declare target uuid; series uuid; p jsonb; blocks_before bigint;
begin
 select count(*) into blocks_before from public.blocks;
 p := '{"kind":"schedule","title":"합성 종일","day":"2026-12-30","draft":{"allDay":true,"endOffset":5}}';
 perform public.create_plan_series(p,'{"frequency":"yearly","count":2}');
 select id,series_id into strict target,series from public.planner_items where title='합성 종일' and day='2026-12-30';
 perform set_config('test.plan',target::text,true);
 if (select count(*) from public.planner_items where series_id=series and day+(draft->>'endOffset')::int in ('2027-01-04','2028-01-04'))<>2 then raise exception '종료일 불일치'; end if;
 perform public.change_plan_scope(target,'all',p || '{"start_time":"23:00","draft":{"endOffset":1,"endClock":"00:00"}}',false);
 if exists(select from public.planner_items where series_id=series and (start_time is null or draft ? 'allDay')) then raise exception '시간 지정 전환 실패'; end if;
 perform public.change_plan_scope(target,'all',p,false);
 if exists(select from public.planner_items where series_id=series and (start_time is not null or not draft ? 'allDay' or draft ? 'endClock')) then raise exception '종일 전환 실패'; end if;
 perform public.change_plan_scope(target,'one',jsonb_set(p,'{draft,endOffset}','0'),false);
 if (select count(*) from public.planner_items where series_id=series and draft->>'endOffset'='5')<>1 then raise exception '회차 격리 실패'; end if;
 if (select count(*) from public.blocks)<>blocks_before then raise exception '실제 Block 개수 변경'; end if;
 begin
   update public.planner_items set start_time='12:00' where id=target;
   raise exception '종일 시각 허용';
 exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('test.owner_b'),true);
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.owner_b'),'role','authenticated')::text,true);
do $$ begin
 if exists(select from public.planner_items where id=current_setting('test.plan')::uuid)
 or exists(select from public.change_plan_scope(current_setting('test.plan')::uuid,'all','{}',true))
 then raise exception '타인 일정 접근 허용'; end if;
end $$;
rollback;
