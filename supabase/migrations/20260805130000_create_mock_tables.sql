-- Phase 5: mock exam scaffolding.
-- A mock is not a document - it is an ordered list of question IDs plus timing
-- metadata. It reuses the exact question renderer built in Phase 2.
-- See CLAUDE.md non-negotiable #2: never edit a migration that already ran.

create extension if not exists pgcrypto;

create table if not exists public.mocks (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  kind        text not null check (kind in ('generated', 'manual')),
  status      text not null default 'draft' check (status in ('draft', 'published')),
  created_at  timestamptz not null default now()
);

create table if not exists public.mock_modules (
  id              uuid primary key default gen_random_uuid(),
  mock_id         uuid not null references public.mocks(id) on delete cascade,
  section         text not null check (section in ('rw', 'math')),
  module_no       smallint not null check (module_no in (1, 2)),
  variant         text not null default 'base' check (variant in ('base', 'easy', 'hard')),
  time_limit_sec  integer not null,
  question_count  integer not null
);

create table if not exists public.mock_questions (
  mock_module_id  uuid not null references public.mock_modules(id) on delete cascade,
  position        integer not null,
  question_id     text not null references public.questions(id),
  primary key (mock_module_id, position)
);

-- user_id is a Clerk user id (text), not a Supabase auth uid - Phase 2 owns auth.
-- Every read of these two tables must filter by the signed-in user's id at the
-- application layer (CLAUDE.md non-negotiable #3).
create table if not exists public.mock_sessions (
  id                  uuid primary key default gen_random_uuid(),
  user_id             text not null,
  mock_id             uuid not null references public.mocks(id),
  started_at          timestamptz,
  expires_at          timestamptz,
  current_module_id   uuid references public.mock_modules(id),
  status              text not null default 'in_progress'
                        check (status in ('in_progress', 'submitted', 'expired'))
);

create table if not exists public.mock_answers (
  session_id    uuid not null references public.mock_sessions(id) on delete cascade,
  question_id   text not null references public.questions(id),
  choice        text,
  answered_at   timestamptz not null default now(),
  primary key (session_id, question_id)
);

create index if not exists mock_modules_mock_id_idx      on public.mock_modules (mock_id);
create index if not exists mock_questions_module_idx     on public.mock_questions (mock_module_id);
create index if not exists mock_sessions_user_id_idx     on public.mock_sessions (user_id);
create index if not exists mock_sessions_mock_id_idx     on public.mock_sessions (mock_id);
create index if not exists mock_answers_session_idx      on public.mock_answers (session_id);
