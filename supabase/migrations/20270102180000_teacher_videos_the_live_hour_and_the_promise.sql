-- THREE SAT TOP PRO PIECES THAT STAFF FILL IN (2027-01-02).
--
-- question_videos: a short clip by a SAT TOP teacher on one question, shown in
-- its explanation to Pro students. A YouTube video (unlisted is fine), kept by
-- its 11-character id, the same way the courses keep theirs.
--
-- pro_settings: one row per setting, edited in Admin > SAT TOP Pro.
--   live_hour      the next weekly live Pro lesson: when, what, and the link.
--   score_promise  whether the score promise is shown to students (off until
--                  the owner approves its terms), and the terms themselves.
-- The join link is for Pro students only, so this table is not readable from
-- the browser: the app reads it on the server and decides who sees what.
--
-- Safe to run more than once.

create table if not exists public.question_videos (
  question_id  text primary key references public.questions (id) on delete cascade,
  youtube_id   text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  teacher      text not null default '',
  added_by     text,
  updated_at   timestamptz not null default now()
);

alter table public.question_videos enable row level security;
revoke all on table public.question_videos from public, anon, authenticated;

create table if not exists public.pro_settings (
  key         text primary key check (key in ('live_hour', 'score_promise')),
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  updated_by  text
);

alter table public.pro_settings enable row level security;
revoke all on table public.pro_settings from public, anon, authenticated;

insert into public.pro_settings (key, data) values
  ('live_hour', '{}'::jsonb),
  ('score_promise', '{"on": false}'::jsonb)
on conflict (key) do nothing;
