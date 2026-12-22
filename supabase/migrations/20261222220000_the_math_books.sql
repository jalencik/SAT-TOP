-- THE TWO MATH BOOKS, WHOSE QUESTIONS THE BANK DOES NOT HAVE.
--
-- The English books are made of bank questions, so a book was a list of which
-- bank question stands at which number. HardBook and Math Book Part 1 are not:
-- nearly all of their questions stand in the book and nowhere else on the site.
--
-- WHY THEY ARE NOT ROWS IN public.questions. That table is the official bank,
-- and it is counted as such all over the site: "3,287 Digital SAT questions,
-- each with an official explanation" on the landing page, the filters of the
-- Question Bank, the mock builder. None of that is true of a question out of a
-- book, and the live site would start saying it the moment they were loaded.
--
-- WHY THE ANSWERS ARE NOT IN public.question_attempts. That table points at
-- public.questions. book_attempts is its twin: the same columns, the same two
-- triggers and the same function, so that a day spent in a book is a day of
-- the streak, and a question missed in a book is in Mistakes.

create table if not exists public.book_own_questions (
  -- "book:hardbook:3:18" is chapter 3, number 18. Code that is handed a
  -- question id tells the two kinds apart by the "book:" in front
  -- (src/lib/book-own-questions.ts).
  id            text        primary key check (id ~ '^book:[a-z0-9-]+:[0-9]+:[0-9]+$'),
  section       text        not null check (section in ('math', 'rw')),
  domain        text        not null check (domain <> ''),
  skill         text        not null check (skill <> ''),
  difficulty    text        not null check (difficulty in ('E', 'M', 'H')),
  question_type text        not null check (question_type in ('mcq', 'spr')),
  -- Exactly as it was typed into the book's Excel file: a formula between two
  -- $ signs, a table as lines of | a | b |, **bold** and *italic*. Never HTML.
  -- src/lib/book-text.ts is the one place that draws it.
  question      text        not null check (question <> ''),
  -- {"url", "width", "height", "alt"}, or null. The file is in Storage.
  picture       jsonb       check (picture is null or jsonb_typeof(picture) = 'object'),
  -- [{"label": "A", "text": "...", "picture": null}], or null when the answer
  -- is typed.
  choices       jsonb       check (choices is null or jsonb_typeof(choices) = 'array'),
  -- A letter, or what a student has to type: "14", "5/2 or 2.5", "$114t + 20$".
  answer        text        not null check (answer <> ''),
  created_at    timestamptz not null default now(),
  check ((question_type = 'mcq') = (choices is not null))
);

-- What stands at a printed number is one or the other, never both or neither.
alter table public.book_questions alter column question_id drop not null;
alter table public.book_questions
  add column if not exists own_id text unique references public.book_own_questions (id)
  constraint book_questions_one_question check (num_nonnulls(question_id, own_id) = 1);

create table if not exists public.book_attempts (
  user_id           text        not null,
  -- No "on delete" rule: taking a question out of a book must not take away
  -- the answers students gave to it without anybody noticing.
  question_id       text        not null references public.book_own_questions (id),
  selected_choice   text,
  is_correct        boolean,
  wrong_count       integer     not null default 0,
  marked_for_review boolean     not null default false,
  saved             boolean     not null default false,
  answered_at       timestamptz,
  first_answered_at timestamptz,
  answered_days     date[]      not null default '{}',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (user_id, question_id)
);

create index if not exists book_attempts_question_idx on public.book_attempts (question_id);

-- The same two triggers the bank's answers have (20260906183000 and
-- 20260906250000): the first day is never lost, and only an answer makes a day.
create or replace trigger book_attempts_pin_first_answered_at
  before insert or update on public.book_attempts
  for each row execute function public.question_attempts_pin_first_answered_at();

create or replace trigger book_attempts_record_day
  before insert or update on public.book_attempts
  for each row execute function public.question_attempts_record_day();

