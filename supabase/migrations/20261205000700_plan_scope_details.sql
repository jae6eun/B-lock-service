-- 범위 수정 시 다른 회차의 경험 정보와 실제 Block은 보존한다.
begin;
create or replace function public.change_plan_scope(target uuid, scope text, patch jsonb, removing boolean)
returns setof public.planner_items language plpgsql security invoker set search_path='' as $$
declare base public.planner_items%rowtype;
begin
 select * into base from public.planner_items where id=target and user_id=auth.uid() for update;
 if not found then return; end if;
 if scope not in ('one','future','all') or scope is null then raise invalid_parameter_value; end if;
 if removing then
   delete from public.planner_items where user_id=auth.uid() and (id=target or
     (series_id=base.series_id and (scope='all' or (scope='future' and occurrence_day>=base.occurrence_day))));
 else
   update public.planner_items set title=case when base.title is distinct from patch->>'title' then patch->>'title' else title end,
     kind=case when base.kind is distinct from patch->>'kind' then patch->>'kind' else kind end,
     day=case when base.series_id is null then (patch->>'day')::date else day+((patch->>'day')::date-base.day) end,
     start_time=case when base.start_time is distinct from (patch->>'start_time')::time then (patch->>'start_time')::time else start_time end,
     end_time=case when base.end_time is distinct from (patch->>'end_time')::time then (patch->>'end_time')::time else end_time end,
     draft=case when id=target then coalesce(patch->'draft',draft)
       else draft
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
