-- A CARD SHOWS THE QUESTION, FORMULAS INCLUDED.
--
-- Saved and Mistakes draw one card per question. attempt_question_previews
-- (20260910190000) drops every <math> block and every tag before it sends the
-- text, so "If 3x = 12, what is the value of x?" reached the student as
-- "If , what is the value of ?" on 1,366 Math questions. On 137 more, the
-- first words of the card were a figure's own style rules.
--
-- This one leaves out what a card never shows - the figure, and the words
-- written for a screen reader inside it - and sends the rest as it is.
-- src/lib/question-card-text.ts then keeps the first 140 characters, where a
-- formula can be kept whole. Measured over the bank: 610 bytes a question on
-- average, 4,000 at most.
--
-- A Reading and Writing card shows the beginning of the passage. Its question
-- line is the same sentence on hundreds of questions, so a list of them could
-- not be told apart.
--
-- The old function stays: the live site calls it until this version is live.
--
-- Safe to run again.

create or replace function public.attempt_question_cards(
  p_user_id      text,
  p_question_ids text[]
)
returns table (
  id         text,
  section    text,
  domain     text,
  skill      text,
  difficulty text,
  card_html  text
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select q.id,
         q.section,
         q.domain,
         q.skill,
         q.difficulty,
         left(
           regexp_replace(
             regexp_replace(
               case when q.section = 'rw' then coalesce(q.stimulus_html, q.stem_html) else q.stem_html end,
             '<figure.*?</figure>', ' ', 'gi'),
           '<svg.*?</svg>', ' ', 'gi'),
         case when q.section = 'rw' then 1200 else 4000 end) as card_html
  from public.questions q
  where q.id = any(p_question_ids)
    -- CLAUDE.md non-negotiable #3, said in SQL as well: a question this student
    -- has never attempted cannot come back, whatever ids are passed in.
    and exists (
      select 1
      from public.question_attempts a
      where a.user_id = p_user_id
        and a.question_id = q.id
    );
$$;

revoke all on function public.attempt_question_cards(text, text[]) from public, anon, authenticated;
grant execute on function public.attempt_question_cards(text, text[]) to service_role;
