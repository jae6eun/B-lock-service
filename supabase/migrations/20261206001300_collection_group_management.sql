begin;

-- The existing composite foreign key keeps group assignment within one owner.
-- On deletion unassign only group_id, preserving the archive and its owner.
alter table public.archives
  drop constraint archives_user_id_group_id_fkey,
  add constraint archives_user_id_group_id_fkey
    foreign key (user_id, group_id)
    references public.collection_groups (user_id, id)
    on delete set null (group_id);

grant update (title), delete on public.collection_groups to authenticated;

commit;
