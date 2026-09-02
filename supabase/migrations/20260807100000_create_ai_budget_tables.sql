-- Wave 1: the audit trail behind the hard AI ceiling.
--
-- The owner's requirement, in his words: "make sure, that APIs won't charge us
-- and add rate limiting so that hackers won't send 100000000 requests by every
-- second to charge me 1000$ dollars." The decision is FREE TIERS ONLY and a $0
-- hard ceiling. Nothing may ever bill him.
--
-- Three limits stack, and a request must clear ALL THREE before any provider is
-- contacted (src/lib/ai-budget.ts):
--
--   user  / minute   stops one person hammering the button, or a script doing it
--   user  / day      stops one account draining the whole day's allowance
--   global/ day      stops EVERY account together from exceeding the free tier
--
-- The global one is the real protection. Per-user limits are useless against
-- someone who registers 500 accounts; the global number is shared by the whole
-- platform, and when it is spent the AI path switches off for everyone until
-- tomorrow. Students lose nothing that matters - 100% of questions already
-- carry an official written rationale, and that is what the screen falls back
-- to.
--
-- WHY THIS MIGRATION ADDS NO COUNTER TABLE
--
-- All three limits are counted off public.ai_explain_requests, which Phase 9
-- already created: one row per AI call actually made. That table is written
-- with a plain INSERT, and an INSERT is atomic, so two taps landing in the same
-- millisecond produce two distinct rows rather than one shared stale read.
-- Each request then asks a question only it can answer - "how many rows were
-- filed at or before MY row?" - and anything past the limit removes itself.
--
-- A dedicated counter column would be faster to read and WRONG to write:
-- read-then-write is a race, and at the global level that race is the whole
-- difference between staying inside a free tier and going over it. The
-- atomicity Postgres already gives an INSERT is worth more here than a saved
-- round trip on a path that runs at most a couple of hundred times a day.
--
-- Everything below is additive. The app enforces the ceiling correctly whether
-- or not this file has been applied yet: the index only makes the global count
-- faster, and a missing ai_refusals table is logged and swallowed rather than
-- turned into an error a student would see.

-- The global daily count is "every row since midnight in Tashkent", with no
-- user_id in the predicate, so the Phase 9 index (user_id, requested_at) does
-- not cover it. Without this the count degrades to a scan of the whole table.
create index if not exists ai_explain_requests_time_idx
  on public.ai_explain_requests (requested_at);

-- Every refusal, so the owner can see in the admin area that the ceiling is
-- doing its job - and see it immediately if someone is hammering the endpoint.
--
-- Deliberately a log and not a counter: "who, when, and which limit" is the
-- question being asked here, and a number cannot answer it. A day with 4,000
-- 'user_minute' rows against one user_id is an attack; a day with 30
-- 'global_day' rows is the platform outgrowing its free tier. Those need
-- completely different responses and a single number cannot tell them apart.
create table if not exists public.ai_refusals (
  id          uuid primary key default gen_random_uuid(),
  user_id     text        not null,
  feature     text        not null,   -- 'explain' | 'ask'
  question_id text,                   -- deliberately no FK: a refusal is still
                                      -- worth keeping if a question is retired
  reason      text        not null,   -- 'user_minute' | 'user_day' | 'global_day'
                                      -- | 'ledger_unavailable' | a provider failure
  refused_at  timestamptz not null default now()
);

-- The admin view is "what happened recently", newest first.
create index if not exists ai_refusals_recent_idx
  on public.ai_refusals (refused_at desc);

-- Same posture as every other table in this project: RLS on, no anon or
-- authenticated policies. Nothing here is reachable from a browser at all - it
-- is written only by the server-only Supabase client through
-- src/lib/ai-budget.ts, which holds the service-role key.
alter table public.ai_refusals enable row level security;
