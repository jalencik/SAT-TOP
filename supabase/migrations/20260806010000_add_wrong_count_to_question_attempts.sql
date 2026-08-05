-- New Infrastructure, Mistakes section: "it shows how many times I have
-- mistaken". question_attempts holds one row per user+question, so the
-- running total of wrong answers needs its own column rather than being
-- derivable from the single current state.
alter table public.question_attempts
  add column if not exists wrong_count integer not null default 0;
