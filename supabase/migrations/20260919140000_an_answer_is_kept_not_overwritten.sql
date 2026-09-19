-- A PAST-PAPER ANSWER IS KEPT, NOT OVERWRITTEN.
--
-- public.past_paper_attempts holds ONE row per (student, question) - it has a
-- unique key saying so - and the write path upserts it. So answering the same
-- question a second time replaced selected_choice, is_correct and answered_at
-- with the new answer and the old one was simply gone. The history was being
-- destroyed as it was made: there is no first-attempt accuracy to compute, no
-- "you got this right the second time", and no trend, because the only record
-- of the earlier answer was the row the later one wrote over.
--
-- MEASURED ON THE LIVE DATABASE ON 2026-09-19, before this existed: 95 attempt
-- rows across 14 students; 41 of them written to more than once; 8 of those
-- never checked, so no Check write explains them; and 5 with answered_at moved
-- by more than a minute. Those five are answers that were provably given
-- twice, and only the second survives. THEY ARE NOT RECOVERABLE AND NOTHING
-- BELOW INVENTS THEM.
--
-- WHAT THIS DOES NOT CHANGE. past_paper_attempts keeps its exact shape and its
-- exact meaning: the answer that stands right now. The Past Papers cards, the
-- Performance screen, the runner's resume and getSectionAttempts all read it
-- and all keep working untouched. Nothing existing has to learn that a history
-- exists. This adds a second table beside it that only ever grows.

create table if not exists public.past_paper_attempt_events (
  id                bigint generated always as identity primary key,
  user_id           text not null,
  question_id       text not null references public.past_paper_questions (id),
  -- The answer AS GIVEN at that moment. Deliberately a copy and not a pointer
  -- into past_paper_attempts: the whole point is to survive that row changing.
  selected_choice   text,
  is_correct        boolean,
  -- When the student gave this answer, copied from the attempt row so the two
  -- can never tell different stories about the same answer.
  answered_at       timestamptz not null,
  -- WHERE THIS ROW CAME FROM, WHICH IS THE ONE THING A READER MUST NOT GUESS.
  --
  --   'answer'   - recorded by the trigger below at the moment the answer was
  --                given. Its ordering is a fact. The earliest 'answer' event
  --                for a question IS that student's first answer to it.
  --   'backfill' - reconstructed from the single surviving state row when this
  --                migration ran. It carries that row's real selected_choice,
  --                is_correct and answered_at and nothing else.
  --
  -- A BACKFILLED ROW does not claim to be a first attempt. For 41 of the 95
  -- rows the student answered more than once and the earlier answers are gone,
  -- so all a backfilled row says is: this is the answer that stood on
  -- 2026-09-19, and it is the earliest one we hold. Anything reading
  -- first-attempt accuracy has to treat a backfilled earliest event as an
  -- estimate and say so on the screen - see past_paper_improvement below,
  -- which counts the two kinds separately for exactly that reason.
  source            text not null default 'answer' check (source in ('answer', 'backfill')),
  recorded_at       timestamptz not null default now()
);

comment on table public.past_paper_attempt_events is
  'Append-only: one row per past-paper answer as it was given. public.past_paper_attempts remains the current state; this is how it got there. Written by a trigger on that table, never by the application. Rows with source = backfill were reconstructed from the surviving state row on 2026-09-19 and do not claim to be first attempts.';

comment on column public.past_paper_attempt_events.source is
  'answer = recorded live by the trigger, so its position in time is a fact. backfill = copied from the one surviving past_paper_attempts row, which may not be the first answer that student gave.';

-- The two orderings anything asks for: one student's answers to one question
-- oldest-first (first-attempt accuracy), and one student's answers over time
-- (the trend). id breaks the tie so two answers in the same millisecond still
-- have a definite order.
create index if not exists past_paper_attempt_events_user_question_idx
  on public.past_paper_attempt_events (user_id, question_id, answered_at, id);
create index if not exists past_paper_attempt_events_user_time_idx
  on public.past_paper_attempt_events (user_id, answered_at);

-- Same posture as past_paper_attempts itself (measured: relrowsecurity = true,
-- zero policies): RLS on with no policy at all, so PostgREST can reach nothing
-- here for anon or authenticated, and every read goes through a server action
-- on the service-role client filtered by the signed-in user's id.
alter table public.past_paper_attempt_events enable row level security;
revoke all on table public.past_paper_attempt_events from public, anon, authenticated;

