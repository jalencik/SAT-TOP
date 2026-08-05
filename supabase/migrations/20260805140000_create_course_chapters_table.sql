-- Phase 8: named jump points into a course's single recorded video.
-- "One long video, many entry points" - never cut lessons into clips
-- (AGENT_BRIEF Part A). Each row is a label plus a second offset into the
-- parent course's video_id, not a separate video.

create table if not exists public.course_chapters (
  id              uuid primary key default gen_random_uuid(),
  course_id       uuid not null references public.courses (id) on delete cascade,
  label           text not null,
  start_time_sec  integer not null check (start_time_sec >= 0),
  sort_order      integer not null default 0
);

create index if not exists course_chapters_course_id_idx on public.course_chapters (course_id);

alter table public.course_chapters enable row level security;

create policy "course chapters are publicly readable"
  on public.course_chapters for select
  to anon, authenticated
  using (true);

-- Placeholder chapters for the placeholder courses seeded in
-- 20260805130000_create_courses_table.sql - replace alongside those rows.
insert into public.course_chapters (course_id, label, start_time_sec, sort_order)
select id, 'Introduction', 0, 1 from public.courses
union all
select id, 'Core concepts', 300, 2 from public.courses
union all
select id, 'Practice problems', 900, 3 from public.courses;
