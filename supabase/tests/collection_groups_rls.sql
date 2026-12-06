-- 두 합성 계정의 UUID로 교체 후 SQL Editor에서 실행한다.
begin;
select set_config('quality.a', '11111111-1111-4111-8111-111111111111', true);
select set_config('quality.b', '22222222-2222-4222-8222-222222222222', true);
do $$
begin
  if (select count(*) from auth.users where id in (current_setting('quality.a')::uuid,current_setting('quality.b')::uuid)) <> 2 then
    raise exception '서로 다른 합성 계정 두 개가 필요합니다.';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('quality.a'),true);
select set_config('request.jwt.claims',json_build_object('sub',current_setting('quality.a'))::text,true);
with created as (insert into public.collection_groups(title) values ('합성 그룹') returning id)
select set_config('quality.group',id::text,true) from created;
do $$
declare item uuid;
begin
  insert into public.archives(kind,title,group_id) values ('collection','합성 기록',current_setting('quality.group')::uuid) returning id into item;
  update public.archives set group_id = null where id = item;
  if not found then raise exception '그룹 해제 실패'; end if;
  begin
    insert into public.archives(kind,title,group_id) values ('travel','합성 여행',current_setting('quality.group')::uuid);
    raise exception '여행 그룹 배정 허용';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('quality.b'),true);
select set_config('request.jwt.claims',json_build_object('sub',current_setting('quality.b'))::text,true);
do $$
begin
  if exists(select from public.collection_groups where id = current_setting('quality.group')::uuid) then raise exception '타인 그룹 노출'; end if;
  begin
    insert into public.archives(kind,title,group_id) values ('collection','합성 기록',current_setting('quality.group')::uuid);
    raise exception '타인 그룹 연결 허용';
  exception when foreign_key_violation then null; end;
end $$;
rollback;
