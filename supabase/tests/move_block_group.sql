-- Replace these fixture user IDs with two test account IDs in the Dashboard.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare a uuid; b uuid; members jsonb; t timestamptz:='2091-12-31 23:15+09';
begin
  insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
    values ('합성 체류',t,t+interval '1 hour',false,false) returning id into a;
  perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
  insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
    values ('합성 체류 B',t,t+interval '1 hour',false,false) returning id into b;
  perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
  members:=jsonb_build_array(jsonb_build_object('id',a,'starts_at',t,'ends_at',t+interval '1 hour'));
  begin
    perform public.move_block_group(members || jsonb_build_array((members->0)||jsonb_build_object('id',b)),15);
    raise exception 'ownership failure';
  exception when serialization_failure then null;
  end;
  if (select starts_at from public.blocks where id=a)<>t then raise exception 'partial move'; end if;
  perform public.move_block_group(members,60);
  begin
    perform public.move_block_group(members,60);
    raise exception 'stale move';
  exception when serialization_failure then null;
  end;
  if (select ends_at from public.blocks where id=a)<>t+interval '2 hours' then raise exception 'duration changed'; end if;
  begin
    perform public.create_schedule_with_deadline(
      '{"kind":"schedule","title":"합성 쌍 롤백","day":"2091-12-01"}',
      '{"kind":"deadline","title":"합성 쌍 롤백","day":"2091-12-01","start_time":"invalid"}',null);
    raise exception 'invalid deadline accepted';
  exception when invalid_datetime_format then null;
  end;
  if exists(select 1 from public.planner_items where title='합성 쌍 롤백') then raise exception 'partial schedule'; end if;
end $$;
rollback;
