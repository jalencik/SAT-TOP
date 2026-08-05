-- One row per (user, question): current answer state. Powers the filter
-- tree's status filter, Saved, Mistakes, the question screen's autosave/
-- resume, and the community "X% chose this" stat (Phase 3 display, Phase 2
-- collection only - see CLAUDE.md data rules).
create table if not exists public.question_attempts (
  id                uuid primary key default gen_random_uuid(),
  user_id           text not null,
  question_id       text not null references public.questions(id),
  selected_choice   text,                    -- mcq: label ('A'..); spr: entered value
  is_correct        boolean,
  marked_for_review boolean not null default false,
  saved             boolean not null default false,
  answered_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, question_id)
);

create index if not exists question_attempts_user_idx on public.question_attempts (user_id);
create index if not exists question_attempts_question_idx on public.question_attempts (question_id);
