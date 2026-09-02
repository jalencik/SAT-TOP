-- Past Papers: per-question answer state, saved the instant an answer is
-- given (CLAUDE.md non-negotiable #5). Deliberately its own table rather
-- than a reuse of public.question_attempts: SAT-TOP-BUILD-SPEC-v2.md
-- section D requires past papers to carry "separate progress" from the
-- digital bank, and question_attempts.question_id already has a hard FK
-- into public.questions - a legacy past-paper question id would violate it.
-- Same shape as question_attempts otherwise, FK'd to past_paper_questions.
create table if not exists public.past_paper_attempts (
  id                uuid primary key default gen_random_uuid(),
  user_id           text not null,
  question_id       text not null references public.past_paper_questions (id),
  selected_choice   text,
  is_correct        boolean,
  answered_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, question_id)
);

create index if not exists past_paper_attempts_user_idx on public.past_paper_attempts (user_id);
create index if not exists past_paper_attempts_question_idx on public.past_paper_attempts (question_id);

-- No RLS policies, matching question_attempts: all reads/writes go through
-- server actions on the service-role client, filtered by the signed-in
-- user's id server-side (CLAUDE.md non-negotiable #3).
