-- Replace the two fixture account IDs when running in the Dashboard.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare trip uuid; activity uuid; note uuid; obj uuid; plan uuid;
begin
 insert into public.archives(kind,title) values('travel','합성 여행') returning id into trip;
 insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
 values('합성 활동','2091-04-10 10:00+09','2091-04-10 11:00+09',false,false) returning id into activity;
 insert into public.archive_links(archive_id,block_id) values(trip,activity);
 insert into public.planner_items(kind,title,draft) values('schedule','합성 예정',jsonb_build_object('archiveIds',jsonb_build_array(trip))) returning id into plan;
 insert into public.archive_notes(archive_id,title,content,record_date) values(trip,'합성 노트','본문','2091-04-10') returning id into note;
 update public.archive_notes set content='수정' where id=note;
 if not found then raise exception 'owner edit failed'; end if;
 insert into storage.objects(bucket_id,name) values('daily-blog',auth.uid()::text||'/'||encode(sha256(trip::text::bytea),'hex')) returning id into obj;
 perform public.daily_blog_write('2091-04-10',0,jsonb_build_object('op','save','id',gen_random_uuid(),'photo',encode(sha256(trip::text::bytea),'hex'),'blockId',activity));
 if not exists(select from public.travel_block_photos where trip_id=trip and block_id=activity) then raise exception 'missing photo';end if;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 if exists(select from public.travel_block_photos where trip_id=trip) then raise exception 'photo isolation';end if;
 update public.archive_notes set content='타인 변경' where id=note;
 if found then raise exception 'note isolation';end if;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 delete from public.archives where id=trip;
 if not exists(select from public.blocks where id=activity) or not exists(select from public.blog_entries where block_id=activity and photo=obj)
   or exists(select from public.archive_notes where id=note) or exists(select from public.planner_items where id=plan and draft->'archiveIds' ? trip::text)
 then raise exception 'travel deletion failed';end if;
end $$;
rollback;
