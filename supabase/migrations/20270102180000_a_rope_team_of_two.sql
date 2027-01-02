-- THE ROPE TEAM (the owner's pick, 2027-01-02): two friends tie a rope on the
-- 30-day climb. Each practises every day as before; the page shows both of
-- them and how many days in a row they have BOTH practised. Miss a day and the
-- rope starts again.
--
-- Two tables. A team is a short code one friend sends the other; a member row
-- ties a student to a team in slot 1 or 2. One team per student (user_id is
-- the key), two students per team (team_id + slot is unique), so the limits
-- hold in the database and not only in the app.
--
-- Nothing here copies practice data. The days come from dashboard_stats, the
-- same function Home uses, read by the app for the signed-in student and, only
-- after checking they share a team, for their partner: a first name, a day
-- count and whether today is done. Nothing else about the partner is read.
--
-- Deny by default: no grant to public, anon or authenticated; the app reaches
-- these with the service role only.
--
-- Safe to run more than once.

create table if not exists public.rope_teams (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  created_by  text not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.rope_members (
  user_id    text primary key,
  team_id    uuid not null references public.rope_teams (id) on delete cascade,
  slot       smallint not null check (slot in (1, 2)),
  joined_at  timestamptz not null default now(),
  unique (team_id, slot)
);

create index if not exists rope_members_team_idx on public.rope_members (team_id);

alter table public.rope_teams enable row level security;
alter table public.rope_members enable row level security;
revoke all on table public.rope_teams from public, anon, authenticated;
revoke all on table public.rope_members from public, anon, authenticated;

comment on table public.rope_teams is
  'Rope teams on the 30-day climb: a six-letter code one student sends one friend. See rope_members.';
comment on table public.rope_members is
  'Who is on which rope team: one team per student (user_id is the key), slot 1 or 2, so at most two per team.';

-- Check (read-only): both tables exist and nobody but the service role can touch them.
-- select table_name, privilege_type, grantee from information_schema.role_table_grants
--  where table_name in ('rope_teams', 'rope_members') and grantee in ('anon', 'authenticated', 'public');
-- -> no rows.
