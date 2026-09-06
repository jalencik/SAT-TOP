-- Every day a student practised, kept.
--
-- WHAT WAS WRONG. question_attempts holds ONE row per (student, question), and
-- submitAnswer overwrites answered_at on every re-pick. So the row remembers
-- exactly two days: the first (first_answered_at, pinned by 20260906183000)
-- and the most recent (answered_at). The dashboard adds both to the streak
-- set, which is why it looks right in the common case.
--
-- It is not right in the middle. A student who answers a question on Monday,
-- comes back to it on Wednesday, and again on Friday leaves a row that says
-- Monday and Friday. Wednesday is gone - and if Wednesday's whole day of work
-- was re-answered later, Wednesday disappears from the heatmap and breaks the
-- streak, for a day they genuinely practised. A student watching a streak they
-- have earned lose a day in the middle has no way to explain it and no way to
-- get it back.
--
-- WHY AN ARRAY AND NOT AN EVENTS TABLE. One row per answering event would be
-- the textbook shape and is the wrong trade here: it is a second write on the
-- hottest path in the product (every answer, every student, on slow mobile
-- connections) and an unbounded table whose only consumer is a heatmap. A
-- date[] on the row already being written costs nothing extra, is append-only,
-- and answers the only question anyone asks of it - "which days did this
-- student practise" - directly.
--
-- WHY A TRIGGER AND NOT APPLICATION CODE. Same reasoning 20260906183000 gives
-- for first_answered_at: every write path to this table has to be covered,
-- including ones this repo does not own yet, and a union performed in the
-- database cannot be skipped by a caller that forgot.

alter table public.question_attempts
  add column if not exists answered_days date[] not null default '{}'::date[];

-- Backfill from what the row still knows. This recovers the first and last day
-- for every existing attempt; the middle days it never recorded are genuinely
-- unrecoverable and are not invented here.
update public.question_attempts
set answered_days = (
  select array_agg(distinct d order by d)
  from (
    values
      ((coalesce(first_answered_at, answered_at) at time zone 'Asia/Tashkent')::date),
      ((answered_at at time zone 'Asia/Tashkent')::date)
  ) as t(d)
  where d is not null
)
where answered_days = '{}'::date[]
  and answered_at is not null;

create or replace function public.question_attempts_record_day()
returns trigger
language plpgsql
as $$
declare
  today date := (now() at time zone 'Asia/Tashkent')::date;
begin
  -- Asia/Tashkent, not UTC, for the same reason every other day boundary in
  -- this product is: a student answering at 01:00 in Tashkent is practising
  -- today, not yesterday.
  if new.answered_days is null then
    new.answered_days := array[today];
  elsif not (today = any (new.answered_days)) then
    new.answered_days := new.answered_days || today;
  end if;
  return new;
end;
$$;

drop trigger if exists question_attempts_record_day on public.question_attempts;

create trigger question_attempts_record_day
  before insert or update on public.question_attempts
  for each row
  execute function public.question_attempts_record_day();

comment on column public.question_attempts.answered_days is
  'Every Tashkent calendar day this attempt was answered on, appended by the question_attempts_record_day trigger. Append-only: a day already here is never removed, which is the whole point - answered_at is overwritten on every re-pick and cannot be used to reconstruct the days between the first and the last.';