-- record_question_answer for a book's own question. The count is made from the
-- stored value inside the row's lock, for the reason given in 20260910190000.
create or replace function public.record_book_answer(
  p_user_id     text,
  p_question_id text,
  p_choice      text,
  p_is_correct  boolean
)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  insert into public.book_attempts as a (
    user_id, question_id, selected_choice, is_correct, wrong_count,
    answered_at, updated_at
  )
  values (
    p_user_id, p_question_id, p_choice, p_is_correct,
    case when p_is_correct then 0 else 1 end,
    now(), now()
  )
  on conflict (user_id, question_id) do update
    set selected_choice = excluded.selected_choice,
        is_correct      = excluded.is_correct,
        wrong_count     = a.wrong_count + case when p_is_correct then 0 else 1 end,
        answered_at     = excluded.answered_at,
        updated_at      = excluded.updated_at;
$$;

-- How many questions of each book this student has answered, for the Materials
-- page. Both kinds of question, in one trip.
create or replace function public.books_done(p_user_id text)
returns table (book_id text, done integer)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select c.book_id, count(*)::int
  from public.book_questions q
  join public.book_chapters c on c.id = q.chapter_id
  where exists (select 1 from public.question_attempts a
                 where a.user_id = p_user_id
                   and a.question_id = q.question_id
                   and a.selected_choice is not null)
     or exists (select 1 from public.book_attempts b
                 where b.user_id = p_user_id
                   and b.question_id = q.own_id
                   and b.selected_choice is not null)
  group by c.book_id;
$$;

