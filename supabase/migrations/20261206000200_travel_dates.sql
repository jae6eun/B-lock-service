begin;
alter table public.archives
  add column departure_date date,
  add column end_date date,
  add constraint travel_date_range check (
    (departure_date is null and end_date is null) or
    (kind = 'travel' and departure_date is not null and end_date is not null
     and departure_date <= end_date)
  );
grant insert (departure_date,end_date), update (departure_date,end_date)
  on public.archives to authenticated;
commit;