-- THE DATABASE WRITES THE EVENT, NOT THE APPLICATION.
--
-- The alternative was a second .insert() beside the upsert in
-- src/lib/past-papers-answer.ts. A write path that has to remember to write
-- twice is a write path that one day writes once - a thrown request, a new
-- caller, a refactor - and then the state table and the history disagree with
-- nothing to say which is right. A trigger runs inside the same transaction as
-- the upsert: either both rows land or neither does, for every caller that
-- exists now or later, including a hand-run repair script.
--
-- WHAT COUNTS AS AN ANSWER: A DIFFERENT ONE.
--
-- One answer reaches this table as up to three writes today.
-- PastPaperRunner.tsx saves the pick the instant it is made (CLAUDE.md
-- non-negotiable #5), then re-sends the identical choice when the student
-- presses Check so that resume knows they asked to be told, and "Show answer"
-- sends it a third time. All three are the same answer. A history that
-- recorded every write would tell a student they answered a question three
-- times and improved none of them, which is worse than no history.
--
-- So an event is a CHANGED answer: a different choice, or a different verdict.
-- Re-submitting the identical answer records nothing, because nothing about
-- the student's answer changed - the state row's answered_at still moves, so
-- nothing is lost that past_paper_attempts was already keeping.
create or replace function public.past_paper_attempts_record_event()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  insert into public.past_paper_attempt_events
    (user_id, question_id, selected_choice, is_correct, answered_at, source)
  values
    (new.user_id, new.question_id, new.selected_choice, new.is_correct,
     coalesce(new.answered_at, new.updated_at, now()), 'answer');
  return null;
end;
$$;

drop trigger if exists past_paper_attempts_record_first_answer on public.past_paper_attempts;
create trigger past_paper_attempts_record_first_answer
  after insert on public.past_paper_attempts
  for each row
  execute function public.past_paper_attempts_record_event();

drop trigger if exists past_paper_attempts_record_changed_answer on public.past_paper_attempts;
create trigger past_paper_attempts_record_changed_answer
  after update on public.past_paper_attempts
  for each row
  when (
    new.selected_choice is distinct from old.selected_choice
    or new.is_correct is distinct from old.is_correct
  )
  execute function public.past_paper_attempts_record_event();

-- ONE EVENT PER ANSWER THAT ALREADY EXISTS, AND NOT ONE MORE.
--
-- Every row in past_paper_attempts is an answer a student really gave, so each
-- one becomes exactly one event carrying that row's own answered_at,
-- selected_choice and is_correct. Marked 'backfill', because for 41 of the 95
-- rows it is NOT the first answer - it is the last one, and the earlier ones
-- were overwritten before this table existed. There is no honest way to
-- reconstruct those and none is attempted: no invented timestamps, no guessed
-- choices, no row that exists because it would make a graph look better.
--
-- `where not exists` makes this safe to run twice and stops it fighting the
-- trigger above if a student answers something while it runs.
insert into public.past_paper_attempt_events
  (user_id, question_id, selected_choice, is_correct, answered_at, source)
select a.user_id,
       a.question_id,
       a.selected_choice,
       a.is_correct,
       coalesce(a.answered_at, a.created_at),
       'backfill'
  from public.past_paper_attempts a
 where not exists (
   select 1
     from public.past_paper_attempt_events e
    where e.user_id = a.user_id
      and e.question_id = a.question_id
 );

-- HOW ONE STUDENT IS DOING NOW AGAINST HOW THEY DID THE FIRST TIME.
--
-- The owner wants a student to see themselves improving. The honest version of
-- that is not a scaled score and not a percentage pulled from the air: it is
-- how many of the questions they have gone back and answered AGAIN they now
-- get right, against how many of those same questions they got right the first
-- time. Raw counts, out of a population the student can see the size of.
--
-- Questions answered exactly once carry no trend at all and are counted
-- separately (reworked_questions is the population the comparison rests on),
-- so a student who has never re-worked anything is shown nothing rather than a
-- flat line implying they are not improving.
--
-- provable_first_attempts vs estimated_first_attempts is the backfill honesty
-- line, in numbers: a question whose earliest event was recorded live has a
-- first attempt we can prove; a question whose earliest event was backfilled
-- has one we can only estimate. The screen names the second count.
--
-- CLAUDE.md non-negotiable #3: p_user_id is the only thing this reads by, it
-- is never client-supplied (getMyPastPaperImprovement passes the id Clerk gave
-- the server), and what comes back is nine scalars with no identity in them.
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
  per_question as (
    select m.question_id, count(*)::int as attempts
      from mine m
     group by m.question_id
  )
  select
    (select count(*)::int from first_answer)                                          as questions_answered,
    (select (count(*) filter (where f.is_correct is true))::int from first_answer f)  as first_correct,
    (select (count(*) filter (where l.is_correct is true))::int from latest_answer l) as latest_correct,
    (select count(*)::int from per_question p where p.attempts > 1)                   as reworked_questions,
    (select (count(*) filter (where f.is_correct is true))::int
       from first_answer f
       join per_question p on p.question_id = f.question_id and p.attempts > 1)       as reworked_first_correct,
    (select (count(*) filter (where l.is_correct is true))::int
       from latest_answer l
       join per_question p on p.question_id = l.question_id and p.attempts > 1)       as reworked_latest_correct,
    (select count(*)::int from first_answer f where f.source = 'answer')              as provable_first_attempts,
    (select count(*)::int from first_answer f where f.source = 'backfill')            as estimated_first_attempts,
    (select count(*)::int from mine)                                                  as events;
$$;

revoke all on function public.past_paper_improvement(text) from public, anon, authenticated;
grant execute on function public.past_paper_improvement(text) to service_role;

comment on function public.past_paper_improvement(text) is
  'One row of raw counts for one student: how many past-paper questions they have answered, how many they got right on the earliest answer we hold and on the latest, and how much of that rests on a backfilled earliest answer that may not have been their first. Never a scaled score - these are 2017-2020 printed papers.';

-- AFTER APPLYING, check the objects rather than the filename (the applied
-- version ids are timestamps Supabase generates at apply time and never match
-- these numbers):
--
--   select to_regclass('public.past_paper_attempt_events') is not null;
--   select count(*) from public.past_paper_attempt_events;   -- 95 on 2026-09-19
--   select count(*) from public.past_paper_attempts;         -- the same number
--   select has_table_privilege('anon', 'public.past_paper_attempt_events', 'SELECT');
--   select has_function_privilege('anon', 'public.past_paper_improvement(text)', 'EXECUTE');
