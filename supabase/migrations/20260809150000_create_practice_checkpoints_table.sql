-- A permanent record of "how did this batch go", written every time an
-- Endless question-bank session crosses a batch of ENDLESS_BATCH questions
-- (see src/components/practice/QuestionScreen.tsx and the ENDLESS_BATCH
-- constant in src/app/app/question-bank/[section]/practice/page.tsx and
-- src/components/practice/FilterTree.tsx - kept at 25 in all three).
--
-- The 10/25/50 fixed-length checkpoints (SessionSummary.tsx) are NOT written
-- here or anywhere else - they are, and remain, a purely in-memory summary
-- built from React state for that one screen. Endless is the one mode that
-- now ALSO persists its checkpoint, which is what backs the new Performance
-- page (src/app/app/performance/page.tsx) and its "beautiful and
-- professional analytics": a per-checkpoint score plus a domain-level
-- breakdown, so trends across many checkpoints are possible without
-- recomputing anything from question_attempts.
--
-- No RLS: this app filters every read by the signed-in user's id in
-- application code via the service-role client (see question_attempts,
-- practice_sessions, question_annotations and every other user-data table) -
-- matching that convention rather than inventing a new one.
create table if not exists public.practice_checkpoints (
  id                 uuid primary key default gen_random_uuid(),
  user_id            text not null,
  section            text not null check (section in ('math', 'rw')),

  -- Loosely tied to the practice_sessions row this batch was drawn from, for
  -- traceability only - no foreign key, so a session row being cleaned up
  -- later can never block or cascade-delete a checkpoint a student already
  -- earned.
  session_id         uuid,

  -- Stored explicitly rather than assumed to be exactly ENDLESS_BATCH: a
  -- checkpoint reached right as a filtered pool runs dry (or a session
  -- resumed mid-batch) can legitimately be answered on fewer than 25
  -- questions, and the Performance page should say what actually happened.
  questions_answered integer not null check (questions_answered > 0),
  correct_count      integer not null check (correct_count >= 0),
  constraint practice_checkpoints_correct_le_answered
    check (correct_count <= questions_answered),

  -- Per-domain score for this one batch: {"Domain name": {"correct": n, "total": n}}.
  -- A domain, not a skill, breakdown - skills run into the dozens per
  -- section and would fragment a 25-question batch into mostly 1-question
  -- rows; the handful of domains per section is what makes a trend readable
  -- across many checkpoints on the Performance page.
  domain_breakdown   jsonb not null default '{}'::jsonb,

  created_at         timestamptz not null default now()
);

-- The Performance page's only query: this student's own checkpoints, most
-- recent first.
create index if not exists practice_checkpoints_user_idx
  on public.practice_checkpoints (user_id, created_at desc);
