-- Community: one shared chat room, all signed-in students and staff.
--
-- Spec (owner's own words, superseding the original PDF's self-contradictory
-- "visible to the group but not saved into database"):
-- "community section with only students being able to chat only, not
-- sending heavey pdfs or photoes like in telegram, but it should be better
-- than it... admins should have permission to block users so that they
-- would not be able to type, you gotta add read time as well, so we could
-- see who actually read the messages and when, and admins gotta should be
-- able to delete messages as well."
--
-- Text-only by construction: there is no attachment/image column on
-- community_messages, so no application code path can persist one.
--
-- Four tables:
--   community_messages      the room itself. Soft-deleted (deleted_at), not
--                            dropped, so a deleted row still exists for
--                            anything that references it (reads) and for
--                            the "message deleted" ghost the UI renders.
--   community_message_reads one row per (message, reader) - who read what,
--                            and when (first-read time; re-viewing a
--                            message never moves it).
--   community_blocks        which students are currently paused from
--                            posting. Row present = blocked. Scoped to
--                            Community only - nothing here touches
--                            profiles.role or any other part of the app.
--   community_rate_limits   one row per user, holding only their last
--                            accepted post time - see
--                            community_claim_post_slot() below for why this
--                            needs to be its own table rather than reading
--                            MAX(created_at) off community_messages.
--
-- No FK from author_id/user_id to profiles(id), matching
-- support_threads.user_id / support_messages.author_id in
-- 20260806011000_create_support_tables.sql - profiles rows are created
-- lazily on first sync, and this codebase's existing messaging feature
-- already made that call.

create table if not exists public.community_messages (
  id         uuid primary key default gen_random_uuid(),
  author_id  text not null,
  body       text not null,
  created_at timestamptz not null default now(),
  -- null = visible. Set together by deleteMessage() in src/lib/community.ts;
  -- normal rendering never shows body once deleted_at is set.
  deleted_at timestamptz,
  deleted_by text,
  constraint community_messages_body_length check (char_length(body) <= 500),
  constraint community_messages_body_not_blank check (char_length(btrim(body)) > 0)
);

create index if not exists community_messages_created_at_idx
  on public.community_messages (created_at);

create table if not exists public.community_message_reads (
  message_id uuid not null references public.community_messages(id) on delete cascade,
  user_id    text not null,
  read_at    timestamptz not null default now(),
  primary key (message_id, user_id)
);

create table if not exists public.community_blocks (
  user_id    text primary key,
  blocked_at timestamptz not null default now(),
  blocked_by text not null,
  -- Shown to the blocked student verbatim (see COMMUNITY_BLOCKED_MESSAGE in
  -- src/lib/community-constants.ts) - optional, staff may leave it blank.
  reason     text
);

create table if not exists public.community_rate_limits (
  user_id         text primary key,
  last_posted_at  timestamptz not null default now()
);

-- Atomic per-user rate limit: "reject a new message if the same user posted
-- within the last N seconds, enforced with an atomic check against
-- created_at, not a client-trusted timestamp" (spec).
--
-- Deliberately its own table + function rather than
-- `select max(created_at) from community_messages where author_id = ...`
-- checked in application code: a check-then-insert done as two round trips
-- from the server action has a race (two requests from the same user
-- arriving close together can both pass the check before either commits).
-- INSERT ... ON CONFLICT ... DO UPDATE ... WHERE is Postgres's documented
-- race-free upsert pattern - the ON CONFLICT path takes a row lock on the
-- user's single rate-limit row, so a second concurrent call from the same
-- user genuinely serializes behind the first rather than racing it.
--
-- Returns true (and records now() as the new last_posted_at) if the caller
-- may post; false (and leaves the stored timestamp untouched) if they must
-- wait. Called from postMessage() in src/lib/community.ts before the
-- message insert.
create or replace function public.community_claim_post_slot(
  p_user_id text,
  p_interval_seconds integer
)
returns boolean
language plpgsql
as $$
declare
  v_affected integer;
begin
  insert into public.community_rate_limits as r (user_id, last_posted_at)
  values (p_user_id, now())
  on conflict (user_id) do update
    set last_posted_at = now()
    where r.last_posted_at <= now() - make_interval(secs => p_interval_seconds);

  get diagnostics v_affected = row_count;
  return v_affected > 0;
end;
$$;

-- Realtime. community_messages is the one table in this app meant to be
-- broadcast-readable: Community is "intentionally shared/public among
-- students, that's the point" (spec), unlike every other user-data table,
-- which CLAUDE.md keeps RLS-free and filters entirely in application code
-- via the service-role client instead. Two things follow from that
-- difference, both scoped to this table only:
--
-- 1. RLS must be ON for Postgres Changes to broadcast a table's row events
--    to a subscriber at all - Realtime evaluates the connecting client's
--    role against the table's policies before forwarding anything.
-- 2. The policy allows anon + authenticated with `using (true)`, not a
--    per-user filter, because this app has no Supabase-Auth JWT to check
--    against (auth is Clerk; the server actions use the service-role key,
--    which bypasses RLS regardless of what is written here) - and because
--    every signed-in student is meant to read every message anyway, a
--    permissive read policy grants the browser's realtime subscription
--    exactly the same room it can already read a page load away.
--
-- community_message_reads, community_blocks and community_rate_limits get
-- none of this: no RLS, no realtime, service-role access only. Read
-- receipts and block status are the two things the spec explicitly called
-- out to "still be handled carefully" - they are never in a client-readable
-- table, only ever returned through the requireRole/getCurrentUserId-gated
-- server actions in src/lib/community.ts.
alter table public.community_messages enable row level security;

drop policy if exists community_messages_select_all on public.community_messages;
create policy community_messages_select_all
  on public.community_messages
  for select
  to anon, authenticated
  using (true);

-- No insert/update/delete policy for anon/authenticated: even with RLS on
-- and a wide-open select policy, the browser can still never write to this
-- table directly. Every write stays behind postMessage()/deleteMessage(),
-- which use the service-role client (bypasses RLS) after their own
-- requireRole/getCurrentUserId + block + rate-limit checks.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'community_messages'
  ) then
    alter publication supabase_realtime add table public.community_messages;
  end if;
end $$;
