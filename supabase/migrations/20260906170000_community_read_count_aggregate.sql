-- "Read by 3" was counted by fetching every read receipt, every 8 seconds.
--
-- WHAT WAS WRONG (PERF-02)
-- src/lib/community.ts counted read receipts the way getChoiceStats used to
-- count answers before 20260905120000 fixed that one: select the rows, fold
-- them in JavaScript. It happened in two places - hydrateMessages(), on every
-- render of the room, and getReadCounts(), which CommunityChat.tsx polls on a
-- setInterval every 8 seconds for as long as a tab is open.
--
-- The select looked bounded, because it is filtered to the viewer's own
-- messages within the loaded page - at most 100 of them. It is not: each of
-- those messages has one read-receipt row PER READER. At the 300-student
-- intake this platform is about to take, one student's own 100 messages carry
-- up to 30,000 receipt rows, and Supabase silently caps an unbounded select at
-- 1,000. Past that the fold does not fail, it just under-counts - the sender
-- is told "Read by 1000" forever while the number keeps climbing, and there is
-- nothing on any screen to say so.
--
-- The cost is the other half. Every 8 seconds, per open tab, that is up to
-- 1,000 rows over the wire and a fold in Node, to render a number under a
-- message. On the mobile connections this audience actually uses, that is the
-- most expensive thing on the Community screen and it is entirely repeated
-- work: the answer is one integer per message.
--
-- This is the same fix, in the same shape, as question_choice_counts: a GROUP
-- BY in Postgres against the primary key index that already exists on
-- (message_id, user_id), returning one row per message instead of one row per
-- reader. Correct at any size, and a few dozen bytes on the poll.
--
-- PRIVACY: counts only - no user_id, no read_at, nothing that says WHO read a
-- message. That is deliberately a different question, answered separately by
-- getReadReceiptDetail() for the sender of one message only. Callers still
-- have to prove the messages are theirs before asking; this function grades
-- nothing and checks nothing, exactly like every other aggregate here, which
-- is why it is service_role only below.

create or replace function public.community_message_read_counts(p_message_ids uuid[])
returns table (message_id uuid, n bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select r.message_id, count(*) as n
  from public.community_message_reads r
  where r.message_id = any(p_message_ids)
  group by r.message_id;
$$;

comment on function public.community_message_read_counts(uuid[]) is
  'How many people have read each of the given community messages. Counts only - never who. Callers must have already proved the messages belong to the viewer.';

-- Same lockdown as every RPC in 20260905120000: this takes ids and checks no
-- session, so through PostgREST with the anon key it would be "read receipt
-- counts for any message in the room". The app only ever calls it through the
-- service-role client in src/lib/supabase/server.ts.
revoke all on function public.community_message_read_counts(uuid[]) from public, anon, authenticated;
grant execute on function public.community_message_read_counts(uuid[]) to service_role;
