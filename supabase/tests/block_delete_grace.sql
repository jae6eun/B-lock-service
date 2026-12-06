-- Replace the synthetic account UUIDs before running on Supabase. All fixtures roll back.
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
create temporary table grace_case(id uuid,archive uuid);
grant select on grace_case to authenticated;
with b as (insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
values('합성 삭제 검증',now()::date,now()::date,false,false) returning id),
a as (insert into public.archives(kind,title) values('collection','합성 일지') returning id)
insert into grace_case select b.id,a.id from b,a;
set local role authenticated;
insert into public.archive_links(block_id,archive_id) select id,archive from grace_case;
do $$
declare b uuid:=(select id from grace_case); deadline timestamptz;
begin
 deadline:=public.block_deletion(b,false);
 if exists(select from public.blocks where id=b) or public.block_deletion(b,false)<>deadline then raise exception '삭제 대기 오류'; end if;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 begin perform public.block_deletion(b,true); raise exception '타인 취소 허용'; exception when no_data_found then null; end;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 perform public.block_deletion(b,true);
 if not exists(select from public.blocks join public.archive_links on block_id=blocks.id where blocks.id=b and archive_id=(select archive from grace_case)) then raise exception '원본 또는 링크 손실'; end if;
 perform public.block_deletion(b,false);
end $$;
reset role;
update public.blocks set delete_after=clock_timestamp()-interval '1 second' where id=(select id from grace_case);
do $$
begin
 begin perform public.block_deletion((select id from grace_case),true);raise exception '만료 후 복구';exception when invalid_parameter_value then null;end;
 delete from public.blocks where id=(select id from grace_case) and delete_after<=clock_timestamp();
 if exists(select from public.blocks where id=(select id from grace_case)) then raise exception '삭제 확정 실패';end if;
end $$;
rollback;
