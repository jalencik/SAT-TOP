-- A CARD THAT SAYS "THE EQUATION ABOVE" SHOWS THAT EQUATION.
--
-- 227 Math questions keep the part before the question in stimulus_html, and
-- for most of them that part is one equation: "How many solutions exist to the
-- equation shown above?" stood on a card alone, with no equation above it.
-- attempt_question_cards (20261222200000) sent only the question line for Math.
--
-- The same function, with that part in front. Nothing else is changed: figures
-- are still left out, the same length limits hold, and it still answers only
-- for questions this student has attempted.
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
               case when q.section = 'rw' then coalesce(q.stimulus_html, q.stem_html)
                    else concat_ws(' ', q.stimulus_html, q.stem_html) end,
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
