-- Snapshots "how big was the unseen pool when this run was drawn" onto the
-- run itself, so the practice route stops re-deriving it on every render.
--
-- WHY THIS EXISTS - two problems, one cause.
--
-- 1. SPEED. The practice route called resolveFilteredPool() on every render.
--    Every Next/Previous tap fires server actions, each of which revalidates
--    the route, so that call ran on every single question change. It is not
--    cheap: it pages the WHOLE questions table for the section (Math is 1,697
--    rows against a 1,000-row page, so two sequential round trips) and then
--    pages the student's ENTIRE question_attempts history - all to produce two
--    values the screen uses once, at the end: a count and a boolean. That is
--    the 4-5 second wait between questions the owner reported, and it gets
--    worse per-student as the bank and their history grow.
--
-- 2. CORRECTNESS. SessionSummary.tsx does
--        unseenLeft = max(0, remainingUnseen - answered)
--    and its own comment states the assumption plainly: remainingUnseen "was
--    measured when this session was drawn, before these questions were
--    answered". Measuring it live broke that assumption. By the time the
--    summary renders, the questions just answered have ALREADY excluded
--    themselves from the live pool (resolveFilteredPool passes
--    excludeAnswered), and then `answered` was subtracted a second time. A
--    25-question run therefore under-reported "not seen left" by 25.
--
-- Storing the number at draw time is not a workaround for the speed fix - it
-- is what the summary always believed was happening.
--
-- Both columns are nullable on purpose. Runs that were already active when
-- this shipped have no snapshot, and the route falls back to the old live
-- computation for exactly those rows rather than showing a wrong number. New
-- runs always carry it, so the fallback drains away on its own within one
-- session per student and needs no backfill.
alter table public.practice_sessions
  add column if not exists pool_size integer,
  add column if not exists reusing_answered boolean;

comment on column public.practice_sessions.pool_size is
  'Number of questions matching this run''s filters that the student had NOT answered, measured at the moment the run was drawn. Null for runs created before this column existed. Read by the session summary as "N you have not seen left", minus the questions answered during the run.';

comment on column public.practice_sessions.reusing_answered is
  'True when the run had to be drawn from already-answered questions because nothing unseen matched the filter. Measured at draw time, alongside pool_size. Null for runs created before this column existed.';
