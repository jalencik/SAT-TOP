-- A practice run that survives the tab being killed.
--
-- Answers and mark-for-review already survive: they are written to
-- question_attempts the instant they are given (CLAUDE.md non-negotiable #5),
-- keyed by user+question, so they are not this table's job. Highlights and
-- notes live in question_annotations for the same reason.
--
-- What had nowhere to live, and was therefore lost on any abrupt exit:
--   * WHICH questions this run is working through. The draw is a random sample
--     taken per page load, so simply reloading handed the student a different
--     25 questions and their place in the old set became meaningless.
--   * where they were in it (current_index)
--   * which answer choices they had crossed out (eliminated)
--   * how long they have been working, across pauses (started_at/paused_*)
create table if not exists public.practice_sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null,
  section         text not null check (section in ('math', 'rw')),

  -- The exact ordered draw. Stored rather than re-sampled: re-sampling on
  -- resume is what made "continue where you left off" impossible.
  question_ids    text[] not null,
  current_index   integer not null default 0,

  -- Crossed-out choices per question: {"<question_id>": ["A","C"]}. A map
  -- rather than a row per cross-out - it is written on every toggle and a
  -- single jsonb overwrite is one round trip instead of an insert/delete pair.
  eliminated      jsonb not null default '{}'::jsonb,

  -- The clock, owned by the server.
  --
  -- Elapsed time is derived as
  --   (coalesce(paused_at, now()) - started_at) - paused_ms
  -- so it cannot be moved by editing localStorage or the device clock. paused_at
  -- being non-null means the run is paused right now; paused_ms is the total of
  -- every completed pause.
  started_at      timestamptz not null default now(),
  paused_at       timestamptz,
  paused_ms       bigint not null default 0 check (paused_ms >= 0),

  -- Enough context to start the NEXT session with the same filter without
  -- re-deriving it from a URL the student may no longer be on.
  filters         jsonb not null default '{}'::jsonb,
  session_length  text not null default '25',

  status          text not null default 'active' check (status in ('active', 'finished')),
  last_seen_at    timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- The hot read: "does this student have a run open in this section?", asked on
-- every visit to the practice route.
create index if not exists practice_sessions_active_idx
  on public.practice_sessions (user_id, section, status);

-- At most one active run per student per section. Without this, two tabs racing
-- on the same section would both insert and the student would resume into
-- whichever one happened to be read first.
create unique index if not exists practice_sessions_one_active_idx
  on public.practice_sessions (user_id, section)
  where status = 'active';
