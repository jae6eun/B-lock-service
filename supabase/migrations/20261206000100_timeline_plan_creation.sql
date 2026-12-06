begin;
create or replace function public.create_plan_series(item jsonb, rule jsonb) returns setof public.planner_items
language plpgsql security invoker set search_path='' as $$
declare sid uuid; first_day date := (item->>'day')::date; d date := first_day;
 n integer := 0; step integer := 0; cutoff date := (rule->>'until')::date;
 maximum integer := (rule->>'count')::integer; freq text := rule->>'frequency';
 stride integer := coalesce((rule->>'interval')::integer,1);
begin
 if stride not between 1 and 100 or first_day is null or freq is null or freq not in ('daily','weekly','monthly','yearly')
 or (maximum is null and cutoff is null) or maximum not between 1 and 1000 or cutoff<first_day
 then raise invalid_parameter_value; end if;
 if jsonb_typeof(coalesce(rule->'weekdays','[]')) <> 'array' or exists (
   select 1 from jsonb_array_elements(coalesce(rule->'weekdays','[]')) v where v not in ('1','2','3','4','5','6','7')
 ) then raise invalid_parameter_value; end if;
 insert into public.plan_series(rule) values(rule) returning id into sid;
 loop
   exit when d>cutoff or n>=maximum;
   if freq<>'weekly' or ((coalesce(jsonb_array_length(rule->'weekdays'),0)=0 and extract(isodow from d)=extract(isodow from first_day))
      or (rule->'weekdays') @> jsonb_build_array(extract(isodow from d)::int)) then
     n:=n+1;
     if n>1000 then raise invalid_parameter_value; end if;
     return query insert into public.planner_items(kind,title,day,start_time,end_time,series_id,occurrence_day,draft)
       values(item->>'kind',item->>'title',d,(item->>'start_time')::time,(item->>'end_time')::time,sid,d,coalesce(item->'draft','{}')) returning *;
   end if;
   exit when n>=maximum or d=cutoff;
   step:=step+1;
   if freq='weekly' and extract(isodow from d)=7 then
     step:=step+7*(stride-1);
   end if;
   d:=case freq when 'monthly' then (first_day+make_interval(months=>step*stride))::date
     when 'yearly' then (first_day+make_interval(years=>step*stride))::date when 'daily' then first_day+step*stride else first_day+step end;
 end loop;
 if n=0 then raise invalid_parameter_value; end if;
end $$;

-- Create the two independent Planner entries atomically. Each repeated deadline
-- is offset from its schedule occurrence, including custom weekly schedules.
create function public.create_schedule_with_deadline(item jsonb,due jsonb,recurrence jsonb)
returns setof public.planner_items language plpgsql security invoker set search_path='' as $$
declare occurrence public.planner_items%rowtype; due_series uuid;
  offset_days integer := (due->>'day')::date - (item->>'day')::date;
begin
 if (item->>'kind') is distinct from 'schedule' or (due->>'kind') is distinct from 'deadline'
    or offset_days is null then raise invalid_parameter_value; end if;
 if recurrence is null then
   return query insert into public.planner_items(kind,title,day,start_time,end_time,draft)
     select entry->>'kind',entry->>'title',(entry->>'day')::date,(entry->>'start_time')::time,
       (entry->>'end_time')::time,coalesce(entry->'draft','{}'::jsonb)
     from (values(item),(due)) as records(entry) returning *;
 else
   insert into public.plan_series(rule) values(recurrence || jsonb_build_object('scheduleDayOffset',offset_days)) returning id into due_series;
   for occurrence in select * from public.create_plan_series(item,recurrence) loop
     return next occurrence;
     return query insert into public.planner_items(kind,title,day,start_time,series_id,occurrence_day,draft)
       values('deadline',due->>'title',occurrence.day+offset_days,(due->>'start_time')::time,
         due_series,occurrence.day+offset_days,coalesce(due->'draft','{}'::jsonb)) returning *;
   end loop;
 end if;
end $$;
revoke all on function public.create_schedule_with_deadline(jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.create_schedule_with_deadline(jsonb,jsonb,jsonb) to authenticated;
commit;
