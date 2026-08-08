-- Draft/published visibility for video courses, so an admin can prepare a
-- course (title, teacher, video, chapters) before it goes live rather than
-- it being visible on /courses the moment it's created. Every existing
-- course defaults to 'published' so today's live catalog keeps showing
-- exactly as it does now - only courses created after this migration start
-- as 'draft' until an admin explicitly publishes them (see createCourse in
-- courses-admin.ts).
-- See CLAUDE.md non-negotiable #2: this file must never be edited once it
-- has run against a real environment - add a new migration instead.

alter table public.courses
  add column if not exists status text not null default 'published'
    check (status in ('draft', 'published'));

create index if not exists courses_status_idx on public.courses (status);
