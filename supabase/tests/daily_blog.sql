-- 합성 계정 A·B UUID를 실제 테스트 계정 값으로 교체. 모든 쓰기는 롤백한다.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare d date:='2099-08-17'; a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); block_key uuid;
  v bigint:=(public.daily_blog_read(d)->>'revision')::bigint; result jsonb;
begin
 insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
 values('합성 Blog',d::timestamp at time zone 'Asia/Seoul',(d+1)::timestamp at time zone 'Asia/Seoul',false,false) returning id into block_key;
 perform public.daily_blog_write(d,v,jsonb_build_object('op','save','id',a,'body','첫 글'));
 perform public.daily_blog_write(d,v+1,jsonb_build_object('op','save','id',b,'body','다음 글','order',
 jsonb_build_array(jsonb_build_object('id',b,'slot',0),jsonb_build_object('id',a,'slot',1))));
 if public.daily_blog_read(d)->'entries'->0->>'id'<>b::text then raise exception '순서 오류';end if;
 begin
 perform public.daily_blog_write(d,v,'{"op":"meta","starred":true}');raise exception '버전 충돌 누락';
 exception when serialization_failure then null;end;
 perform public.daily_blog_write(d,v+2,'{"op":"meta","title":"합성 하루","starred":true}');
 update public.blocks set starts_at=starts_at+interval '1 day',ends_at=ends_at+interval '1 day' where id=block_key;
 delete from public.blocks where id=block_key;
 result:=public.daily_blog_read(d);
 if jsonb_array_length(result->'entries')<>2 or result->>'starred'<>'true' then raise exception '날짜 보존 오류';end if;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 if public.daily_blog_read(d)->'entries' @> jsonb_build_array(jsonb_build_object('id',a)) then raise exception '타인 기록 노출';end if;
 begin
 perform public.daily_blog_write(d,(public.daily_blog_read(d)->>'revision')::bigint,jsonb_build_object('op','remove','id',a));raise exception '타인 삭제 허용';
 exception when no_data_found then null;end;
end $$;
rollback;
