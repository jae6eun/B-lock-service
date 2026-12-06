-- Dashboard에서 두 합성 계정 UUID로 교체한다.
begin;
select set_config('test.a','11111111-1111-4111-8111-111111111111',true);
select set_config('test.b','22222222-2222-4222-8222-222222222222',true);
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('test.b'),true);
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.b'))::text,true);
with a as (insert into public.archives(kind,title) values ('reading','합성 B') returning id)
select set_config('test.foreign',id::text,true) from a;
select set_config('request.jwt.claim.sub',current_setting('test.a'),true);
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.a'))::text,true);
do $$
declare
  attrs jsonb := '{"activity_name":"합성 독서","activity_type":"독서","starts_at":"2026-12-04T00:00Z","ends_at":"2026-12-04T01:00Z","start_is_estimated":false,"end_is_estimated":true,"details":{"읽은 범위":"1–8"}}';
  saved uuid;
  count_before integer;
begin
  select count(*) into count_before from public.blocks;
  begin
    perform public.save_block_context(null,attrs,array[current_setting('test.foreign')::uuid],'{}','[{"kind":"travel","title":"합성 롤백 여행"}]');
    raise exception '타인 연결 허용';
  exception when foreign_key_violation then null; end;
  if (select count(*) from public.blocks) <> count_before or exists(select from public.archives where title='합성 롤백 여행') then raise exception '부분 저장'; end if;
  select id into saved from public.save_block_context(null,attrs,'{}','{}','[{"kind":"reading","title":"합성 책"}]');
  if (select count(*) from public.archive_links where block_id=saved) <> 1 then raise exception '연결 실패'; end if;
  perform public.save_block_context(saved,'{"details":{"읽은 범위":"1–12"}}','{}','{}','[]');
  if not exists(select from public.blocks where id=saved and details->>'읽은 범위'='1–12') then raise exception '수정 실패'; end if;
  delete from public.blocks where id=saved;
  if exists(select from public.archive_links where block_id=saved) then raise exception '연결 정리 실패'; end if;
end $$;
rollback;
