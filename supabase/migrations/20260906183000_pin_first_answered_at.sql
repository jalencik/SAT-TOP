-- A day a student really practised must never be taken back.
--
-- THE BUG. question_attempts holds ONE row per (user_id, question_id), and
-- submitAnswer (src/lib/practice-session.ts) upserts `answered_at = now()`
-- every time a choice is picked - including a re-pick weeks later. answered_at
-- is therefore "when this question was LAST answered", not "when this student
-- last practised", and it is the only timestamp the dashboard had to build the
-- streak and the 7-day strip from (src/lib/dashboard.ts).
--
-- So re-answering an old question MOVES that attempt's day forward, and if it
-- was the only attempt on the original day, that day silently stops counting -
-- a streak the student really earned shortens after the fact, and a square in
-- the strip goes dark. Measured on the live table on 2026-09-06: one row does
-- exactly this today - user_3HVmobYp7PKarJgL8JFufiU67tQ has an attempt
-- created 2026-08-06 whose answered_at now reads 2026-09-03. One row because
-- the app is young; the re-pick loop is a core habit (Mistakes practice exists
-- to encourage it) so this only gets worse with 300 students on it.
--
-- THE FIX. A second timestamp that is written once and then pinned. answered_at
-- keeps its current meaning - the mock scorer, the checkpoint scoping in
-- src/lib/performance.ts and the run scoping in getSessionAnsweredResults all
-- depend on it being the LATEST answer, and none of them should change.
alter table public.question_attempts
  add column if not exists first_answered_at timestamptz;

-- Backfill. created_at is the row's insert time, and for an answered row the
-- insert was that first answer - which makes it the best surviving record of a
-- day answered_at has since overwritten. least() rather than created_at alone
-- because the two are the same instant for a row answered once, and taking the
-- earlier of them is right in either direction.
--
-- Known imprecision, and it is the safe direction: a question that was SAVED
-- or MARKED before it was ever answered got its row (and its created_at) on
-- that earlier day, so its backfilled first answer can read a day or two early.
-- That can only ever ADD a day to a historic heatmap, never remove one, and it
-- affects only rows that already exist - the trigger below is exact from here
-- on, because it keys on answered_at rather than on the row's age.
update public.question_attempts
   set first_answered_at = least(created_at, answered_at)
 where answered_at is not null
   and first_answered_at is null;

-- Pinned in the DATABASE, not in the application. submitAnswer is not the only
-- writer of this table (setSaved and setMarkedForReview upsert into it too, and
-- the admin and import scripts touch it), and "once earned, never lost" is a
-- property of the data rather than of one code path - a trigger is the only
-- place that covers every writer, including ones written after this migration.
--
-- BEFORE INSERT OR UPDATE, so the value is settled before the row is stored:
--   * on an UPDATE where the row already has one, the old value wins outright.
--     PostgREST's upsert is INSERT ... ON CONFLICT DO UPDATE and never lists
--     this column, so nothing would overwrite it anyway - this makes that a
--     guarantee instead of a coincidence.
--   * otherwise, the first answered_at to arrive becomes it.
--   * a row with no answer yet (a save or a mark) leaves it null and picks one
--     up on the day the question is actually answered.
create or replace function public.question_attempts_pin_first_answered_at()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and old.first_answered_at is not null then
    new.first_answered_at := old.first_answered_at;
  elsif new.first_answered_at is null and new.answered_at is not null then
    new.first_answered_at := new.answered_at;
  end if;
  return new;
end;
$$;

drop trigger if exists question_attempts_pin_first_answered_at on public.question_attempts;
create trigger question_attempts_pin_first_answered_at
  before insert or update on public.question_attempts
  for each row execute function public.question_attempts_pin_first_answered_at();
