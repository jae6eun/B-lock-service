-- Run in an isolated test transaction with two synthetic test-user UUIDs.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
insert into public.archives(kind,title,departure_date,end_date)
values('travel','다른 계정 여행','2091-01-01','2091-01-10');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare trip uuid; other_trip uuid; bid uuid; p public.planner_items; n int:=0;
begin
 insert into public.archives(kind,title,departure_date,end_date) values('travel','합성 여행','2091-01-02','2091-01-04') returning id into trip;
 if public.travel_covering('2091-01-02','2091-01-04') is distinct from trip then raise exception '포함 또는 계정 격리'; end if;
 if public.travel_covering('2091-01-01','2091-01-02') is not null then raise exception '경계'; end if;
 for p in select * from public.create_plan_series('{"kind":"schedule","title":"회차","day":"2091-01-01"}','{"frequency":"daily","count":5}') loop
   if coalesce(p.draft->'archiveIds' ? trip::text,false) <> (p.day between '2091-01-02' and '2091-01-04') then raise exception '회차별 판정'; end if;
   n:=n+1;
 end loop;
 if n<>5 then raise exception '회차 수';end if;
 insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
 values('이동','2091-01-01 15:01Z','2091-01-04 14:59Z',false,false) returning id into bid;
 set constraints travel_on_block_insert immediate;
 if not exists(select from public.archive_links where block_id=bid and archive_id=trip) then raise exception '한국 날짜 연결';end if;
 update public.blocks set starts_at='2091-02-01',ends_at='2091-02-02' where id=bid;
 update public.archives set end_date='2091-01-03' where id=trip;
 if not exists(select from public.archive_links where block_id=bid and archive_id=trip) then raise exception '기존 연결 보존'; end if;
 insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated,details)
 values('해제','2091-01-02 09:00+09','2091-01-02 10:00+09',false,false,'{"여행 연결 선택":"직접"}') returning id into bid;
 if exists(select from public.archive_links where block_id=bid) then raise exception '직접 해제 복원됨'; end if;
 insert into public.archives(kind,title,departure_date,end_date) values('travel','경계 여행','2091-01-03','2091-01-05') returning id into other_trip;
 if public.travel_covering('2091-01-02','2091-01-03') is not null then raise exception '여행 중복';end if;
end $$;
rollback;
