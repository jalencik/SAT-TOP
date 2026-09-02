-- Wave 2 Courses: richer, admin-manageable course metadata. Adds a short
-- summary and a teacher credential line (both shown on the card/detail
-- page), plus a resources table for PDFs/links so admins never need a code
-- change to attach a worksheet or reading list to a course. See CLAUDE.md
-- "Data rules" - resources are referenced by URL, never base64 in the DB.
-- See CLAUDE.md non-negotiable #2: this file must never be edited once it
-- has run against a real environment - add a new migration instead.

alter table public.courses
  add column if not exists summary text not null default '';
alter table public.courses
  add column if not exists teacher_title text not null default '';

create table if not exists public.course_resources (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses (id) on delete cascade,
  title       text not null,
  url         text not null,
  kind        text not null default 'pdf' check (kind in ('pdf', 'link')),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists course_resources_course_id_idx on public.course_resources (course_id);

alter table public.course_resources enable row level security;

-- Same reasoning as courses/course_chapters: public catalog data, safe to
-- read without auth. Writes stay service-role only (admin server actions).
create policy "course resources are publicly readable"
  on public.course_resources for select
  to anon, authenticated
  using (true);
