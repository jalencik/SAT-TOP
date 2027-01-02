-- THE FIRST ANSWER EACH STUDENT GAVE, for "how many students picked each answer".
--
-- The question screen now shows, once a student has found the right answer,
-- how many students picked each choice (the owner, 2027-01-02). The only count
-- there was, question_choice_counts, counts question_attempts.selected_choice:
-- the answer that stands NOW. A student who misses keeps trying until they are
-- right, so for most rows the standing answer IS the right one, and the bars
-- would say "85% picked C" when far fewer picked C first. The honest number is
-- each student's FIRST checked answer.
--
-- question_attempts keeps one row per (student, question) and overwrites it,
-- so the first answer has to be kept as it happens: a new column, filled once
-- by a trigger at the first verdict and never touched again.
--
-- SAFE TO RUN MORE THAN ONCE, and safe before or after the code that reads it:
-- that code asks for question_first_choice_counts and, while it does not exist,
-- falls back to question_choice_counts as before.

alter table public.question_attempts add column if not exists first_choice text;

comment on column public.question_attempts.first_choice is
  'The first answer this student had checked on this question, kept as given. Set once by the keep_first_choice trigger; never overwritten. Null on rows from before 2027-01-02 where the first answer cannot be proven (see the backfill in 20270102150000).';

create or replace function public.question_attempts_keep_first_choice()
returns trigger
language plpgsql
as $$
begin
  -- A verdict (is_correct not null) with an answer, and nothing kept yet.
  -- A pick before Check writes picked_choice, not selected_choice, so it never
  -- lands here.
  if new.first_choice is null and new.selected_choice is not null and new.is_correct is not null then
    new.first_choice := new.selected_choice;
  end if;
  -- Once kept, it stays, whatever an update tries to put there.
  if tg_op = 'UPDATE' and old.first_choice is not null then
    new.first_choice := old.first_choice;
  end if;
  return new;
end;
$$;

drop trigger if exists keep_first_choice on public.question_attempts;
create trigger keep_first_choice
  before insert or update on public.question_attempts
  for each row execute function public.question_attempts_keep_first_choice();

-- THE ROWS ALREADY THERE, where the first answer is a FACT and not a guess:
--   right with no miss (wrong_count = 0): the standing answer was the first;
--   wrong with exactly one miss and still wrong: that one miss is it.
-- Every other old row (missed, then changed) has lost its first answer, and
-- nothing here invents it: it stays null and is not counted.
update public.question_attempts
set first_choice = selected_choice
where first_choice is null
  and selected_choice is not null
  and ((is_correct is true and wrong_count = 0) or (is_correct is false and wrong_count = 1));

-- One GROUP BY per question, on question_attempts_question_idx, like
-- question_choice_counts. Server only: it is an aggregate across every
-- student, and the app adds the 30-answer threshold and the live-exam guard.
create or replace function public.question_first_choice_counts(p_question_id text)
returns table (choice text, n bigint)
language sql
stable
security invoker
as $$
  select a.first_choice as choice, count(*) as n
  from public.question_attempts a
  where a.question_id = p_question_id
    and a.first_choice is not null
  group by a.first_choice;
$$;

revoke all on function public.question_first_choice_counts(text) from public, anon, authenticated;
grant execute on function public.question_first_choice_counts(text) to service_role;
