-- Reporting a message in Community, and the queue that answers it.
--
-- WHY THIS EXISTS. The room has Delete and Block for staff and nothing else.
-- Staff see exactly what students see, in the same feed, in the same order -
-- so a message is only moderated if a staff member happens to be scrolling
-- when it is on screen. The owner's own screenshot of the live room contains
-- a racial slur posted by a student, which had been sitting there unremarked.
-- ~300 students aged 13-18 are about to be invited in. "Somebody might scroll
-- past it" is not a moderation policy.
--
-- WHAT THIS ADDS
--   community_message_reports      one row per (message, reporter). The queue
--                                   at /app/admin/community reads it.
--   community_report_rate_limits   one row per reporter, holding the current
--                                   counting window - see
--                                   community_claim_report_slot() below.
--   community_report_queue()       the queue itself, grouped in Postgres.
--   community_open_report_message_count()  the number behind the staff badge.
--
-- THERE IS NO FREE-TEXT COLUMN ON A REPORT, and that is by construction, not
-- by omission - exactly like community_messages having no attachment column.
-- A note field on a report about a 14-year-old, written by another 14-year-old,
-- is a second stream of unmoderated student text about a named classmate,
-- readable by four staff accounts, with nothing watching it. At this size the
-- category is all a moderator needs: they can see the message.

create table if not exists public.community_message_reports (
  id          uuid primary key default gen_random_uuid(),
  message_id  uuid not null references public.community_messages(id) on delete cascade,
  -- Clerk user id. No FK to profiles(id), matching community_messages.author_id
  -- and support_threads.user_id - profiles rows are created lazily on first
  -- sync, and this codebase already made that call.
  reporter_id text not null,
  category    text not null,
  created_at  timestamptz not null default now(),
  -- The moderation state lives on the REPORT, not on the message, and every
  -- report for one message is resolved together by the actions in
  -- src/lib/community.ts. One consequence is deliberate and worth having: a
  -- NEW report arriving on a message that was already dismissed leaves one
  -- 'open' row behind three resolved ones, and community_report_queue() below
  -- puts that message back at the top of the queue rather than letting it
  -- hide under the old decision.
  status      text not null default 'open',
  reviewed_at timestamptz,
  reviewed_by text,
  -- ONE REPORT PER STUDENT PER MESSAGE, enforced here rather than by a
  -- disabled button. reportMessage() inserts with ON CONFLICT DO NOTHING, so
  -- a student who reports the same message twice - a double tap, a reload, a
  -- direct call to the server action from devtools - creates no second row
  -- and cannot inflate the reporter count a moderator is about to act on.
  -- It is also what makes count(*) below an honest count of DISTINCT people.
  constraint community_message_reports_one_per_reporter unique (message_id, reporter_id),
  -- The five categories the student is offered, spelled out here so a
  -- hand-written insert or a future screen cannot invent a sixth that no
  -- moderator UI knows how to label. Mirrors
  -- src/components/community/report-categories.ts.
  constraint community_message_reports_category check (
    category in ('harassment', 'hate', 'spam', 'inappropriate', 'other')
  ),
  constraint community_message_reports_status check (
    status in ('open', 'reviewed', 'action_taken', 'dismissed')
  )
);

-- The queue is "open first, newest first"; the badge counts open rows. Both
-- are served by this. There is deliberately no separate index on message_id:
-- the unique constraint above already creates one with message_id leading.
create index if not exists community_message_reports_status_created_idx
  on public.community_message_reports (status, created_at desc);

-- Windowed flood guard for the report endpoint. Same shape and the same
-- reasoning as community_rate_limits/community_claim_post_slot() in
-- 20260809120000: its own table and an atomic upsert, because a
-- check-then-insert done as two round trips from a server action races itself
-- when two calls from the same student arrive together.
--
-- Its own table rather than reusing community_rate_limits: that row is the
-- POSTING slot, and reporting a message must never cost a student the ability
-- to speak (nor the reverse).
create table if not exists public.community_report_rate_limits (
  user_id           text primary key,
  window_started_at timestamptz not null default now(),
  reports_in_window integer not null default 0
);

-- Returns true and records the report if the caller is inside their allowance,
-- false and changes nothing if they are not.
--
-- A COUNT PER WINDOW, not "one every N seconds" like the posting slot. The
-- unique constraint above already caps a determined student at one row per
-- message that actually exists, so the thing left to stop is someone hammering
-- the endpoint - and a legitimate student meeting a spam flood genuinely does
-- report three or four messages in a row. A window lets them, and still refuses
-- a script.
--
-- The ON CONFLICT path takes a row lock on that user's single row, so a second
-- concurrent call from the same user serializes behind the first instead of
-- racing it. The WHERE clause is what makes the refusal atomic: when it does
-- not match, no row is returned, RETURNING ... INTO leaves v_count null, and
-- the stored window is left exactly as it was.
create or replace function public.community_claim_report_slot(
  p_user_id text,
  p_window_seconds integer,
  p_max_in_window integer
)
returns boolean
language plpgsql
as $$
declare
  v_count integer;
begin
  insert into public.community_report_rate_limits as r (user_id, window_started_at, reports_in_window)
  values (p_user_id, now(), 1)
  on conflict (user_id) do update
    set window_started_at = case
          when r.window_started_at <= now() - make_interval(secs => p_window_seconds)
          then now()
          else r.window_started_at
        end,
        reports_in_window = case
          when r.window_started_at <= now() - make_interval(secs => p_window_seconds)
          then 1
          else r.reports_in_window + 1
        end
    where r.window_started_at <= now() - make_interval(secs => p_window_seconds)
       or r.reports_in_window < p_max_in_window
  returning r.reports_in_window into v_count;

  return v_count is not null;
