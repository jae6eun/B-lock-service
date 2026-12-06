-- Substitute two synthetic user IDs. Rolls back all changes.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare book uuid;
begin
 insert into public.archives(kind,title,reading_status,genre,publisher,rating,short_review,total_pages,prior_pages)
 values ('reading','합성 도서','paused','산문','합성 출판사',4,'다시 읽고 싶은 문장',100,50) returning id into book;
 update public.archives set reading_status='finished',finished_year=2024 where id=book;
 begin
  update public.archives set prior_pages=101 where id=book;
  raise exception 'invalid pages accepted'; exception when check_violation then null;
 end;
 begin
  update public.archives set rating=6 where id=book;
  raise exception 'invalid rating accepted'; exception when check_violation then null;
 end;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 if exists(select from public.archives where id=book) then raise exception 'cross-account read';end if;
 update public.archives set rating=1 where id=book;
 if found then raise exception 'cross-account write';end if;
end $$;
rollback;
