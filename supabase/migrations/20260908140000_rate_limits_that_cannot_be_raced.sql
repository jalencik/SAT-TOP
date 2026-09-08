-- A RATE LIMIT THAT COUNTS FIRST AND INSERTS AFTERWARDS IS NOT A RATE LIMIT.
--
-- submitBugReport (src/lib/bug-reports.ts) and the support endpoints both did
-- the same thing: SELECT count(*) of the student's recent rows, compare it to a
-- ceiling, and then INSERT. Nothing sits between the count and the insert, so N
-- requests that arrive together all read the same pre-insert count, all pass,
-- and all write. One signed-in account - or anyone who can sign up - could fire
-- a few hundred parallel requests and turn a 20-per-day ceiling into a few
-- hundred rows.
--
-- Each accepted bug report also sends one email through Resend. So the failure
-- is not only a table full of junk: it is a paid-email flood into the ONE inbox
-- the owner uses to find out that the site is broken, and he cannot read code
-- to work out why it filled up.
--
-- This is the same lesson as community_claim_report_slot (20260906210000),
-- generalised. The claim is a single INSERT ... ON CONFLICT DO UPDATE with the
-- ceiling in its WHERE clause. The ON CONFLICT path takes a row lock on that
-- student's one row for that one limit, so concurrent calls SERIALISE behind
-- each other instead of racing. When the WHERE does not match, no row is
-- returned, RETURNING ... INTO leaves the count null, and the stored window is
-- left exactly as it was - the refusal is atomic, not advisory.
--
-- TWO WINDOWS IN ONE ROW, checked together, deliberately. Both endpoints have a
-- short spacing rule AND a daily ceiling. Claiming them as two separate slots
-- would mean a request refused by the daily ceiling had already consumed the
-- spacing slot, so a student who is over their daily limit would ALSO be told
-- to wait a minute - two different refusals for one action. One row, both
-- counters, one decision.
create table if not exists public.rate_limit_slots (
  -- The Clerk user id. Every caller passes the SIGNED-IN id (CLAUDE.md
  -- non-negotiable #3); this table is never keyed on anything client-supplied.
  user_id                  text        not null,
  -- Which limit this row is: 'bug_report', 'support_post', 'support_thread'.
  -- One row per (student, limit) rather than a table per endpoint.
  kind                     text        not null,
  short_window_started_at  timestamptz not null,
  used_in_short_window     integer     not null,
  day_window_started_at    timestamptz not null,
  used_in_day_window       integer     not null,
  primary key (user_id, kind)
);

-- Returns true when the slot was claimed, false when either ceiling refuses.
-- Nothing is written on a refusal.
create or replace function public.claim_rate_limit_slot(
  p_user_id            text,
  p_kind               text,
  p_short_window_secs  integer,
  p_max_in_short       integer,
  p_day_window_secs    integer,
  p_max_in_day         integer
)
returns boolean
language plpgsql
as $$
declare
  v_used integer;
begin
  insert into public.rate_limit_slots as s (
    user_id, kind,
    short_window_started_at, used_in_short_window,
    day_window_started_at,   used_in_day_window
  )
  values (p_user_id, p_kind, now(), 1, now(), 1)
  on conflict (user_id, kind) do update
    set short_window_started_at = case
          when s.short_window_started_at <= now() - make_interval(secs => p_short_window_secs)
          then now() else s.short_window_started_at end,
        used_in_short_window = case
          when s.short_window_started_at <= now() - make_interval(secs => p_short_window_secs)
          then 1 else s.used_in_short_window + 1 end,
        day_window_started_at = case
          when s.day_window_started_at <= now() - make_interval(secs => p_day_window_secs)
          then now() else s.day_window_started_at end,
        used_in_day_window = case
          when s.day_window_started_at <= now() - make_interval(secs => p_day_window_secs)
          then 1 else s.used_in_day_window + 1 end
    -- BOTH ceilings, evaluated against the row as it stands before this update.
    -- A window that has expired is always claimable regardless of its count.
    where (s.short_window_started_at <= now() - make_interval(secs => p_short_window_secs)
           or s.used_in_short_window < p_max_in_short)
      and (s.day_window_started_at <= now() - make_interval(secs => p_day_window_secs)
           or s.used_in_day_window < p_max_in_day)
  returning s.used_in_short_window into v_used;

  return v_used is not null;
end;
$$;

-- Deny-by-default, matching every other function in this schema: the app talks
-- to Postgres as service_role from server actions only. A student's browser
-- must never be able to call this - being able to burn your own rate limit is
-- pointless, but being able to burn someone else's by passing their id is not.
revoke all on table public.rate_limit_slots from public, anon, authenticated;
revoke all on function public.claim_rate_limit_slot(text, text, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.claim_rate_limit_slot(text, text, integer, integer, integer, integer)
  to service_role;

comment on table public.rate_limit_slots is
  'One row per (student, limit). Claimed atomically by claim_rate_limit_slot - never counted and then inserted, which is what made the old limits raceable.';
