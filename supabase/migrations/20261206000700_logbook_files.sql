begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('logbook-files','logbook-files',false,10485760,array['application/pdf','application/x-hwp','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/jpeg','image/png','image/webp','image/gif']);

create table public.logbook_files (
 id uuid primary key,
 archive_id uuid not null references public.archives(id) on delete restrict,
 user_id uuid not null default auth.uid(),
 filename text not null check (length(filename) between 1 and 200),
 bytes integer not null check (bytes between 1 and 10485760),
 created_at timestamptz not null default now(),
 removing boolean not null default false,
 object_path text generated always as (user_id::text || '/' || archive_id::text || '/' || id::text) stored
);
create index on public.logbook_files(archive_id);
alter table public.logbook_files enable row level security;
revoke all on public.logbook_files from public,anon,authenticated;
grant select,insert(id,archive_id,filename,bytes),update(removing),delete on public.logbook_files to authenticated;
create policy own_files on public.logbook_files to authenticated using(user_id=auth.uid())
 with check(user_id=auth.uid() and exists(select 1 from public.archives a where a.id=archive_id and a.user_id=auth.uid() and a.kind='collection'));

-- Serialize the Storage insert with a concurrent removal of its reservation.
create function public.can_upload_logbook_file(path text) returns boolean language sql volatile security invoker set search_path=''
as $$ select exists(select 1 from public.logbook_files where user_id=auth.uid() and object_path=path and not removing for share) $$;
revoke all on function public.can_upload_logbook_file(text) from public,anon;
grant execute on function public.can_upload_logbook_file(text) to authenticated;
create policy logbook_objects_insert on storage.objects for insert to authenticated with check
(bucket_id='logbook-files' and public.can_upload_logbook_file(name));
create policy logbook_objects_read on storage.objects for select to authenticated using
(bucket_id='logbook-files' and exists(select 1 from public.logbook_files f where f.object_path=name and f.user_id=auth.uid()));
create policy logbook_objects_delete on storage.objects for delete to authenticated using
(bucket_id='logbook-files' and exists(select 1 from public.logbook_files f where f.object_path=name and f.user_id=auth.uid() and f.removing));

-- Also enforce cleanup for direct Data API requests.
create function public.guard_logbook_file_delete() returns trigger language plpgsql security definer set search_path=''
as $$ begin
 if not old.removing or exists(select 1 from storage.objects where bucket_id='logbook-files' and name=old.object_path) then
   raise exception 'Remove the stored file first' using errcode='23503';
 end if;
 return old;
end $$;
revoke all on function public.guard_logbook_file_delete() from public,anon,authenticated;
create trigger guard_logbook_file_delete before delete on public.logbook_files for each row execute function public.guard_logbook_file_delete();

create view public.available_logbook_files with (security_invoker=true) as
 select f.id,f.archive_id,f.filename,f.created_at,f.bytes,f.user_id from public.logbook_files f
 join storage.objects o on o.bucket_id='logbook-files' and o.name=f.object_path;
revoke all on public.available_logbook_files from public,anon,authenticated;
grant select on public.available_logbook_files to authenticated;
commit;
