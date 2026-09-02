-- The real SAT calendar, confirmed by the owner, plus registration deadlines.
--
-- Three things happen here.
--
-- 1. MARCH 2027 WAS WRONG. The seed guessed 2027-03-13 from the usual pattern
--    and flagged it is_confirmed = false. The actual sitting is 2027-03-06.
--    One student had already chosen the wrong date, and profiles.exam_date has
--    no foreign key to this table, so deleting the row would have left them
--    counting down to a date that no longer exists anywhere in the app with no
--    error and no way to notice. Their pick is moved first, then the bad row
--    goes.
--
-- 2. REGISTRATION DEADLINES are now stored. A test date without its deadline
--    is half the information a student actually needs - missing the deadline
--    is how you end up not sitting the exam you were preparing for.
--
-- 3. THESE DATES ARE CONFIRMED. The seed marked everything except August 2026
--    unconfirmed, which is why the picker appends "(to be confirmed)" to every
--    label. The owner has supplied the real calendar, so they are confirmed
--    and that suffix stops being shown for them.
--
-- Deliberately NOT stored here: the time of day. Every sitting starts at 08:00
-- Asia/Tashkent, which is a single fact about the whole calendar rather than a
-- per-row one, and Uzbekistan has had no daylight saving since 1992 so the
-- offset is a constant +05:00. It lives in one place in the application (see
-- EXAM_START_LOCAL_TIME in src/lib/profile.ts) instead of being duplicated
-- across seven rows where six of them could drift.

alter table public.sat_exam_dates
  add column if not exists registration_deadline date;

comment on column public.sat_exam_dates.registration_deadline is
  'Last day to register with College Board for this sitting. Null when unknown.';

-- Move anyone already pointing at the wrong March date before removing it.
update public.profiles
   set exam_date = '2027-03-06'
 where exam_date = '2027-03-13';

insert into public.sat_exam_dates (exam_date, label, region, is_confirmed) values
  ('2027-03-06','March 6, 2027','international', true)
on conflict (exam_date) do nothing;

delete from public.sat_exam_dates where exam_date = '2027-03-13';

-- The confirmed calendar, with deadlines.
update public.sat_exam_dates set registration_deadline = '2026-09-18', is_confirmed = true where exam_date = '2026-10-03';
update public.sat_exam_dates set registration_deadline = '2026-10-23', is_confirmed = true where exam_date = '2026-11-07';
update public.sat_exam_dates set registration_deadline = '2026-11-20', is_confirmed = true where exam_date = '2026-12-05';
update public.sat_exam_dates set registration_deadline = '2027-02-19', is_confirmed = true where exam_date = '2027-03-06';
update public.sat_exam_dates set registration_deadline = '2027-04-16', is_confirmed = true where exam_date = '2027-05-01';
update public.sat_exam_dates set registration_deadline = '2027-05-21', is_confirmed = true where exam_date = '2027-06-05';
