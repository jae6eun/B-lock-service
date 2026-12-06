begin;
alter table public.blocks add column delete_after timestamptz;
create index blocks_pending_deletion on public.blocks(delete_after) where delete_after is not null;
create policy hide_pending_blocks on public.blocks as restrictive for select to authenticated
  using(delete_after is null);

create function public.block_deletion(target uuid, undo boolean) returns timestamptz
language plpgsql security definer set search_path='' as $$
declare deadline timestamptz;
begin
  select delete_after into strict deadline from public.blocks
    where id=target and user_id=auth.uid() for update;
  if undo then
    if deadline is null or deadline<=clock_timestamp() then raise invalid_parameter_value; end if;
    update public.blocks set delete_after=null where id=target;
  elsif deadline is null then
    deadline:=clock_timestamp()+interval '8 seconds';
    update public.blocks set delete_after=deadline where id=target;
  end if;
  return deadline;
end $$;
revoke all on function public.block_deletion(uuid,boolean) from public,anon;
grant execute on function public.block_deletion(uuid,boolean) to authenticated;

create extension if not exists pg_cron;
select cron.schedule('b-lock-finalize-deletions','* * * * *',
  'delete from public.blocks where delete_after <= clock_timestamp()');
commit;
