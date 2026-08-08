-- A student's personal goal-post SAT score, shown as a small target next to
-- their exam date on the dashboard. Not tied to any scoring/prediction system
-- - purely a number the student sets for themselves, same spirit as exam_date
-- (see 20260806003000_add_exam_date_to_profiles.sql).
alter table public.profiles add column if not exists target_score smallint;

-- Postgres has no "add constraint if not exists" - guard manually so this
-- file can be re-run without erroring on a duplicate constraint.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_target_score_range'
  ) then
    alter table public.profiles
      add constraint profiles_target_score_range
      check (target_score is null or (target_score between 400 and 1600));
  end if;
end $$;
