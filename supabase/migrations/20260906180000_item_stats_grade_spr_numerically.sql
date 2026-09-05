-- The database was grading student answers by a rule the app stopped using.
--
-- WHAT WAS WRONG (QB-01)
-- public.question_item_stats() feeds the mock score estimate: for each item it
-- reports how many students met it and how many got it right, and the estimate
-- uses that to work out how hard the item really is. Its mock branch graded
-- student-produced responses (SPR) in SQL, by comparing the typed text to the
-- stored answer text after lower() and btrim(). That is precisely the rule
-- src/lib/answer-check.ts was rewritten to replace on 2026-09-05, because it
-- is not how the SAT grades: the exam accepts an unreduced fraction, a missing
-- or extra leading zero, a decimal truncated or rounded at the fourth digit,
-- and it does not care that eleven rows in this bank spell their answer in
-- English ("seven over six", "five sevenths").
--
-- Measured against the live bank on 2026-09-06: of the 407 SPR questions, 84
-- have at least one entry that answer-check.ts accepts and the SQL text rule
-- rejected - ".25" against a row stored "0.25 or 1/4", "2/8" for a quarter,
-- "7.50" for 7.5, any decimal at all against "7 over 6". Each of those is a
-- student who answered correctly, was told so on screen, and was then counted
-- as a wrong answer inside the item difficulty that sets everyone's score.
-- Live mock volume today is 17 SPR answers, so no student's score has actually
-- been moved yet; at 300 students it would be moving every mock score, and it
-- would be invisible, because the calibration has no screen of its own.
--
-- WHY THE RULE IS TAUGHT TO SQL RATHER THAN READ FROM A COLUMN
-- The honest alternative was to stop grading here and read a stored verdict.
-- question_attempts has one - is_correct, written by the app - and it is
-- trustworthy: all 119 rows carrying a verdict on 2026-09-06 were recomputed
-- with answer-check.ts and every one agreed. That branch already uses it and
-- is untouched below. mock_answers has NO such column (session_id, question_id,
-- choice, answered_at, marked_for_review - see 20260805130000 and
-- 20260806100000); mock grading happens in memory in scoreModule() and is
-- never written down. Adding the column would need the write side in
-- src/lib/mock-session.ts to change with it, and until that landed every mock
-- response would silently drop out of the calibration. So the rule is taught
-- to the database instead, in one shared function rather than inline in the
-- statistics query, so there is one place to look when it breaks.
--
-- THE DUPLICATION, AND WHAT KEEPS IT HONEST
-- This is a second copy of the grading rule, which is the exact shape that
-- rotted the first time: 20260902070000 said "if that function ever changes,
-- this must change with it", answer-check.ts changed, and this did not.
-- tests/scoring.test.ts now enforces the tie mechanically - it fails if this
-- file goes back to text matching, if it stops counting one response per
-- student, or if answer-check.ts learns a number word that the tables below
-- have never heard of. A comment could not do that; a test can.
--
-- ONE KNOWN DIFFERENCE, DELIBERATELY LEFT: JavaScript's Math.round breaks a
-- tie toward +infinity and Postgres's round() breaks it away from zero, so a
-- NEGATIVE answer whose fourth decimal digit is exactly a half would round
-- differently. SPR answers on this exam are almost never negative and never
-- landed on that tie in the current bank; recording it beats pretending the
-- two are byte-identical.
--
-- WHAT ELSE CHANGED (QB-02)
-- The old query counted ROWS. A mock can be retaken, so one determined student
-- could file five responses to the same item and clear the five-response floor
-- alone - an "aggregate" over an audience of one, which is both statistically
-- meaningless and the privacy problem that floor exists to prevent. It now
-- reduces every student to their FIRST response on an item (earliest
-- answered_at) and counts students, so the floor means five different people.

-- ------------------------------------------------------------- word tables
--
-- The bank spells some answers in English. These two functions mirror
-- NUMBER_WORDS and ORDINAL_WORDS in src/lib/answer-check.ts exactly; the test
-- named above fails if they fall behind.

create or replace function public.spr_number_word(p_token text)
returns numeric
language sql
immutable
parallel safe
as $fn$
  select case
    when p_token ~ '^\d+$' then p_token::numeric
    else (
      select n from (values
        ('zero', 0::numeric), ('one', 1), ('two', 2), ('three', 3), ('four', 4),
        ('five', 5), ('six', 6), ('seven', 7), ('eight', 8), ('nine', 9),
        ('ten', 10), ('eleven', 11), ('twelve', 12), ('thirteen', 13),
        ('fourteen', 14), ('fifteen', 15), ('sixteen', 16), ('seventeen', 17),
        ('eighteen', 18), ('nineteen', 19), ('twenty', 20), ('thirty', 30),
        ('forty', 40), ('fifty', 50), ('sixty', 60), ('seventy', 70),
        ('eighty', 80), ('ninety', 90), ('hundred', 100)
      ) as t(w, n) where t.w = p_token
    )
  end;
