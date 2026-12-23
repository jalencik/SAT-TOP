-- EVERY DAY A STUDENT PRACTISED IN PAST PAPERS, KEPT.
--
-- WHAT WAS WRONG. past_paper_attempts holds one row per student and question,
-- and every answer writes answered_at (and a check checked_at) anew. So a row
-- remembers its first day, its last day and its last check. A student who did a
-- passage on Monday, the same questions on Tuesday and once more on Wednesday
-- kept Monday and Wednesday: Tuesday was gone, and with it the streak.
--
-- The question bank had the same fault, and this is the same way out
-- (20260906200000 and 20260906250000): a list of days on the row that is being
-- written anyway, added to by the database, which only ever grows.
--
-- WHY NOT past_paper_attempt_events. It keeps the time of every CHANGED answer
-- and skips one that repeats the answer before it, on purpose. A day of getting
-- the same questions right once more has no line there, and it is practice too.
-- What it does know is used below, to give students back the days it holds.
--
-- WORKS WITH THE CODE BEFORE AND AFTER IT. No code writes or reads the new
-- column; the live site can go on running while this is applied.

alter table public.past_paper_attempts
  add column if not exists answered_days date[] not null default '{}'::date[];

comment on column public.past_paper_attempts.answered_days is
  'Every Tashkent calendar day this question was answered on, added by the past_paper_attempts_record_day trigger. Append-only: answered_at is overwritten by every answer and cannot say which days lie between the first and the last.';

-- Only an answer marks a day. "Show the answer" moves checked_at alone, and the
-- admin's re-marking moves neither time.
create or replace function public.past_paper_attempts_record_day()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  today date := (now() at time zone 'Asia/Tashkent')::date;
begin
  if new.answered_at is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.answered_at is not distinct from old.answered_at then
    return new;
  end if;
  if not (today = any (new.answered_days)) then
    new.answered_days := new.answered_days || today;
  end if;
  return new;
end;
$$;

revoke all on function public.past_paper_attempts_record_day() from public, anon, authenticated;

drop trigger if exists past_paper_attempts_record_day on public.past_paper_attempts;
create trigger past_paper_attempts_record_day
  before insert or update on public.past_paper_attempts
  for each row
  execute function public.past_paper_attempts_record_day();

-- What is still known about the days until now: the row's own three times, and
-- the day of every answer in the history. Days that neither holds are gone, and
-- none is invented. Runs twice without harm.
update public.past_paper_attempts a
   set answered_days = known.days
  from (
    select t.user_id, t.question_id, array_agg(distinct t.d order by t.d) as days
      from (
        select p.user_id, p.question_id, unnest(p.answered_days) as d
          from public.past_paper_attempts p
        union
        select p.user_id, p.question_id, (moment at time zone 'Asia/Tashkent')::date
          from public.past_paper_attempts p,
               unnest(array[p.created_at, p.answered_at, p.checked_at]) as moment
         where p.answered_at is not null and moment is not null
        union
        select e.user_id, e.question_id, (e.answered_at at time zone 'Asia/Tashkent')::date
          from public.past_paper_attempt_events e
      ) t
     group by t.user_id, t.question_id
  ) known
 where a.user_id = known.user_id
   and a.question_id = known.question_id
   and a.answered_at is not null
   and a.answered_days is distinct from known.days;

-- THE NUMBERS ON HOME. 20261222220000's function with one more read, the days
-- above; every other line in it is unchanged.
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
      -- this table carries user_id on the row itself. First every day the row
      -- was answered on: the three times below are the first, the last and the
      -- last check, and hold none of the days between them.
      select unnest(p.answered_days)
        from public.past_paper_attempts p
       where p.user_id = p_user_id and p.answered_at is not null
      union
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

revoke all on function public.dashboard_stats(text) from public, anon, authenticated;
grant execute on function public.dashboard_stats(text) to service_role;

-- AFTER APPLYING, look at the objects rather than the filename. Every line must
-- answer true:
--
--   select count(*) = 0 from public.past_paper_attempts
--    where answered_at is not null and answered_days = '{}'::date[];
--   select exists (select 1 from pg_trigger where tgname = 'past_paper_attempts_record_day');
--   select pg_get_functiondef('public.dashboard_stats(text)'::regprocedure) like '%unnest(p.answered_days)%';
--   select not has_function_privilege('anon', 'public.dashboard_stats(text)', 'EXECUTE');
