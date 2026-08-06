-- Phase 9: "Explain more simply".
--
-- Two tables, and the split between them is the whole design:
--
--   ai_explanations   the CACHE. Keyed by question_id ALONE, not by student.
--                     A simpler rewrite of question X's official rationale is
--                     the same text no matter who asked for it, so the first
--                     student to ask pays the Groq call and every student
--                     after that is served from here for free. This is what
--                     makes Groq's free tier (30 req/min, 14,400/day for the
--                     whole account) survive real usage.
--
--   ai_explain_requests  the CAP. One row per Groq call actually made, per
--                     student. "3 per student per day" is COUNT(*) of today's
--                     rows - deliberately not a counter column, because a
--                     counter needs read-then-write and two clicks racing
--                     each other could both read 2 and both write 3. An
--                     INSERT cannot race like that.
--
-- Cache hits do NOT insert a row and so do NOT consume any of the 3. The cap
-- exists to protect the Groq quota, and a cache hit costs Groq nothing. A
-- student who spent their 3 can still read every explanation another student
-- already generated.

create table if not exists public.ai_explanations (
  question_id     text primary key references public.questions(id),
  simplified_text text not null,
  -- Which model wrote it. If the free tier's model is retired and the
  -- replacement writes noticeably worse rewrites, this is how the old rows
  -- get found and cleared.
  model           text not null,
  created_at      timestamptz not null default now()
);

create table if not exists public.ai_explain_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  question_id  text not null references public.questions(id),
  requested_at timestamptz not null default now()
);

-- The cap query is "rows for this user since midnight", so user_id leads and
-- requested_at follows.
create index if not exists ai_explain_requests_user_time_idx
  on public.ai_explain_requests (user_id, requested_at);