-- THE NUMBERS ON HOME, WITH THE BOOKS IN THEM. 20260910190000's function with
-- one more read; every definition in it is unchanged.
create or replace function public.dashboard_stats(p_user_id text)
returns table (
  math_total           integer,
  rw_total             integer,
  math_solved          integer,
  rw_solved            integer,
  total_answered       integer,
  total_correct        integer,
  saved_count          integer,
  mistake_count        integer,
  answered_last_7_days integer,
  resume_section       text,
  streak_days          integer,
  practiced_today      boolean,
  recent_days          date[]
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with anchor as (
    select (now() at time zone 'Asia/Tashkent')::date as today
  ),
  -- CLAUDE.md non-negotiable #3, read one - on each of the two tables.
  mine as (
    select a.is_correct, a.wrong_count, a.answered_at, a.first_answered_at,
           a.answered_days, a.saved, q.section, true as in_bank
    from public.question_attempts a
    join public.questions q on q.id = a.question_id
    where a.user_id = p_user_id
    union all
    -- The books' own questions. Everything below counts them like any other,
    -- except "312 of 1,697 done", which is about the bank.
    select b.is_correct, b.wrong_count, b.answered_at, b.first_answered_at,
           b.answered_days, b.saved, o.section, false
    from public.book_attempts b
    join public.book_own_questions o on o.id = b.question_id
    where b.user_id = p_user_id
  ),
  -- A row is only evidence of practice once an answer was actually given.
  -- saved_count is counted off `mine` rather than this, because a question can
  -- be saved without being answered.
  answered as (
    select * from mine where answered_at is not null
  ),
  -- Every Tashkent day this student did anything on. A day carrying a bank
  -- answer, a mock module AND a past-paper answer stays ONE day: the streak
  -- and the strip read days, never a count of things done. UNION, not UNION
  -- ALL, for exactly that reason.
  days as (
    select d from (
      -- Append-only, so it holds the days BETWEEN the first and the last -
      -- which answered_at cannot, because a re-pick overwrites it.
      select unnest(answered_days) as d from answered
      union
      -- Pinned by a trigger and unable to move, so a day once earned cannot be
      -- taken back by a later re-answer.
      select (coalesce(first_answered_at, answered_at) at time zone 'Asia/Tashkent')::date from answered
      union
      -- ...and the day the work actually happened, for a student who spent
      -- today entirely on Mistakes practice.
      select (answered_at at time zone 'Asia/Tashkent')::date from answered
      union
      -- Sitting a 2h14m mock is practice. Both ends of each module, so an exam
      -- that starts at 23:50 and is submitted after midnight credits both days.
      -- CLAUDE.md non-negotiable #3, read two: mock_session_modules has no
      -- user_id, so it is joined to mock_sessions, which is filtered.
      select (m.started_at at time zone 'Asia/Tashkent')::date
        from public.mock_session_modules m
        join public.mock_sessions s on s.id = m.session_id
       where s.user_id = p_user_id and m.started_at is not null
      union
      select (m.submitted_at at time zone 'Asia/Tashkent')::date
        from public.mock_session_modules m
        join public.mock_sessions s on s.id = m.session_id
       where s.user_id = p_user_id and m.submitted_at is not null
      union
      -- Past Papers is practice too. CLAUDE.md non-negotiable #3, read three -
      -- this table carries user_id on the row itself.
      select (p.answered_at at time zone 'Asia/Tashkent')::date
        from public.past_paper_attempts p
       where p.user_id = p_user_id and p.answered_at is not null
      union
      select (p.created_at at time zone 'Asia/Tashkent')::date
        from public.past_paper_attempts p
       where p.user_id = p_user_id and p.answered_at is not null and p.created_at is not null
      union
      select (p.checked_at at time zone 'Asia/Tashkent')::date
        from public.past_paper_attempts p
       where p.user_id = p_user_id and p.answered_at is not null and p.checked_at is not null
    ) u
    where d is not null
  ),
  -- If the student hasn't practised yet today the streak is still alive as
  -- long as they practised yesterday; it only breaks once a full day passes
  -- with nothing.
  streak_anchor as (
    select case
             when exists (select 1 from days where d = (select today from anchor))
               then (select today from anchor)
             else (select today from anchor) - 1
           end as a
  ),
  -- Counting back day by day, without a loop: number the distinct days from
  -- the anchor downwards, and the run is unbroken for exactly as long as
  -- (anchor - day) still equals the row number. The first row where those
  -- disagree is the length of the streak.
  run as (
    select d, row_number() over (order by d desc) - 1 as rn
    from (select distinct d from days where d <= (select a from streak_anchor)) t
  )
  select
    (select count(*)::int from public.questions where section = 'math')  as math_total,
    (select count(*)::int from public.questions where section = 'rw')    as rw_total,
    (select count(*)::int from answered where section = 'math' and in_bank) as math_solved,
    (select count(*)::int from answered where section = 'rw' and in_bank)   as rw_solved,
    (select count(*)::int from answered)                                 as total_answered,
    -- "The answer standing now", deliberately: performance.ts and
    -- admin_account_stats both mean that by "correct", and making this
    -- partition with mistake_count is what once printed "2 of 10 correct" on
    -- the home screen above "7 of 10" on the Performance page.
    (select count(*)::int from answered where is_correct)                as total_correct,
    (select count(*)::int from mine where saved)                         as saved_count,
    -- "I have EVER got this wrong" - the rule written down in
    -- src/lib/practice-filters.ts, and what the Mistakes page this tile links
    -- to actually lists. is_correct is overwritten by a re-pick; wrong_count
    -- is not.
    (select count(*)::int from answered
      where is_correct is false or coalesce(wrong_count, 0) > 0)         as mistake_count,
    -- Counted off answered_at on purpose, unlike the days above: this is a
    -- measure of RECENT WORK, so a question answered again this week is work
    -- done this week. A mock's answers live in mock_answers and are not among
    -- them.
    (select count(*)::int from answered
      where (answered_at at time zone 'Asia/Tashkent')::date >= (select today from anchor) - 6)
                                                                         as answered_last_7_days,
    (select section from answered order by answered_at desc limit 1)     as resume_section,
    case
      when not exists (select 1 from days where d = (select a from streak_anchor)) then 0
      else coalesce(
        (select min(rn)::int from run where (select a from streak_anchor) - d <> rn),
        (select count(*)::int from run))
    end                                                                  as streak_days,
    exists (select 1 from days where d = (select today from anchor))      as practiced_today,
    coalesce(
      (select array_agg(distinct d order by d) from days
        where d >= (select today from anchor) - 6
          and d <= (select today from anchor)),
      '{}'::date[])                                                      as recent_days;
$$;

-- The admin's list of accounts: a student who works only in the books is not
-- somebody who has done nothing. 20260905120000's two functions with the books'
-- answers beside the bank's.
create or replace function public.admin_account_stats(p_user_ids text[])
returns table (user_id text, answered bigint, correct bigint, last_active_at timestamptz)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select a.user_id,
         count(*) filter (where a.answered_at is not null) as answered,
         count(*) filter (where a.is_correct is true) as correct,
         max(a.answered_at) as last_active_at
  from (
    select q.user_id, q.is_correct, q.answered_at
      from public.question_attempts q where q.user_id = any(p_user_ids)
    union all
    select b.user_id, b.is_correct, b.answered_at
      from public.book_attempts b where b.user_id = any(p_user_ids)
  ) a
  group by a.user_id;
$$;

create or replace function public.admin_accounts_summary()
returns table (registered bigint, staff bigint, active bigint)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select
    (select count(*) from public.profiles) as registered,
    (select count(*) from public.profiles where role <> 'student') as staff,
    (select count(*) from (
       select q.user_id from public.question_attempts q where q.answered_at is not null
       union
       select b.user_id from public.book_attempts b where b.answered_at is not null
     ) a) as active;
$$;

-- FOUR DIGITS, COUNTED THE WAY THE EXAM COUNTS THEM. The directions printed on
-- the exam accept 0.667 for 2/3 and refuse .667: a zero in front of the point
-- fills one of the four places, and 97.33 is a whole answer to 292/3.
-- src/lib/answer-check.ts used to ask for four digits AFTER the point, and so
-- did this copy of it, which marks mock answers for the item statistics. Only
-- the word "digits" is new here; the rest is 20260906180000's function.
create or replace function public.spr_answer_is_correct(p_given text, p_correct text)
returns boolean
language sql
immutable
parallel safe
set search_path = public, pg_temp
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
      end as decimals,
      case
        when r.raw ~ '^-?(\d+\.?\d*|\.\d+)$' then length(regexp_replace(r.raw, '\D', '', 'g'))
        else 0
      end as digits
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
        or (s.digits >= 4 and (
              abs(s.value - trunc(p.value, s.decimals)) < 1e-9
              or abs(s.value - round(p.value, s.decimals)) < 1e-9
           ))
    end
  ), false)
  from parsed p cross join student s;
