-- COMING BACK TO A QUESTION MEANS ANOTHER DAY.
--
-- WHAT WAS WRONG. Performance shows "questions you came back to": how many of
-- them were right the first time, and how many are right now. A question counted
-- as soon as its answer had changed once, and every tap on another option is a
-- changed answer. So a student who worked through one passage once and found the
-- right options by trying read that they had come back and improved, and the
-- more they guessed, the better it looked.
--
-- Now a question counts only if it was answered again on a later day, by the
-- calendar in Tashkent. The first answer and the newest one are compared as
-- before, and every other number in the function is unchanged.
--
-- WHAT IT CANNOT SEE. The history keeps changed answers only. A question that
-- was answered on another day with the very same answer is not counted. That
-- leaves a little practice out; reading answered_at of the state row instead
-- would count a question picked on Monday and only checked on Tuesday.
--
-- Same name and same columns, so the code before and after it both work.
create or replace function public.past_paper_improvement(p_user_id text)
returns table (
  questions_answered       integer,
  first_correct            integer,
  latest_correct           integer,
  reworked_questions       integer,
  reworked_first_correct   integer,
  reworked_latest_correct  integer,
  provable_first_attempts  integer,
  estimated_first_attempts integer,
  events                   integer
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with mine as (
    select id, question_id, is_correct, answered_at, source, user_id
      from public.past_paper_attempt_events
     where user_id = p_user_id
  ),
  first_answer as (
    select distinct on (user_id, question_id) question_id, is_correct, source
      from mine
     order by user_id, question_id, answered_at, id
  ),
  latest_answer as (
    select distinct on (user_id, question_id) question_id, is_correct
      from mine
     order by user_id, question_id, answered_at desc, id desc
  ),
  -- Came back: answered on a later Tashkent day than the first time.
  per_question as (
    select m.question_id,
           (max(m.answered_at) at time zone 'Asia/Tashkent')::date
             > (min(m.answered_at) at time zone 'Asia/Tashkent')::date as came_back
      from mine m
     group by m.question_id
  )
  select
    (select count(*)::int from first_answer)                                          as questions_answered,
    (select (count(*) filter (where f.is_correct is true))::int from first_answer f)  as first_correct,
    (select (count(*) filter (where l.is_correct is true))::int from latest_answer l) as latest_correct,
    (select count(*)::int from per_question p where p.came_back)                   as reworked_questions,
    (select (count(*) filter (where f.is_correct is true))::int
       from first_answer f
       join per_question p on p.question_id = f.question_id and p.came_back)       as reworked_first_correct,
    (select (count(*) filter (where l.is_correct is true))::int
       from latest_answer l
       join per_question p on p.question_id = l.question_id and p.came_back)       as reworked_latest_correct,
    (select count(*)::int from first_answer f where f.source = 'answer')              as provable_first_attempts,
    (select count(*)::int from first_answer f where f.source = 'backfill')            as estimated_first_attempts,
    (select count(*)::int from mine)                                                  as events;
$$;

revoke all on function public.past_paper_improvement(text) from public, anon, authenticated;
grant execute on function public.past_paper_improvement(text) to service_role;

comment on function public.past_paper_improvement(text) is
  'One row of raw counts for one student. reworked = answered again on a later Tashkent day than the first time; a change of mind on the same day is not coming back. Never a scaled score - these are 2017-2020 printed papers.';

-- AFTER APPLYING, look at the objects rather than the filename. Both lines must
-- answer true:
--
--   select pg_get_functiondef('public.past_paper_improvement(text)'::regprocedure) like '%came_back%';
--   select not has_function_privilege('anon', 'public.past_paper_improvement(text)', 'EXECUTE');
