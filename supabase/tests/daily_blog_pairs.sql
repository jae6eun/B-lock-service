-- 합성 로컬 DB 테스트. 변경한 데이터는 전부 롤백한다.
begin;
do $$
declare
  owner_id uuid := '11111111-1111-4111-8111-111111111111';
  other_id uuid := '22222222-2222-4222-8222-222222222222';
  p uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); asset uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid(); attached uuid:=gen_random_uuid(); d date:='2099-12-06'; result jsonb;
begin
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insert into storage.objects(id,bucket_id,name) values(asset,'daily-blog',owner_id::text||'/'||repeat('a',64));
  insert into public.blocks(id,activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
    values(b,'합성 사진 공유',d::timestamp at time zone 'Asia/Seoul',(d+1)::timestamp at time zone 'Asia/Seoul',false,false);
  insert into public.blog_entries(id,user_id,day,slot,position,body,photo,block_id) values
    (p,owner_id,d,0,0,null,asset,null),(t,owner_id,d,1,1,'글',null,null),(attached,owner_id,d,0,0,null,asset,b);
  perform public.daily_blog_write(d,0,jsonb_build_object('op','pair','id',p,'textId',t));
  perform public.daily_blog_write(d,1,jsonb_build_object('op','move','id',p,'order',jsonb_build_array(
    jsonb_build_object('id',p,'slot',1),jsonb_build_object('id',t,'slot',1))));
  if not exists(select from public.blog_entries where id=p and slot=1 and paired_text_id=t) then raise exception 'pair move'; end if;
  perform public.daily_blog_write(d,2,jsonb_build_object('op','unpair','id',p));
  perform public.daily_blog_write(d,3,jsonb_build_object('op','pair','id',p,'textId',t));
  perform public.daily_blog_write(d,4,jsonb_build_object('op','remove','id',t));
  if jsonb_array_length(public.daily_blog_read(d)->'entries')<>2 then raise exception 'single removal'; end if;
  perform public.daily_blog_write(d,5,jsonb_build_object('op','undo','id',t));
  perform public.daily_blog_write(d,6,jsonb_build_object('op','removeRow','id',p));
  result:=public.daily_blog_read(d);
  if jsonb_array_length(result->'entries')<>1 or result->'entries'->0->>'id'<>attached::text then raise exception 'protected photo';end if;
  perform set_config('request.jwt.claim.sub',other_id::text,true);
  begin
    perform public.daily_blog_write(d,0,jsonb_build_object('op','undo','id',p));
    raise exception 'foreign undo succeeded';
  exception when invalid_parameter_value then null;end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.daily_blog_write(d,7,jsonb_build_object('op','undo','id',p));
  if jsonb_array_length(public.daily_blog_read(d)->'entries')<>3 then raise exception 'undo failed';end if;
end $$;
rollback;
