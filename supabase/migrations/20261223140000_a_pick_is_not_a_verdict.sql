-- A PICK IS NOT A VERDICT.
--
-- In the question bank and the books every tap on an option was saved with a
-- verdict at once, and a wrong tap added one to wrong_count - before the
-- student pressed Check. A tap on A and then on C (the right one) left the
-- question in Mistakes for good; a double tap on a wrong option was two
-- misses; a typed answer that left the box half typed was a miss too. Past
-- Papers decided the other way long ago (20260907120000): a pick is not a check.
--
-- WHY A COLUMN OF ITS OWN, and not selected_choice with is_correct null.
-- Every reader in the app - the three filter functions, dashboard_stats,
-- books_done, the item statistics, Mistakes, Performance - reads
-- selected_choice as "answered" and is_correct as its verdict, and a row with
-- a choice and no verdict lands in "incorrect" in most of them. Teaching all
-- of them a third state would rewrite five functions the live site also runs.
-- So the pick waits beside the verdict instead: picked_choice holds a choice
-- given and not yet judged, and every existing reader goes on seeing only
-- verdicts. The site that is live today never writes or reads the column, so
-- this file is safe to run before or after it is replaced.
--
-- RUN THIS FILE BEFORE THE CODE THAT USES IT GOES TO development: that code
-- reads picked_choice and calls the four functions below.

alter table public.question_attempts add column if not exists picked_choice text;
alter table public.book_attempts     add column if not exists picked_choice text;

comment on column public.question_attempts.picked_choice is
  'A choice the student gave and has not had judged yet (a tap before Check, or a typed answer that left the box). Null once a verdict is written. Read by nothing but the question screen, which shows it as picked and unchecked.';
comment on column public.book_attempts.picked_choice is
  'As question_attempts.picked_choice, for a book''s own question.';

-- A tap, saved at once and judged by nobody. answered_at is left alone, so a
-- pick is not an answer anywhere: not on Home, not in a streak, not in
-- Performance.
create or replace function public.record_question_pick(
  p_user_id     text,
  p_question_id text,
  p_choice      text
)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  insert into public.question_attempts as a (user_id, question_id, picked_choice, updated_at)
  values (p_user_id, p_question_id, p_choice, now())
  on conflict (user_id, question_id) do update
    set picked_choice = excluded.picked_choice,
        updated_at    = excluded.updated_at;
$$;

create or replace function public.record_book_pick(
  p_user_id     text,
  p_question_id text,
  p_choice      text
)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  insert into public.book_attempts as a (user_id, question_id, picked_choice, updated_at)
  values (p_user_id, p_question_id, p_choice, now())
  on conflict (user_id, question_id) do update
    set picked_choice = excluded.picked_choice,
        updated_at    = excluded.updated_at;
$$;

-- The verdict: Check, or leaving the question with a pick made in this visit
-- standing. record_question_answer's row and counting, with two changes:
--
--   * A wrong verdict adds a miss only if p_count is true. The screen sends
--     false for a wrong answer it has already judged in this visit, so the
--     same wrong answer checked twice is one miss.
--   * The same choice arriving again, already judged and with no pick since,
--     adds nothing. That is a save repeated after its reply was lost.
--
-- The pick is cleared, because it has now been judged.
create or replace function public.record_question_verdict(
  p_user_id     text,
  p_question_id text,
  p_choice      text,
  p_is_correct  boolean,
  p_count       boolean
)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  insert into public.question_attempts as a (
    user_id, question_id, selected_choice, is_correct, wrong_count, picked_choice,
    answered_at, updated_at
  )
  values (
    p_user_id, p_question_id, p_choice, p_is_correct,
    case when p_is_correct or not p_count then 0 else 1 end,
    null, now(), now()
  )
  on conflict (user_id, question_id) do update
    set selected_choice = excluded.selected_choice,
        is_correct      = excluded.is_correct,
        -- FROM THE STORED VALUE, inside the lock (see 20260910190000).
        wrong_count     = a.wrong_count + case
                            when p_is_correct or not p_count then 0
                            when a.selected_choice is not distinct from p_choice
                             and a.is_correct is not null
                             and a.picked_choice is null then 0
                            else 1
                          end,
        picked_choice   = null,
        answered_at     = excluded.answered_at,
        updated_at      = excluded.updated_at;
$$;

create or replace function public.record_book_verdict(
  p_user_id     text,
  p_question_id text,
  p_choice      text,
  p_is_correct  boolean,
  p_count       boolean
)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  insert into public.book_attempts as a (
    user_id, question_id, selected_choice, is_correct, wrong_count, picked_choice,
    answered_at, updated_at
  )
  values (
    p_user_id, p_question_id, p_choice, p_is_correct,
    case when p_is_correct or not p_count then 0 else 1 end,
    null, now(), now()
  )
  on conflict (user_id, question_id) do update
    set selected_choice = excluded.selected_choice,
        is_correct      = excluded.is_correct,
        wrong_count     = a.wrong_count + case
                            when p_is_correct or not p_count then 0
                            when a.selected_choice is not distinct from p_choice
                             and a.is_correct is not null
                             and a.picked_choice is null then 0
                            else 1
                          end,
        picked_choice   = null,
        answered_at     = excluded.answered_at,
        updated_at      = excluded.updated_at;
$$;

-- Server only, like record_question_answer.
revoke all on function public.record_question_pick(text, text, text) from public, anon, authenticated;
revoke all on function public.record_book_pick(text, text, text) from public, anon, authenticated;
revoke all on function public.record_question_verdict(text, text, text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.record_book_verdict(text, text, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.record_question_pick(text, text, text) to service_role;
grant execute on function public.record_book_pick(text, text, text) to service_role;
grant execute on function public.record_question_verdict(text, text, text, boolean, boolean) to service_role;
grant execute on function public.record_book_verdict(text, text, text, boolean, boolean) to service_role;

-- After running, all of these must come back true:
--
--   select to_regprocedure('public.record_question_pick(text,text,text)') is not null;
--   select to_regprocedure('public.record_book_pick(text,text,text)') is not null;
--   select to_regprocedure('public.record_question_verdict(text,text,text,boolean,boolean)') is not null;
--   select to_regprocedure('public.record_book_verdict(text,text,text,boolean,boolean)') is not null;
--   select count(*) = 2 from information_schema.columns
--    where table_schema = 'public' and column_name = 'picked_choice'
--      and table_name in ('question_attempts', 'book_attempts');
