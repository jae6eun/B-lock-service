-- 합성 계정 UUID를 Dashboard의 테스트 계정으로 교체한다.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare p public.planner_items; b uuid; attrs jsonb;
begin
 perform public.create_plan_series('{"kind":"deadline","title":"마감","day":"2026-12-07","start_time":"14:00"}','{"frequency":"weekly","weekdays":[1,3],"count":3}');
 select * into strict p from public.planner_items where title='마감' and day='2026-12-09';
 perform public.change_plan_scope(p.id,'one','{"kind":"deadline","title":"별도 마감","day":"2026-12-09","start_time":"15:00"}',false);
 if (select count(*) from public.planner_items where series_id=p.series_id and title='마감')<>2 then raise exception '회차 격리 실패'; end if;
 perform public.create_plan_series('{"kind":"schedule","title":"범위 검증","day":"2026-12-07","start_time":"23:00","draft":{"place":"A","placeId":"a","endOffset":1,"endClock":"01:00","memo":"원문"}}','{"frequency":"daily","count":3}');
 select * into strict p from public.planner_items where title='범위 검증' and day='2026-12-08';
 perform public.change_plan_scope(p.id,'future','{"kind":"schedule","title":"변경","day":"2026-12-08","start_time":"23:00","draft":{"place":"B","placeId":"b","endOffset":1,"endClock":"02:00","memo":"회차 메모"}}',false);
 if not exists(select from public.planner_items where series_id=p.series_id and day='2026-12-09'
   and title='변경' and draft->>'placeId'='b' and draft->>'endClock'='02:00' and draft->>'memo'='원문')
   or not exists(select from public.planner_items where series_id=p.series_id and day='2026-12-07' and title='범위 검증')
   then raise exception '반복 일정 범위 또는 회차 메모 손실'; end if;
 insert into public.planner_items(kind,title,day) values('event','합성 계획','2026-12-05') returning * into p;
 attrs=jsonb_build_object('activity_name','합성 실제','starts_at','2026-12-05T01:00Z','ends_at','2026-12-05T02:00Z','start_is_estimated',false,'end_is_estimated',false,'source',jsonb_build_object('plan',p.id));
 select id into strict b from public.save_block_context(null,attrs,'{}','{}','[]');
 begin
 perform public.save_block_context(null,attrs,'{}','{}','[]');
 raise exception '중복 전환 허용';
 exception when unique_violation then null; end;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 if exists(select from public.planner_items where id=p.id) or exists(select from public.change_plan_scope(p.id,'all','{}',true)) then raise exception '타인 계획 접근'; end if;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 delete from public.planner_items where id=p.id;
 if not exists(select from public.blocks where id=b) then raise exception '원본 손실'; end if;
end $$;
rollback;
