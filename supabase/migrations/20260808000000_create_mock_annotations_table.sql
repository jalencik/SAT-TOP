-- Wave 2 Agent 1: highlights and notes inside the timed mock exam.
--
-- This is NOT the practice highlighter's table. question_annotations
-- (20260806201000) is keyed by (user_id, question_id) only, and its own
-- header comment says the mock exam must not read it - a self-written
-- practice note like "answer is C, missed this last time" would otherwise
-- resurface, unredacted, the next time that same question turned up inside a
-- timed module. That is an answer leak wearing a highlighter costume.
--
-- So a mock highlight is scoped to the SESSION it was drawn in, not just the
-- question. A fresh mock attempt is a blank slate, exactly like sitting down
-- to a new Bluebook exam - nothing carries over from a practice session, and
-- nothing carries over from a previous attempt at the same mock either.
--
-- Everything else about how a highlight is addressed - target, start/end
-- offset over the block's flattened text, quoted_text checked on load,
-- colour/underline_style - is identical to question_annotations. See that
-- migration and 20260807130000 for why the addressing works this way; it is
-- not repeated here.

create table if not exists public.mock_annotations (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null,
  session_id    uuid not null references public.mock_sessions(id) on delete cascade,
  question_id   text not null references public.questions(id),
  target        text not null check (target in ('stimulus', 'stem')),
  start_offset  integer not null check (start_offset >= 0),
  end_offset    integer not null,
  quoted_text   text not null,
  colour        text not null default 'yellow' check (colour in ('yellow', 'blue', 'pink')),
  underline_style text not null default 'none' check (underline_style in ('none', 'solid', 'dashed', 'dotted')),
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_offset > start_offset)
);

-- Every read is "this student's highlights on this question in this attempt"
-- (CLAUDE.md non-negotiable #3).
create index if not exists mock_annotations_user_session_question_idx
  on public.mock_annotations (user_id, session_id, question_id);