$fn$;

-- "sevenths" -> 7. The trailing "s" is dropped before the lookup, except on
-- "halves", which is listed in its own right - the same two-step answer-check's
-- ordinal() does.
create or replace function public.spr_ordinal_word(p_token text)
returns numeric
language sql
immutable
parallel safe
as $fn$
  with ord(w, n) as (values
    ('half', 2::numeric), ('halves', 2), ('third', 3), ('quarter', 4),
    ('fourth', 4), ('fifth', 5), ('sixth', 6), ('seventh', 7), ('eighth', 8),
    ('ninth', 9), ('tenth', 10), ('eleventh', 11), ('twelfth', 12),
    ('thirteenth', 13), ('fourteenth', 14), ('fifteenth', 15),
    ('sixteenth', 16), ('seventeenth', 17), ('eighteenth', 18),
    ('nineteenth', 19), ('twentieth', 20), ('hundredth', 100)
  )
  select coalesce(
    (select n from ord where w = case
       when p_token <> 'halves' and p_token ~ 's$' then left(p_token, -1)
       else p_token
     end),
    (select n from ord where w = p_token)
  );
$fn$;

-- ---------------------------------------------------------------- the rule
--
-- isAnswerCorrect(questionType = "spr", given, correctAnswer), in SQL.
--
--   student side   $ , % and whitespace are formatting, not meaning, so "$12",
--                  "3,540" and "1 / 2" read as 12, 3540 and 1/2. A fraction is
--                  divided out; a decimal keeps the number of digits the
--                  student typed, because that is what decides whether the
--                  truncate-or-round rule applies and at how many places.
--   bank side      the stored answer is split on " or " (and on ", ", which is
--                  how "7, 8, or 13" is written), each alternative read as
--                  digits, a fraction, "N over M", or "<number> <ordinal>".
--                  An alternative this cannot read falls back to exact text,
--                  which is what the old rule did for everything - so an
--                  unforeseen format can never mark a correct student wrong
--                  for a NEW reason.
--   the match      equal, or - when the student typed four or more decimal
--                  digits - equal to the accepted value truncated or rounded
--                  at that many places. Below four digits only an exact value
--                  counts, exactly as on the printed exam.
--
-- immutable and parallel safe: it reads no table and no setting.

create or replace function public.spr_answer_is_correct(p_given text, p_correct text)
returns boolean
language sql
immutable
parallel safe
set search_path = public
as $fn$
  with student as (
    select
      r.raw,
      case
        when r.raw ~ '^-?(\d+\.?\d*|\.\d+)/-?(\d+\.?\d*|\.\d+)$'
          then split_part(r.raw, '/', 1)::numeric
               / nullif(split_part(r.raw, '/', 2)::numeric, 0)
        when r.raw ~ '^-?(\d+\.?\d*|\.\d+)$'
          then r.raw::numeric
      end as value,
      case
        when r.raw ~ '^-?\d*\.\d+$' then length(split_part(r.raw, '.', 2))
        else 0
      end as decimals
    from (select regexp_replace(coalesce(p_given, ''), '[\s$,%]', '', 'g') as raw) r
  ),
  alternatives as (
    select btrim(part) as text
    from regexp_split_to_table(
      regexp_replace(
        regexp_replace(lower(coalesce(p_correct, '')), ',\s+or\s+', ' or ', 'g'),
        ',\s+', ' or ', 'g'
      ),
      '\s+or\s+'
    ) as part
    where btrim(part) <> ''
  ),
  parsed as (
    select
      a.text,
      coalesce(
        case
          when t.compact ~ '^-?(\d+\.?\d*|\.\d+)/-?(\d+\.?\d*|\.\d+)$'
            then split_part(t.compact, '/', 1)::numeric
                 / nullif(split_part(t.compact, '/', 2)::numeric, 0)
          when t.compact ~ '^-?(\d+\.?\d*|\.\d+)$'
            then t.compact::numeric
        end,
        public.spr_number_word(t.over_parts[1])
          / nullif(public.spr_number_word(t.over_parts[2]), 0),
        public.spr_number_word(t.word_parts[1])
          / nullif(public.spr_ordinal_word(t.word_parts[2]), 0)
      ) as value
    from alternatives a
    cross join lateral (
      select
        regexp_replace(regexp_replace(a.text, '^the\s+fraction\s+', ''), '[\s$,%]', '', 'g') as compact,
        regexp_match(regexp_replace(a.text, '^the\s+fraction\s+', ''), '^(\S+)\s+over\s+(\S+)$') as over_parts,
        regexp_match(regexp_replace(a.text, '^the\s+fraction\s+', ''), '^([a-z]+)\s+([a-z]+)$') as word_parts
    ) t
  )
  select coalesce(bool_or(
    case
      -- Unreadable alternative: exact text, the old comparison, unchanged.
      when p.value is null then btrim(lower(coalesce(p_given, ''))) = p.text
      -- The student typed something that is not a number at all.
      when s.value is null then false
      else abs(s.value - p.value) < 1e-9
        or (s.decimals >= 4 and (
              abs(s.value - trunc(p.value, s.decimals)) < 1e-9
              or abs(s.value - round(p.value, s.decimals)) < 1e-9
           ))
    end
  ), false)
  from parsed p cross join student s;
