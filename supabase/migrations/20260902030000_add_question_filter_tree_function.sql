-- Replaces the two full table scans behind the question bank's filter screen
-- with one grouped aggregate.
--
-- WHAT WAS SLOW. getFilterTree (src/lib/practice.ts) built every number on
-- that screen by fetching EVERY question row in the section plus the
-- student's ENTIRE question_attempts history and folding them in JavaScript.
-- Math is 1,697 rows against Supabase's 1,000-row page, so the questions read
-- alone was two sequential round trips before the attempts read even started.
-- Worse, the "N match" footer is a server action, and a Next server action
-- re-renders the route that hosts it - so every single chip tap paid for
-- getFilterTree again. Roughly six round trips and ~3,400 rows per tap, for a
-- screen whose job is to show a few hundred integers.
--
-- WHAT THIS RETURNS. Exactly the grouping SkillMatrix already wants
-- (src/lib/practice-filters.ts): one row per
-- domain x skill x difficulty x answer-state x marked, with its count. That
-- is a few hundred rows for the whole section instead of thousands, in one
-- round trip, and the JS afterwards is a reshape rather than a fold.
--
-- WHY IT ALSO FIXES A CORRECTNESS BUG. The old questions read paged with
-- .range(), which is OFFSET/LIMIT, and it had no ORDER BY - and OFFSET
-- without ORDER BY has no defined row order in Postgres, so the same row can
-- arrive on two pages while another never arrives at all. Its sibling query
-- in practice-session.ts carries an .order("id") and a comment saying exactly
-- this; the fix was never backported here. An aggregate has no pages, so the
-- bug cannot exist by construction.
--
-- 'answered' is defined as a non-null selected_choice, matching
-- getFilteredQuestionIds exactly, so a status chip's count never disagrees
-- with what pressing Start actually draws.
--
-- security invoker + an explicit p_user_id predicate: this reads one
-- student's attempts and nothing else, the same scope the code it replaces
-- enforced with .eq("user_id", userId).
create or replace function public.question_filter_tree(
  p_user_id text,
  p_section text
)
returns table (
  domain text,
  skill text,
  difficulty text,
  primary_status text,
  marked boolean,
  n bigint,
  last_answered_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    q.domain,
    q.skill,
    q.difficulty,
    case
      when a.selected_choice is null then 'unanswered'
      when a.is_correct              then 'correct'
      else                                'incorrect'
    end as primary_status,
    coalesce(a.marked_for_review, false) as marked,
    count(*) as n,
    max(a.answered_at) filter (where a.selected_choice is not null) as last_answered_at
  from public.questions q
  left join public.question_attempts a
    on a.question_id = q.id
   and a.user_id = p_user_id
  where q.section = p_section
  group by 1, 2, 3, 4, 5;
$$;

comment on function public.question_filter_tree(text, text) is
  'Question bank filter screen aggregate. One row per domain/skill/difficulty/answer-state/marked with its count, for one student and one section. Replaces a full questions scan plus a full question_attempts scan that ran on every filter chip tap.';
