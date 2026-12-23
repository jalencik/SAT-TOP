-- FIFTEEN MOCKS OUT OF SAT TOP'S OWN BOOKS.
--
-- The English books are lists of bank questions, so a mock could always hold
-- those. HardBook and Math Book Part 1 are not in the bank: their questions are
-- rows of book_own_questions, and mock_questions could only point at
-- public.questions. This lets a mock hold both kinds.
--
-- WHY A TRIGGER AND NOT A FOREIGN KEY. question_id now names a row in one of
-- two tables, and a foreign key can only name one. The rule is the same as
-- before: a mock cannot hold a question that does not exist, and a question a
-- mock holds cannot be deleted. The refusal keeps the foreign key's own error
-- code (23503), which scripts/load-books.ts already knows how to read.
--
-- mock_answers and mock_annotations need no trigger of their own. The server
-- refuses any answer or highlight whose question is not in the module the
-- student is sitting (writeToOpenModule and highlightTargetIsLive), and what is
-- in a module has passed the check here.

alter table public.mock_questions   drop constraint if exists mock_questions_question_id_fkey;
alter table public.mock_answers     drop constraint if exists mock_answers_question_id_fkey;
alter table public.mock_annotations drop constraint if exists mock_annotations_question_id_fkey;

create or replace function public.mock_question_exists()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- "for key share" is what a foreign key takes: the question cannot be deleted
  -- by somebody else between this check and the end of the transaction.
  if left(new.question_id, 5) = 'book:' then
    perform 1 from public.book_own_questions where id = new.question_id for key share;
  else
    perform 1 from public.questions where id = new.question_id for key share;
  end if;
  if not found then
    raise exception 'question % does not exist', new.question_id using errcode = '23503';
  end if;
  return new;
end;
$$;

create or replace trigger mock_questions_question_exists
  before insert or update of question_id on public.mock_questions
  for each row execute function public.mock_question_exists();

create index if not exists mock_questions_question_idx    on public.mock_questions (question_id);
create index if not exists mock_answers_question_idx      on public.mock_answers (question_id);
create index if not exists mock_annotations_question_idx  on public.mock_annotations (question_id);

create or replace function public.question_is_not_on_a_mock()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.id = old.id then
    return new;
  end if;
  if exists (select 1 from public.mock_questions   where question_id = old.id)
  or exists (select 1 from public.mock_answers     where question_id = old.id)
  or exists (select 1 from public.mock_annotations where question_id = old.id) then
    raise exception 'question % is on a mock', old.id using errcode = '23503';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace trigger questions_not_on_a_mock
  before delete or update of id on public.questions
  for each row execute function public.question_is_not_on_a_mock();

create or replace trigger book_own_questions_not_on_a_mock
  before delete or update of id on public.book_own_questions
  for each row execute function public.question_is_not_on_a_mock();

-- A MOCK WHOSE QUESTIONS WERE ALREADY CHOSEN.
--
-- build_mock_parts picks at random from the bank. scripts/build-book-mocks.ts
-- does its own choosing, and hands the finished paper over here: one call, one
-- transaction, so there is never half a mock. Always a draft; a person presses
-- Publish on the admin page.
--
-- p_modules: [{"section","module_no","variant","time_limit_sec","questions":[id, ...]}]
create or replace function public.create_mock_from_questions(p_title text, p_modules jsonb)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_mock      uuid;
  v_module    jsonb;
  v_module_id uuid;
  v_again     text;
begin
  if jsonb_array_length(p_modules) <> 6 then
    raise exception 'a mock has six parts, and this one has %', jsonb_array_length(p_modules);
  end if;

  select q into v_again
    from jsonb_array_elements(p_modules) m, jsonb_array_elements_text(m -> 'questions') q
   group by q having count(*) > 1 limit 1;
  if v_again is not null then
    raise exception 'question % is in this mock twice', v_again;
  end if;

  -- The rule build_mock_parts keeps as well: no question on two mocks.
  select q into v_again
    from jsonb_array_elements(p_modules) m, jsonb_array_elements_text(m -> 'questions') q
    join public.mock_questions there on there.question_id = q
   limit 1;
  if v_again is not null then
    raise exception 'question % is already on another mock', v_again;
  end if;

  insert into public.mocks (title, kind, status) values (p_title, 'manual', 'draft') returning id into v_mock;
  for v_module in select value from jsonb_array_elements(p_modules)
  loop
    insert into public.mock_modules (mock_id, section, module_no, variant, time_limit_sec, question_count)
    values (v_mock, v_module ->> 'section', (v_module ->> 'module_no')::smallint, v_module ->> 'variant',
            (v_module ->> 'time_limit_sec')::integer, jsonb_array_length(v_module -> 'questions'))
    returning id into v_module_id;
    insert into public.mock_questions (mock_module_id, position, question_id)
    select v_module_id, (n - 1)::integer, q
      from jsonb_array_elements_text(v_module -> 'questions') with ordinality as t(q, n);
  end loop;
  return v_mock;
end;
$$;

-- The self-correcting half of the score estimate, for a book's question as
-- well. 20260906180000's function; the join reads both tables now.
create or replace function public.question_item_stats(p_question_ids text[])
returns table (question_id text, attempts integer, correct integer)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with keys as (
    select q.id, q.question_type, q.correct_answer
      from public.questions q where q.id = any(p_question_ids)
    union all
    select o.id, o.question_type, o.answer
      from public.book_own_questions o where o.id = any(p_question_ids)
  ),
  responses as (
    select qa.user_id, qa.question_id, (qa.wrong_count = 0 and qa.is_correct) as was_correct, qa.answered_at
      from public.question_attempts qa
     where qa.question_id = any(p_question_ids) and qa.is_correct is not null
    union all
    select ba.user_id, ba.question_id, (ba.wrong_count = 0 and ba.is_correct), ba.answered_at
      from public.book_attempts ba
     where ba.question_id = any(p_question_ids) and ba.is_correct is not null
    union all
    select ms.user_id, ma.question_id,
           case when k.question_type = 'mcq'
                then upper(btrim(ma.choice)) = upper(btrim(k.correct_answer))
                else public.spr_answer_is_correct(ma.choice, k.correct_answer) end,
           ma.answered_at
      from public.mock_answers ma
      join public.mock_sessions ms on ms.id = ma.session_id
      join keys k on k.id = ma.question_id
     where ma.choice is not null and btrim(ma.choice) <> ''
  ),
  -- One response per student per item, the earliest: a retake measures memory.
  first_per_student as (
    select distinct on (r.question_id, r.user_id) r.question_id, r.user_id, r.was_correct
      from responses r
     where r.user_id is not null
     order by r.question_id, r.user_id, r.answered_at asc nulls last
  )
  select f.question_id, count(*)::integer, (count(*) filter (where f.was_correct))::integer
    from first_per_student f
   group by f.question_id
  having count(*) >= 5;
$$;

-- Closed to the browser, like every function here.
revoke all on function public.mock_question_exists()                    from public, anon, authenticated;
revoke all on function public.question_is_not_on_a_mock()               from public, anon, authenticated;
revoke all on function public.create_mock_from_questions(text, jsonb)   from public, anon, authenticated;
revoke all on function public.question_item_stats(text[])               from public, anon, authenticated;
grant execute on function public.create_mock_from_questions(text, jsonb) to service_role;
grant execute on function public.question_item_stats(text[])             to service_role;