$fn$;

comment on function public.spr_answer_is_correct(text, text) is
  'Grades one student-produced response the way src/lib/answer-check.ts does. Kept in step by tests/scoring.test.ts.';

-- ------------------------------------------------------------- item stats
--
-- Everything the original 20260902070000 said about this function still holds
-- and is not repeated here: why item statistics exist at all, why practice
-- counts first attempts only (wrong_count = 0 AND is_correct), why the floor
-- is both a statistical and a privacy rule, and why it is security invoker.
-- Two things changed: the mock branch grades through spr_answer_is_correct()
-- instead of comparing text, and the floor now counts STUDENTS.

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
    -- Practice: one row per (student, question) by construction, graded by the
    -- application when the answer was given. Right the first time, or not.
    select
      qa.user_id,
      qa.question_id,
      (qa.wrong_count = 0 and qa.is_correct) as was_correct,
      qa.answered_at
    from question_attempts qa
    where qa.question_id = any(p_question_ids)
      and qa.is_correct is not null

    union all

    -- Mock: one attempt per question within a session, but a student may sit
    -- more than one session, so the student comes along for the fold below.
    select
      ms.user_id,
      ma.question_id,
      case
        when q.question_type = 'mcq'
          then upper(btrim(ma.choice)) = upper(btrim(q.correct_answer))
        else public.spr_answer_is_correct(ma.choice, q.correct_answer)
      end as was_correct,
      ma.answered_at
    from mock_answers ma
    join mock_sessions ms on ms.id = ma.session_id
    join questions q on q.id = ma.question_id
    where ma.question_id = any(p_question_ids)
      and ma.choice is not null
      and btrim(ma.choice) <> ''
  ),
  -- One response per student per item: the earliest. A retake is the same
  -- person meeting an item they have already seen, which measures memory
  -- rather than difficulty, and must not count twice.
  first_per_student as (
    select distinct on (r.question_id, r.user_id)
      r.question_id,
      r.user_id,
      r.was_correct
    from responses r
    where r.user_id is not null
    order by r.question_id, r.user_id, r.answered_at asc nulls last
  )
  select
    f.question_id,
    count(*)::integer                                as attempts,
    count(*) filter (where f.was_correct)::integer   as correct
  from first_per_student f
  group by f.question_id
  -- MIN_ATTEMPTS, now five distinct STUDENTS. Keep in step with the comment
  -- above if this ever moves.
  having count(*) >= 5;
$$;

comment on function public.question_item_stats(text[]) is
  'Aggregate first-response item statistics used by the mock score estimate. Counts one response per student, grades SPR answers with spr_answer_is_correct, returns no user data, and omits any question fewer than 5 distinct students have answered.';

-- ------------------------------------------------------------------ grants
--
-- Same lockdown as 20260905120000: none of these take a session or check one,
-- and every call comes from the service-role client in
-- src/lib/supabase/server.ts. Re-issued for question_item_stats even though
-- CREATE OR REPLACE preserves privileges, because that file had to fix grants
-- that a previous revoke did not stick to.

revoke all on function public.spr_number_word(text) from public, anon, authenticated;
grant execute on function public.spr_number_word(text) to service_role;

revoke all on function public.spr_ordinal_word(text) from public, anon, authenticated;
grant execute on function public.spr_ordinal_word(text) to service_role;

revoke all on function public.spr_answer_is_correct(text, text) from public, anon, authenticated;
grant execute on function public.spr_answer_is_correct(text, text) to service_role;

revoke all on function public.question_item_stats(text[]) from public, anon, authenticated;
grant execute on function public.question_item_stats(text[]) to service_role;

-- ON MIGRATION HISTORY: as 20260905120000 says, never diff these filenames
-- against supabase_migrations.schema_migrations. The check that this file ran
-- is that `select public.spr_answer_is_correct('.25', '0.25 or 1/4')` returns
-- true.
