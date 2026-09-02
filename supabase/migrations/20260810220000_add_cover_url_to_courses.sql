-- Per-course cover image, replacing the shared per-subject illustration with
-- a real image an admin uploads (Supabase Storage, referenced by URL - never
-- base64 in the DB, matching every other image in this app). Null means "no
-- cover uploaded yet" - CourseCover.tsx falls back to the existing subject
-- illustration in that case, so already-published courses keep looking fine
-- until an admin gets around to adding a real cover.
alter table public.courses
  add column if not exists cover_url text;

-- Public, unlike bug-report-attachments: course covers are shown on the
-- public /courses page to signed-out visitors, so the bucket itself must
-- allow anonymous reads. Writes still only ever happen through
-- uploadCourseCover() in courses-admin.ts, which re-checks the admin/mentor
-- role itself before ever touching storage.
insert into storage.buckets (id, name, public)
values ('course-covers', 'course-covers', true)
on conflict (id) do nothing;
