begin;
alter table public.planner_items add constraint planner_all_day_range check (
  not (draft ? 'allDay') or coalesce((
    draft->'allDay' = 'true'::jsonb and kind='schedule' and day is not null
    and start_time is null and end_time is null and not (draft ? 'endClock')
    and jsonb_typeof(draft->'endOffset')='number' and (draft->>'endOffset') ~ '^[0-9]+$'
    and (draft->>'endOffset')::numeric between 0 and (date '9999-12-31' - day)
  ),false)
);
create or replace function public.change_plan_scope(target uuid, scope text, patch jsonb, removing boolean)
returns setof public.planner_items language plpgsql security invoker set search_path='' as $$
declare base public.planner_items%rowtype;
  replace_period boolean;
begin
 select * into base from public.planner_items where id=target and user_id=auth.uid() for update;
 if not found then return; end if;
 if scope not in ('one','future','all') or scope is null then raise invalid_parameter_value; end if;
 if removing then
   delete from public.planner_items where user_id=auth.uid() and (id=target or
     (series_id=base.series_id and (scope='all' or (scope='future' and occurrence_day>=base.occurrence_day))));
 else
   -- Apply the complete temporal representation when changing an all-day range or mode.
   replace_period := patch ? 'draft' and (
     (base.draft ? 'allDay') <> (patch->'draft' ? 'allDay')
     or ((base.draft ? 'allDay' or exists (
       select 1 from public.planner_items p where p.series_id=base.series_id and p.draft ? 'allDay'
     )) and (base.start_time is distinct from (patch->>'start_time')::time
       or base.end_time is distinct from (patch->>'end_time')::time
       or base.draft->'endOffset' is distinct from patch->'draft'->'endOffset'
       or base.draft->'endClock' is distinct from patch->'draft'->'endClock'))
   );
   update public.planner_items set title=case when base.title is distinct from patch->>'title' then patch->>'title' else title end,
     kind=case when replace_period or base.kind is distinct from patch->>'kind' then patch->>'kind' else kind end,
     day=case when base.series_id is null then (patch->>'day')::date else day+((patch->>'day')::date-base.day) end,
     start_time=case when replace_period or base.start_time is distinct from (patch->>'start_time')::time then (patch->>'start_time')::time else start_time end,
     end_time=case when replace_period or base.end_time is distinct from (patch->>'end_time')::time then (patch->>'end_time')::time else end_time end,
     draft=case when id=target then coalesce(patch->'draft',draft)
       else (case when replace_period then
           (draft - 'allDay' - 'endOffset' - 'endClock') || jsonb_strip_nulls(jsonb_build_object(
              'allDay',patch->'draft'->'allDay','endOffset',patch->'draft'->'endOffset','endClock',patch->'draft'->'endClock'))
           else draft end)
         || case when base.title is distinct from patch->>'title' then
              jsonb_build_object('activityName',coalesce(patch->'draft'->>'activityName',patch->>'title')) else '{}'::jsonb end
         || case when patch->'draft' ? 'place' and
              (coalesce(base.draft->>'place','') <> coalesce(patch->'draft'->>'place','')
               or base.draft->>'placeId' is distinct from patch->'draft'->>'placeId') then
              jsonb_build_object('place',patch->'draft'->'place','placeId',patch->'draft'->'placeId') else '{}'::jsonb end
         || case when patch->'draft' ? 'endOffset' and
              (coalesce(base.draft->>'endOffset','0') <> patch->'draft'->>'endOffset'
               or base.end_time is distinct from (patch->>'end_time')::time
               or (base.end_time is null and base.draft->>'endClock' is distinct from patch->'draft'->>'endClock')) then
              jsonb_strip_nulls(jsonb_build_object('endOffset',patch->'draft'->'endOffset','endClock',patch->'draft'->'endClock'))
              else '{}'::jsonb end end
   where user_id=auth.uid() and (id=target or (series_id=base.series_id and
     (scope='all' or (scope='future' and occurrence_day>=base.occurrence_day))));
 end if;
 if not removing then select * into base from public.planner_items where id=target; end if;
 return next base;
end $$;
commit;
