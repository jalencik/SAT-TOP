-- Students pick their test date from the real SAT calendar instead of typing
-- an arbitrary date. Held as data, not a hardcoded list, because the calendar
-- changes every year and an admin must be able to correct it without a deploy.
-- is_confirmed marks rows checked against collegeboard.org; only the August 22,
-- 2026 sitting was confirmed against an official page at seed time, the rest
-- follow the usual pattern and need an admin to confirm them.
create table if not exists public.sat_exam_dates (
  exam_date    date primary key,
  label        text not null,
  region       text not null default 'international',
  is_confirmed boolean not null default false
);

insert into public.sat_exam_dates (exam_date, label, region, is_confirmed) values
  ('2026-08-22','August 22, 2026','international', true),
  ('2026-10-03','October 3, 2026','international', false),
  ('2026-11-07','November 7, 2026','international', false),
  ('2026-12-05','December 5, 2026','international', false),
  ('2027-03-13','March 13, 2027','international', false),
  ('2027-05-01','May 1, 2027','international', false),
  ('2027-06-05','June 5, 2027','international', false)
on conflict (exam_date) do nothing;
