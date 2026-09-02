-- The other half of the filter-screen slowness, measured in a real browser:
--
--   POST /app/question-bank/math -> countFilteredQuestions("math", {}) in 2355ms
--
-- 20260902030000 made the chip LABELS cheap by replacing two full table scans
-- with question_filter_tree. It did nothing for the footer "N match" number
-- and the Start button, which still go through resolveFilteredPool ->
-- getFilteredQuestionIds. That function pages every matching question id out
-- of Postgres (math is 1,697 rows against a 1,000-row page, so two sequential
-- round trips), pages the student's entire question_attempts history on top,
-- filters in JavaScript, and then the caller does `ids.length` and throws the
-- array away. Two and a third seconds to produce one integer, on every filter
-- interaction.
--
-- This mirrors getFilteredQuestionIds' semantics EXACTLY rather than
-- approximating them - the number under the Start button is a promise about
-- what pressing it will draw, so a count that disagreed with the draw would be
-- worse than a slow one:
--   * 'answered' means selected_choice IS NOT NULL, not "a row exists"
--   * status filters OR together, they do not intersect
--   * 'marked' is an independent overlay, not a fourth mutually exclusive state
--   * a question with no attempt row at all counts as unanswered
--   * p_exclude_answered is applied BEFORE the status filter, as in the TS
--
-- NULL array parameters mean "no restriction on that axis", matching the way
-- the TS skips the .in() call when a filter list is empty.
--
-- security invoker with an explicit p_user_id predicate: this reads one
-- student's attempts and nothing else, the same scope the code it replaces
-- enforced with .eq("user_id", userId).
create or replace function public.question_filter_count(
  p_user_id text,
  p_section text,
  p_skills text[] default null,
  p_difficulty text[] default null,
  p_status text[] default null,
  p_exclude_answered boolean default false
)
returns bigint
language sql
stable
security invoker
set search_path = public
as $fn$
  select count(*)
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
        or ('correct'   = any(p_status) and a.selected_choice is not null and a.is_correct)
        or ('incorrect' = any(p_status) and a.selected_choice is not null and a.is_correct = false)
        or ('marked'    = any(p_status) and coalesce(a.marked_for_review, false))
      )
    );
$fn$;

comment on function public.question_filter_count(text, text, text[], text[], text[], boolean) is
  'Counts questions matching a practice filter for one student, in a single round trip returning one integer. Mirrors getFilteredQuestionIds in src/lib/practice-session.ts exactly - the Start button promises this number, so it must agree with what the draw produces.';
