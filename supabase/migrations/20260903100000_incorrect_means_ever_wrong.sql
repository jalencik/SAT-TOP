-- The question-bank status buckets now mean what the Mistakes list means.
--
-- is_correct only holds the LATEST answer, so a question missed and then
-- re-picked correctly used to leave the Incorrect bucket while staying in the
-- Mistakes list - the two screens disagreed about the same question.
-- wrong_count survives the re-pick, so it is what makes them agree:
--   incorrect = ever wrong  (is_correct not true OR wrong_count > 0)
--   correct   = right, and never wrong
--
-- The buckets must stay MUTUALLY EXCLUSIVE. SkillMatrix holds one count per
-- bucket and countMatching adds them up, so a question in both would be
-- counted twice in every chip label, domain row and skill row.
--
-- These two functions and getFilteredQuestionIds in
-- src/lib/practice-session.ts are three implementations of one rule and must
-- move together. The Start button promises the number this returns.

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
      -- "incorrect" means EVER wrong, not "the answer standing now is wrong" -
      -- is_correct only holds the latest answer, so a question missed and then
      -- re-picked correctly used to leave this bucket while staying in the
      -- Mistakes list. wrong_count survives the re-pick and is what makes the
      -- two screens agree. "correct" is therefore "right, and never wrong":
      -- the buckets must stay mutually exclusive because SkillMatrix stores one
      -- count per bucket and countMatching adds them up.
      when coalesce(a.is_correct, false) = false
        or coalesce(a.wrong_count, 0) > 0
                                     then 'incorrect'
      else                                'correct'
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
  'Question bank filter screen aggregate. One row per domain/skill/difficulty/answer-state/marked with its count, for one student and one section. The three answer-state buckets are a partition: incorrect = ever wrong (is_correct not true OR wrong_count > 0), correct = right and never wrong. Must stay identical to question_filter_count and to getFilteredQuestionIds in src/lib/practice-session.ts.';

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
        -- Same rule as question_filter_tree and getFilteredQuestionIds:
        -- incorrect = this student has EVER got it wrong, which is what the
        -- Mistakes list means; correct = right and never wrong. coalesce so a
        -- row with a null is_correct lands in exactly one bucket, not neither.
        or ('correct'   = any(p_status) and a.selected_choice is not null
              and coalesce(a.is_correct, false) and coalesce(a.wrong_count, 0) = 0)
        or ('incorrect' = any(p_status) and a.selected_choice is not null
              and (coalesce(a.is_correct, false) = false or coalesce(a.wrong_count, 0) > 0))
        or ('marked'    = any(p_status) and coalesce(a.marked_for_review, false))
      )
    );
$fn$;

comment on function public.question_filter_count(text, text, text[], text[], text[], boolean) is
  'Counts questions matching a practice filter for one student, in a single round trip returning one integer. Mirrors getFilteredQuestionIds in src/lib/practice-session.ts exactly - the Start button promises this number, so it must agree with what the draw produces. Incorrect means ever wrong (matching the Mistakes list), correct means right and never wrong.';