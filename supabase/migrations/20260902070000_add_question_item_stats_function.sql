-- Item statistics for score estimation.
--
-- WHY THIS EXISTS
-- The mock exam's score estimate used to locate a student's percent correct on
-- a conversion table published for College Board's PAPER practice test. That
-- carries a systematic bias nobody can tune away: the digital SAT routes a
-- student to an easier or harder Module 2, so their percent correct is pulled
-- toward the middle whatever their ability, while a fixed paper form's percent
-- correct is not. The cure is to score the ABILITY implied by the specific
-- items a student actually saw, which needs to know how hard each item really
-- is. That is what this function returns.
--
-- It is the self-improving half of the estimate. With no data it returns
-- nothing and the estimate falls back to the difficulty label College Board
-- ships with each question. As students answer, every question's real
-- difficulty is measured, and the estimate converges on this bank's own
-- behaviour rather than a borrowed table's.
--
-- WHAT COUNTS AS AN ATTEMPT
-- Practice: FIRST attempts only. question_attempts.wrong_count records how
-- many times a student missed a question before getting it, and practice lets
-- them keep trying - so final is_correct is true for nearly everyone and would
-- report every question as easy. wrong_count = 0 AND is_correct is "right the
-- first time", which is the measurement we want.
--
-- Mock: every answered question, since a mock gives exactly one attempt. The
-- correctness test below is a faithful SQL translation of isAnswerCorrect in
-- src/lib/answer-check.ts - case-insensitive trimmed equality for multiple
-- choice, and membership in the " or "-separated accepted list for grid-ins.
-- If that function ever changes, this must change with it.
--
-- PRIVACY
-- Returns aggregates only - no user id, no session id, nothing per-student -
-- and only for questions with at least MIN_ATTEMPTS responses behind them.
-- That floor is doing two jobs. Statistically, a proportion from one or two
-- responses is noise and would move the estimate around for no reason.
-- Practically, while this platform is small, "1 attempt, 0 correct" on a rare
-- question could be one identifiable student's answer, and an aggregate over a
-- single person is not an aggregate. Below the floor the question simply does
-- not appear, and the caller falls back to the published difficulty label.
--
-- security invoker on purpose: this reads only counts that carry no user data,
-- so it does not need - and must not have - the authority to read anyone's
-- rows directly.

create or replace function public.question_item_stats(p_question_ids text[])
returns table (
  question_id text,
  attempts    integer,
  correct     integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with responses as (
    -- Practice: right the first time, or not.
    select
      qa.question_id,
      (qa.wrong_count = 0 and qa.is_correct) as was_correct
    from question_attempts qa
    where qa.question_id = any(p_question_ids)
      and qa.is_correct is not null

    union all

    -- Mock: one attempt per question, graded the same way the app grades it.
    select
      ma.question_id,
      case
        when q.question_type = 'mcq'
          then upper(btrim(ma.choice)) = upper(btrim(q.correct_answer))
        else lower(btrim(ma.choice)) in (
          select btrim(part)
          from unnest(string_to_array(lower(q.correct_answer), ' or ')) as part
        )
      end as was_correct
    from mock_answers ma
    join questions q on q.id = ma.question_id
    where ma.question_id = any(p_question_ids)
      and ma.choice is not null
      and btrim(ma.choice) <> ''
  )
  select
    r.question_id,
    count(*)::integer                                        as attempts,
    count(*) filter (where r.was_correct)::integer           as correct
  from responses r
  group by r.question_id
  -- MIN_ATTEMPTS. Keep in step with the comment above if this ever moves.
  having count(*) >= 5;
$$;

comment on function public.question_item_stats(text[]) is
  'Aggregate first-attempt item statistics used by the mock score estimate. Returns no user data, and omits any question with fewer than 5 responses.';

revoke all on function public.question_item_stats(text[]) from public;
grant execute on function public.question_item_stats(text[]) to authenticated, service_role;
