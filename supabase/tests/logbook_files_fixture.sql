-- Local synthetic Storage schema only. Real object mutations use the Storage API.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare book uuid; file uuid:=gen_random_uuid(); path text; activity uuid; saved_photo uuid;
begin
 insert into public.archives(kind,title) values('collection','합성 자료') returning id into book;
 insert into public.blocks(activity_name,starts_at,ends_at,start_is_estimated,end_is_estimated)
 values('합성 활동','2091-06-02 10:00+09','2091-06-02 11:00+09',false,false) returning id into activity;
 insert into public.archive_links(archive_id,block_id) values(book,activity);
 insert into storage.objects(bucket_id,name) values('daily-blog',auth.uid()::text||'/'||repeat('a',64)) returning id into saved_photo;
 perform public.daily_blog_write('2091-06-02',0,jsonb_build_object('id',gen_random_uuid(),'op','save','blockId',activity,'photo',repeat('a',64),'slot',0,'position',0));
 insert into public.logbook_files(id,archive_id,filename,bytes) values(file,book,'합성.pdf',20) returning object_path into path;
 if exists(select from public.available_logbook_files where id=file) then raise exception 'pending counted';end if;
 insert into storage.objects(bucket_id,name) values('logbook-files',path);
 if not exists(select from public.available_logbook_files where id=file) then raise exception 'missing file';end if;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 if exists(select from public.available_logbook_files where id=file) or exists(select from storage.objects where name=path) then raise exception 'cross-account read';end if;
 update public.logbook_files set removing=true where id=file;
 if found then raise exception 'cross-account update';end if;
 delete from storage.objects where name=path;
 if found then raise exception 'cross-account delete';end if;
 begin
 insert into storage.objects(bucket_id,name) values('logbook-files',path);
 raise exception 'cross-account upload';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 update public.logbook_files set removing=true where id=file;
 begin
 delete from public.logbook_files where id=file;
 raise exception 'lost object reference';exception when foreign_key_violation then null;end;
 begin
 delete from public.archives where id=book;
 raise exception 'deleted book prematurely';exception when restrict_violation or foreign_key_violation then null;end;
 delete from storage.objects where name=path;
 delete from public.logbook_files where id=file;
 delete from public.archives where id=book;
 if not exists(select from public.blocks where id=activity) or not exists(select from public.blog_entries where block_id=activity and blog_entries.photo=saved_photo) then raise exception 'lost Block or photo';end if;
end $$;
rollback;