$fn$;

-- Closed to the browser, like every table and function here: only the server
-- may use them, after it has checked who is asking.
alter table public.book_own_questions enable row level security;
alter table public.book_attempts      enable row level security;

revoke all on table public.book_own_questions from public, anon, authenticated;
revoke all on table public.book_attempts      from public, anon, authenticated;

revoke all on function public.record_book_answer(text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.books_done(text)              from public, anon, authenticated;
revoke all on function public.dashboard_stats(text)         from public, anon, authenticated;
revoke all on function public.spr_answer_is_correct(text, text) from public, anon, authenticated;
revoke all on function public.admin_account_stats(text[])   from public, anon, authenticated;
revoke all on function public.admin_accounts_summary()      from public, anon, authenticated;
grant execute on function public.record_book_answer(text, text, text, boolean) to service_role;
grant execute on function public.books_done(text)            to service_role;
grant execute on function public.dashboard_stats(text)       to service_role;
grant execute on function public.spr_answer_is_correct(text, text) to service_role;
grant execute on function public.admin_account_stats(text[]) to service_role;
grant execute on function public.admin_accounts_summary()    to service_role;

comment on table public.book_own_questions is
  'Questions that stand only in SAT TOP''s books. Not in the question bank and not counted as part of it. The text is as typed, with $formulas$, never HTML.';
comment on table public.book_attempts is
  'A student''s answer, mark and save on a book''s own question: the twin of question_attempts, for the questions that table cannot point at.';
comment on table public.book_questions is
  'What stands at which printed number of a book: a bank question (question_id) or one of the book''s own (own_id), and the Uzbek solution to it.';