end;
$$;

-- THE QUEUE, GROUPED IN POSTGRES rather than folded in Node.
--
-- This is the same lesson as community_message_read_counts (20260906170000)
-- and question_choice_counts (20260905120000), applied before it can bite:
-- Supabase silently caps an unbounded select at 1,000 rows. A queue built by
-- selecting every report row and grouping them in JavaScript would therefore
-- not fail at report 1,001 - it would quietly start leaving reported messages
-- out of the moderation queue, with nothing on any screen to say so. The one
-- screen whose whole job is "nothing gets missed" is the worst possible place
-- for a silent truncation.
--
-- count(*) is the number of DISTINCT reporters, guaranteed by the unique
-- constraint on (message_id, reporter_id) above.
--
-- No reporter_id is returned, ever. Who reported a message is not something a
-- moderator needs in order to read it and decide, and 300 teenagers in one
-- shared room are much better served if reporting is not something that can
-- be traced back to them across four staff accounts. The count is the signal.
create or replace function public.community_report_queue(p_limit integer default 100)
returns table (
  message_id     uuid,
  reporter_count bigint,
  open_count     bigint,
  last_report_at timestamptz,
  categories     text[],
  status         text
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    r.message_id,
    count(*) as reporter_count,
    count(*) filter (where r.status = 'open') as open_count,
    max(r.created_at) as last_report_at,
    array_agg(r.category order by r.created_at desc) as categories,
    -- One open report outranks any number of resolved ones; otherwise the
    -- most recently recorded decision is the message's state.
    case
      when count(*) filter (where r.status = 'open') > 0 then 'open'
      else (array_agg(r.status order by r.reviewed_at desc nulls last))[1]
    end as status
  from public.community_message_reports r
  group by r.message_id
  -- "Most-reported and most-recent surface first": anything still open, then
  -- by how many people reported it, then by when the last report landed.
  order by
    (count(*) filter (where r.status = 'open') > 0) desc,
    count(*) desc,
    max(r.created_at) desc
  limit greatest(1, least(coalesce(p_limit, 100), 500));
$$;

-- The number behind the staff badge in the sidebar and the mobile bar.
-- MESSAGES waiting, not report rows: three students reporting one slur is one
-- thing for a moderator to look at, and a badge that says 3 sends them looking
-- for two more. count(distinct ...) so it stays exact at any size - the badge
-- is the only thing telling staff there is anything to do.
create or replace function public.community_open_report_message_count()
returns bigint
language sql
stable
security invoker
set search_path = public
as $$
  select count(distinct r.message_id)
  from public.community_message_reports r
  where r.status = 'open';
$$;

-- RLS ON, NO POLICY, exactly like every other table in this schema
-- (20260903170000, and 20260906190000 for why community_messages itself ended
-- up here too). Deny-by-default: the only reader is the service-role client in
-- src/lib/supabase/server.ts, and every read of these rows goes through a
-- requireRole(STAFF_ROLES) check in src/lib/community.ts first. A student must
-- not be able to read other people's reports, and with no policy there is no
-- row PostgREST will hand anon or authenticated at all.
alter table public.community_message_reports    enable row level security;
alter table public.community_report_rate_limits enable row level security;

-- Belt as well as braces, and explicit rather than inherited. 20260906193000
-- revoked the default privileges that would otherwise have granted these two
-- new tables to anon and authenticated automatically; these lines say so in
-- the file that creates them, so a future reader does not have to know that
-- migration exists to know these tables are closed.
revoke all on table public.community_message_reports    from anon, authenticated;
revoke all on table public.community_report_rate_limits from anon, authenticated;
grant all on table public.community_message_reports    to service_role;
grant all on table public.community_report_rate_limits to service_role;

-- Same lockdown as every RPC in 20260905120000 and 20260906170000. All three
-- of these take no session and check nothing: through PostgREST with the
-- public anon key, community_report_queue() would be "every reported message
-- in the room, for anybody". The app only ever calls them through the
-- service-role client, behind a role check.
revoke all on function public.community_claim_report_slot(text, integer, integer) from public, anon, authenticated;
revoke all on function public.community_report_queue(integer)                     from public, anon, authenticated;
revoke all on function public.community_open_report_message_count()               from public, anon, authenticated;
grant execute on function public.community_claim_report_slot(text, integer, integer) to service_role;
grant execute on function public.community_report_queue(integer)                     to service_role;
grant execute on function public.community_open_report_message_count()               to service_role;

comment on table public.community_message_reports is
  'Student reports on Community messages. One row per (message, reporter) - the unique constraint is what makes the reporter count honest. No free-text field on purpose. Service-role reads only: RLS is on and there is deliberately no policy, and callers must pass requireRole(STAFF_ROLES) in src/lib/community.ts before reading. A student may create a report; a student may never read one.';

comment on table public.community_report_rate_limits is
  'Windowed flood guard for the report server action. Holds no report content - only how many a user has filed in the current window.';

comment on function public.community_report_queue(integer) is
  'The moderation queue: one row per reported message, open first, then most-reported, then most-recent. Never returns who reported anything.';

comment on function public.community_open_report_message_count() is
  'How many distinct messages have at least one open report. Feeds the staff badge in the app sidebar and mobile bar.';
