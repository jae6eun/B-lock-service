begin;
alter table public.archives
 drop constraint archives_reading_status_check,
 add constraint archives_reading_status_check check(reading_status in ('to_read','reading','paused','finished')),
 add column genre text check(length(btrim(genre)) between 1 and 160),
 add column publisher text check(length(btrim(publisher)) between 1 and 160),
 add column prior_pages integer check(prior_pages >= 0 and prior_pages <= coalesce(total_pages,2147483647)),
 add column rating smallint check(rating between 1 and 5),
 add column short_review text check(length(btrim(short_review)) between 1 and 300 and short_review !~ '[[:cntrl:]]'),
 add column finished_year integer check(finished_year is null or (finished_year between 1 and 9999 and reading_status is not distinct from 'finished')),
 add constraint personal_reading_fields check(kind='reading' or num_nonnulls(genre,publisher,prior_pages,rating,short_review,finished_year)=0);
grant insert(genre,publisher,prior_pages,rating,short_review,finished_year),
 update(genre,publisher,prior_pages,rating,short_review,finished_year) on public.archives to authenticated;
commit;
