-- The Start button was still running the query this project already measured
-- and already replaced everywhere else.
--
-- 20260902060000 recorded it:
--
--   POST /app/question-bank/math -> countFilteredQuestions("math", {}) in 2355ms
--
-- and fixed it with question_filter_count, which is why the "N match" number
-- under the filter is now one fast round trip. But that migration only fixed
-- the COUNT. resolveFilteredPool in src/lib/practice-session.ts - the code
-- that runs when the student actually presses Start - was never migrated and
-- still does the original thing:
--
--   1. page every matching question id out of Postgres (RW is 1,590 rows
--      against a 1,000-row page, so two sequential round trips, ~57 KB of
--      UUID JSON into the Netlify function)
--   2. then page the student's ENTIRE question_attempts history - every
--      section, all time, unbounded growth
--   3. filter both in JavaScript
--   4. keep 25 and throw the rest away
--
-- So the count is fast and the draw is slow, and they are the same query.
-- That is the whole answer to the owner's "it is taking too much time to
-- actually start those questions but why?".
--
-- It is worse than a one-off cost. Measured on the live database today:
-- practice_sessions has 77 rows, 19 with a null pool_size, and 2 of those are
-- ACTIVE. getResumableSession degrades to BASE_COLUMNS when pool_size is null,
-- which makes the practice page re-derive the pool on EVERY render - and every
-- server action revalidates that route, so those students pay the full cost on
-- every Next and Previous tap, not just on Start.
--
-- This returns the SAMPLED ids and the pool size together, in one round trip,
-- so the id list is never materialised in the application at all.
--
-- THE PREDICATE IS COPIED VERBATIM from question_filter_count as it stands
-- after 20260903100000 (the Incorrect bucket was widened in place, so the
-- version in 20260902060000 is stale - do not copy that one). The Start button
-- promises the number question_filter_count produced, so a draw that disagreed
-- with it would hand the student a different set than the screen advertised.
-- Four places now state this rule: question_filter_tree,
-- question_filter_count, this function, and getFilteredQuestionIds in
-- src/lib/practice-session.ts. They must not drift.

create or replace function public.question_filter_draw(
  p_user_id text,
  p_section text,
  p_skills text[] default null,
  p_difficulty text[] default null,
  p_status text[] default null,
  p_exclude_answered boolean default false,
  p_size integer default 25
)
returns table (question_id text, pool_size bigint)
language sql
stable
security invoker
set search_path = public
as $fn$
  with matched as (
    select q.id
    from public.questions q
    left join public.question_attempts a
      on a.question_id = q.id
     and a.user_id = p_user_id
    where q.section = p_section
      and (p_skills is null or q.skill = any(p_skills))
      and (p_difficulty is null or q.difficulty = any(p_difficulty))
      and (
        not p_exclude_answered
        or a.selected_choice is null
      )
      and (
        p_status is null
        or (
          ('unanswered' = any(p_status) and a.selected_choice is null)
          -- Same rule as question_filter_tree and question_filter_count:
          -- incorrect = this student has EVER got it wrong, which is what the
          -- Mistakes list means; correct = right and never wrong. coalesce so
          -- a row with a null is_correct lands in exactly one bucket.
          or ('correct'   = any(p_status) and a.selected_choice is not null
                and coalesce(a.is_correct, false) and coalesce(a.wrong_count, 0) = 0)
          or ('incorrect' = any(p_status) and a.selected_choice is not null
                and (coalesce(a.is_correct, false) = false or coalesce(a.wrong_count, 0) > 0))
          or ('marked'    = any(p_status) and coalesce(a.marked_for_review, false))
        )
      )
  ),
  sized as (select count(*)::bigint as n from matched)
  -- The count comes from the same CTE the sample is drawn from, so the pool
  -- size can never disagree with the draw - they are one scan, not two.
  --
  -- order by random() rather than tablesample: tablesample works on a table,
  -- not on a filtered CTE, and would ignore the whole predicate. A sort over
  -- at most 1,697 ids inside Postgres costs far less than shipping them out.
  --
  -- A null or non-positive p_size means "give me everything that matched",
  -- which is what endless mode wants.
  select m.id, s.n
  from matched m
  cross join sized s
  order by random()
  limit case when p_size is null or p_size <= 0 then null else p_size end;
$fn$;

comment on function public.question_filter_draw(text, text, text[], text[], text[], boolean, integer) is
  'Draws a random sample of question ids matching a practice filter for one student, and returns the full pool size alongside each row, in a single round trip. Replaces the paged id fetch + JavaScript filter + client-side sample that resolveFilteredPool used to do. The predicate must stay identical to question_filter_count and question_filter_tree - the Start button promises the count, so the draw has to agree with it.';

-- Matching what 20260902070000 did for question_item_stats: this is student
-- data behind a filter, and nothing in the browser has any business calling it
-- directly. RLS is deny-by-default on both tables it reads (20260903170000),
-- but a security-invoker function is only as private as its grants.
revoke all on function public.question_filter_draw(text, text, text[], text[], text[], boolean, integer) from public;
grant execute on function public.question_filter_draw(text, text, text[], text[], text[], boolean, integer) to authenticated, service_role;
