-- Course quizzes: a bounded MVP so a course can have a short, multiple-choice
-- check attached to it. Multiple choice only, exactly 4 options, no images,
-- no math rendering, no partial credit - see AGENT_BRIEF for this feature.
-- One quiz per course (unique(course_id)) keeps both the admin screen and
-- the student page simple: no "which quiz" picker to build.
--
-- Mirrors course_chapters/course_resources: course_id FK with cascade
-- delete, sort_order for question ordering, RLS enabled with a public read
-- policy for parity with those tables. In practice every read in this app
-- goes through the service-role client in src/lib/supabase/server.ts (see
-- that file's own comment), so RLS here is defence in depth, not the real
-- gate - the real gate against a student seeing the correct answer before
-- submitting is application code: src/lib/course-quiz.ts never selects
-- correct_choice_index for the pre-submit read, only inside the grading
-- function, after the student has answered.
--
-- See CLAUDE.md non-negotiable #2: this file must never be edited once it
-- has run against a real environment - add a new migration instead.

create table if not exists public.course_quizzes (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses (id) on delete cascade,
  title       text not null default 'Quiz',
  created_at  timestamptz not null default now(),
  unique (course_id)
);

create index if not exists course_quizzes_course_id_idx on public.course_quizzes (course_id);

alter table public.course_quizzes enable row level security;

create policy "course quizzes are publicly readable"
  on public.course_quizzes for select
  to anon, authenticated
  using (true);

create table if not exists public.course_quiz_questions (
  id                    uuid primary key default gen_random_uuid(),
  quiz_id               uuid not null references public.course_quizzes (id) on delete cascade,
  prompt                text not null,
  choices               jsonb not null check (jsonb_array_length(choices) = 4),
  correct_choice_index  integer not null check (correct_choice_index >= 0 and correct_choice_index <= 3),
  sort_order            integer not null default 0,
  created_at            timestamptz not null default now()
);

create index if not exists course_quiz_questions_quiz_id_idx on public.course_quiz_questions (quiz_id);

alter table public.course_quiz_questions enable row level security;

create policy "course quiz questions are publicly readable"
  on public.course_quiz_questions for select
  to anon, authenticated
  using (true);
