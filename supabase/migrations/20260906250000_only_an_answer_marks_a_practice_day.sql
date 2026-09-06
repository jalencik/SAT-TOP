-- A day a student did not practise must not be added to their streak.
--
-- 20260906200000 added answered_days to fix the mirror-image bug: a day a
-- student really did practise could be dropped from the middle of a streak,
-- because answered_at is overwritten on every re-pick. That fix is right and
-- stays. What it got wrong is WHEN the day gets appended.
--
-- The trigger fires `before insert or update ... for each row` and appends
-- today unconditionally. But answering is not the only thing that writes to
-- question_attempts. src/lib/practice-session.ts has two more paths:
--
--   setSaved()            - the bookmark on a question
--   setMarkedForReview()  - the Mark for review flag
--
-- Neither touches answered_at. Both upsert the same row. So a student who
-- answered a question on Monday and then, on Thursday, merely BOOKMARKED that
-- old question from the Saved or Mistakes list - without answering a single
-- thing - had Thursday appended to answered_days. The dashboard's streak and
-- its seven-day heatmap then credit a day of practice that never happened.
--
-- That is worse than a cosmetic error. The streak is the one number in this
-- product whose entire value is that it is true: a streak a student did not
-- earn teaches them the number means nothing.
--
-- THE RULE, stated once: only an ANSWER marks a practice day. submitAnswer
-- stamps answered_at explicitly on every write (new Date().toISOString()), so
-- "answered_at changed" is exactly the signal, and it is a signal the two
-- bookmark paths cannot produce because they never send the column at all.

create or replace function public.question_attempts_record_day()
returns trigger
language plpgsql
as $$
declare
  today date := (now() at time zone 'Asia/Tashkent')::date;
  is_an_answer boolean;
begin
  if tg_op = 'INSERT' then
    -- A row can be created by a bookmark before the question is ever
    -- answered, and that row has answered_at null.
    is_an_answer := new.answered_at is not null;
  else
    -- An upsert that omits answered_at leaves the stored value alone, so it
    -- comes through here unchanged. `is distinct from` rather than <> so a
    -- first answer on a bookmark-created row (null -> a timestamp) counts.
    is_an_answer := new.answered_at is not null
                    and new.answered_at is distinct from old.answered_at;
  end if;

  if not is_an_answer then
    return new;
  end if;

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

-- Clean up the days that were recorded for rows that have never been answered
-- at all. These can only have come from the unconditional trigger, because
-- 20260906200000's own backfill was scoped `where answered_at is not null`.
-- A row with no answered_at has no practice day, by definition.
--
-- Deliberately NOT attempting to strip false days from rows that HAVE been
-- answered: a bookmark day and a practice day are indistinguishable in what
-- was stored, and guessing which to remove could take away a day a student
-- really earned. Wrongly keeping a day is recoverable; wrongly deleting one is
-- the exact bug 20260906200000 exists to prevent.
update public.question_attempts
   set answered_days = '{}'::date[]
 where answered_at is null
   and answered_days <> '{}'::date[];

comment on column public.question_attempts.answered_days is
  'Every Tashkent calendar day this attempt was ANSWERED on, appended by the question_attempts_record_day trigger. Append-only, and appended only when answered_at actually changes - bookmarking or marking an old question for review is not practice and must not extend a streak.';
