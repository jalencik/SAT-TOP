-- Phase 5 Step 3: what the exam session runtime needs on top of Step 1's tables.
--
-- A student sits FOUR modules out of the six a mock defines:
--   R&W Module 1 (base) -> R&W Module 2 (easy|hard)
--   -> Math Module 1 (base) -> Math Module 2 (easy|hard)
--
-- mock_sessions holds only ONE started_at/expires_at pair, so those columns
-- describe the module running RIGHT NOW - they are what the countdown renders
-- and what "has this expired?" compares against on every read. This table is
-- the history the session row cannot hold: one row per module actually sat,
-- the score that decided routing, and how the module ended.
--
-- Both are needed. Without the session columns, checking expiry would mean a
-- join on every read. Without this table, resume cannot tell module 2 from
-- module 4, and the adaptive routing decision has nowhere to be recorded.
--
-- CLAUDE.md non-negotiable #2: this is a NEW file. The already-applied
-- 20260805130000_create_mock_tables.sql is not edited.

create table if not exists public.mock_session_modules (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.mock_sessions(id) on delete cascade,
  mock_module_id  uuid not null references public.mock_modules(id),

  -- 1..4 in the order the student sits them. Also the resume pointer: the
  -- highest seq with submitted_at still null is where the student left off.
  seq             smallint not null check (seq between 1 and 4),

  -- Null until the student presses Start. The clock does not run while a
  -- student is between modules - only a live module has these set.
  started_at      timestamptz,
  expires_at      timestamptz,

  -- Set once, when the module is finalised. Never cleared. Every write to
  -- mock_answers for this module is rejected once this is non-null, which is
  -- what stops a second browser tab from answering a closed module.
  submitted_at    timestamptz,

  -- Raw number correct. For a Module 1 this is the value adaptive routing
  -- compared against the threshold to pick the easy or hard Module 2.
  raw_score       integer,

  -- 'student' = pressed submit. 'timeout' = expires_at passed and the next
  -- read of the session closed the module on the server's authority, whether
  -- or not the student was connected.
  ended_by        text check (ended_by in ('student', 'timeout')),

  -- One row per position, and a module can never be sat twice in one session.
  unique (session_id, seq),
  unique (session_id, mock_module_id)
);

create index if not exists mock_session_modules_session_idx
  on public.mock_session_modules (session_id);

-- Mark-for-review during an exam. Lives on the answer row so a marked-but-
-- unanswered question is one row with choice null, and the navigator can be
-- rebuilt on resume from a single read of mock_answers.
alter table public.mock_answers
  add column if not exists marked_for_review boolean not null default false;
