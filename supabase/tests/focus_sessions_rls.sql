-- Substitute two synthetic test-account UUIDs when running in Dashboard.
begin;
insert into public.focus_sessions(id,user_id,title,strict_mode,target_ms,marks)
 values(gen_random_uuid(),'11111111-1111-4111-8111-111111111111','합성 만료 타이머',true,60000,
 array[floor(extract(epoch from clock_timestamp())*1000)::bigint-120000]);
insert into public.focus_sessions(id,user_id,title,strict_mode,mode,target_ms,marks)
 select gen_random_uuid(),'22222222-2222-4222-8222-222222222222','합성 정지 스톱워치',false,'stopwatch',60000,array[t-120000,t-110000]
 from (select floor(extract(epoch from clock_timestamp())*1000)::bigint as t) clock;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare sid uuid:=gen_random_uuid(); strict_id uuid:=gen_random_uuid(); s public.focus_sessions;
 aid uuid; pid uuid; bid uuid; payload jsonb; first_ms bigint;
begin
 select id into strict strict_id from public.focus_page(0) where title='합성 만료 타이머' and ended_ms is null and mode='timer';
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 if public.claim_focus_goal(strict_id) then raise exception '타인 알림 선점'; end if;
 if public.claim_focus_goal((select id from public.focus_page(0) where title='합성 정지 스톱워치')) then raise exception '정지 구간 목표 합산'; end if;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 if not public.claim_focus_goal(strict_id) then raise exception '최초 알림 실패'; end if;
 if public.claim_focus_goal(strict_id) then raise exception '알림 중복'; end if;
 if not exists(select from public.focus_page(0) where id=strict_id and goal_notified and ended_ms is null and not recorded) then raise exception '목표 상태 복원 실패'; end if;
 perform public.focus_command('stop',strict_id,'{}');
 strict_id:=gen_random_uuid();
 insert into public.archives(kind,title) values('collection','합성 Logbook') returning id into aid;
 insert into public.planner_items(kind,title) values('schedule','합성 일정') returning id into pid;
 s:=public.focus_command('start',sid,jsonb_build_object('title','산책','strict',false,'plan',pid,'logbook',aid));
 first_ms:=s.marks[1];
 perform pg_sleep(0.02);
 perform public.focus_command('pause',sid,'{}'); perform pg_sleep(0.02);
 perform public.focus_command('resume',sid,'{}'); perform pg_sleep(0.02);
 s:=public.focus_command('stop',sid,'{}');
 if cardinality(s.marks)<>3 or s.marks[1]<>first_ms or public.focus_elapsed(s.marks,s.ended_ms)>=s.ended_ms-first_ms then raise exception '구간 계산 실패'; end if;
 payload:=jsonb_build_object('activity_name','산책','starts_at',date_trunc('minute',to_timestamp(first_ms/1000.0)),
 'ends_at',date_trunc('minute',to_timestamp(s.ended_ms/1000.0)),'start_is_estimated',false,'end_is_estimated',false,
 'source',jsonb_build_object('session',sid,'focusedMs',99));
 select id into strict bid from public.save_block_context(null,payload,'{}','{}','[]');
 if not exists(select from public.archive_links where archive_id=aid and block_id=bid) or
 not exists(select from public.block_sources where session_id=sid and focused_ms=public.focus_elapsed(s.marks,s.ended_ms) and jsonb_array_length(snapshot->'marks')=3)
 then raise exception '측정 연결 실패'; end if;
 begin perform public.save_block_context(null,payload,'{}','{}','[]'); raise exception '중복 허용'; exception when unique_violation then null; end;
 perform public.focus_command('start',strict_id,'{"strict":true,"title":"이동","target":60000}');
 begin perform public.focus_command('pause',strict_id,'{}'); raise exception '엄격 모드 정지 허용'; exception when invalid_parameter_value then null; end;
 perform pg_sleep(0.02);
 s:=public.focus_command('stop',strict_id,'{}');
 -- Start with a separate, ordinary Block and confirm attachment in place.
 select id into strict bid from public.save_block_context(null,payload-'source','{}','{}','[]');
 payload:=payload||jsonb_build_object('source',jsonb_build_object('session',strict_id,'focusedMs',10),
 'starts_at',date_trunc('minute',to_timestamp(s.marks[1]/1000.0)),'ends_at',date_trunc('minute',to_timestamp(s.ended_ms/1000.0)));
 perform public.save_block_context(bid,payload,'{}','{}','[]');
 if not exists(select from public.block_sources where session_id=strict_id and block_id=bid) then raise exception '기존 Block 연결 실패'; end if;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 if exists(select from public.focus_history where id=sid) then raise exception '이력 노출'; end if;
 begin perform public.focus_command('stop',sid,'{}'); raise exception '타인 측정 변경'; exception when no_data_found then null; end;
 begin perform public.save_block_context(null,payload,'{}','{}','[]'); raise exception '타인 세션 연결'; exception when no_data_found then null; end;
 begin perform public.focus_command('start',gen_random_uuid(),jsonb_build_object('strict',false,'title','산책','logbook',aid)); raise exception '타인 Logbook 연결'; exception when foreign_key_violation then null; end;
end $$;
rollback;
