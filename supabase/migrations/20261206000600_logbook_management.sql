begin;
grant update(title) on public.archives to authenticated;

-- Existing foreign keys remove links/notes and detach Focus sessions. Planner
-- drafts store archive IDs in JSON, so remove the deleted ID there as well.
create function public.detach_deleted_logbook() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  update public.planner_items set draft=jsonb_set(draft,'{archiveIds}',(draft->'archiveIds')-old.id::text)
  where user_id=old.user_id and draft->'archiveIds' ? old.id::text;
  return null;
end $$;
create trigger detach_deleted_logbook after delete on public.archives
for each row when (old.kind='collection') execute function public.detach_deleted_logbook();
revoke all on function public.detach_deleted_logbook() from public,anon,authenticated;
commit;
