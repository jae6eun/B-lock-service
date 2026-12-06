begin;

-- A stale member, missing row or ownership conflict rolls back the whole move.
create function public.move_block_group(members jsonb, delta_minutes integer)
returns integer language plpgsql security invoker set search_path='' as $$
declare affected integer;
begin
  if jsonb_typeof(members) is distinct from 'array' or delta_minutes is null
     or delta_minutes not between -1440 and 1440 then
    raise invalid_parameter_value;
  end if;
  if jsonb_array_length(members) not between 1 and 1000 then raise invalid_parameter_value; end if;
  update public.blocks b set starts_at=b.starts_at+make_interval(mins=>delta_minutes),
    ends_at=b.ends_at+make_interval(mins=>delta_minutes)
  from jsonb_to_recordset(members) as old(id uuid, starts_at timestamptz, ends_at timestamptz)
  where b.id=old.id and b.user_id=auth.uid() and b.delete_after is null
    and b.starts_at=old.starts_at and b.ends_at=old.ends_at;
  get diagnostics affected=row_count;
  if affected<>jsonb_array_length(members) then raise serialization_failure; end if;
  return affected;
end $$;
revoke all on function public.move_block_group(jsonb,integer) from public,anon;
grant execute on function public.move_block_group(jsonb,integer) to authenticated;
commit;
