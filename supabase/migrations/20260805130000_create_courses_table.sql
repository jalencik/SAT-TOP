-- Phase 8: video course catalog. Store only a YouTube video id and a start
-- time in seconds - never upload video anywhere (CLAUDE.md "Stack").
-- See CLAUDE.md non-negotiable #2: this file must never be edited once it
-- has run against a real environment - add a new migration instead.

create table if not exists public.courses (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  subject         text not null check (subject in ('math', 'english')),
  teacher_name    text not null,
  price           integer not null check (price >= 0),
  currency        text not null default 'UZS',
  video_id        text not null,
  start_time_sec  integer not null default 0 check (start_time_sec >= 0),
  created_at      timestamptz not null default now()
);

create index if not exists courses_subject_idx on public.courses (subject);

alter table public.courses enable row level security;

-- Course catalog is public, non-user data (CLAUDE.md rule #3 is about user
-- data reads) - safe to read without auth. Writes stay service-role only,
-- there is no insert/update/delete policy for anon/authenticated.
create policy "courses are publicly readable"
  on public.courses for select
  to anon, authenticated
  using (true);

-- Placeholder rows so the UI is testable end to end. video_id below is a
-- well-known public YouTube video used purely to prove the -nocookie
-- embed + timestamp mechanism works. Replace every row here with real
-- course names, teacher names, prices, and real lesson video ids before
-- this goes live for students.
insert into public.courses (title, subject, teacher_name, price, video_id, start_time_sec) values
  ('PLACEHOLDER - Math Course: Algebra Foundations', 'math', 'PLACEHOLDER Teacher Name', 350000, 'dQw4w9WgXcQ', 0),
  ('PLACEHOLDER - Math Course: Advanced Problem Solving', 'math', 'PLACEHOLDER Teacher Name', 450000, 'dQw4w9WgXcQ', 900),
  ('PLACEHOLDER - English Course: Reading and Writing', 'english', 'PLACEHOLDER Teacher Name', 350000, 'dQw4w9WgXcQ', 0),
  ('PLACEHOLDER - English Course: Grammar Deep Dive', 'english', 'PLACEHOLDER Teacher Name', 400000, 'dQw4w9WgXcQ', 1800);
