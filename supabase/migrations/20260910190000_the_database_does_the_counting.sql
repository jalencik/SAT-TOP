-- THREE READS THAT SHIP ROWS SO JAVASCRIPT CAN THROW THEM AWAY.
--
-- The owner's first ask is that the site "work without breaking, even if
-- 10,000 students use it at once". A read-only audit measured the product
-- against that. The scariest hypothesis was wrong - there is no Postgres
-- connection pool to exhaust, because supabase-js speaks PostgREST over
-- HTTPS, so serverless connection exhaustion cannot happen here - but three
-- of the failures it did find are all the same shape: Postgres already knows
-- the answer, and we ask it for the raw material instead.
--
-- Everything here is `security invoker` and granted to service_role alone,
-- matching every other function in this schema. The app talks to Postgres as
-- service_role from server actions only; a student's browser must never be
-- able to call these, because all three take a user id as a parameter and
-- none of them can check it against a session - the SERVER checks it, by
-- passing the Clerk id it has already verified (CLAUDE.md non-negotiable #3).

-- ------------------------------------------------- 1. THE LIST PREVIEW
--
-- Saved and Mistakes select stem_html for every attempt and then truncate it
-- to 140 characters in JavaScript. Measured against the live bank: stem_html
-- averages 2,557 bytes across 3,287 rows and totals 8,403,559; one 400-id
-- chunk came back as 400,947 bytes, and a student with 1,500 mistakes is four
-- such chunks. 94% of every one of those bytes is discarded on the next line.
--
-- WHY AN RPC AND NOT A GENERATED COLUMN. A generated column would still be
-- read through PostgREST's `id=in.(...)` filter, which is a GET, and that is
-- already broken: MEASURED on 2026-09-10, a 400-id chunk builds a 14,876-byte
-- request line and Node's HTTP client rejects it outright with
-- HeadersOverflowError before it ever leaves the machine. A student with 400
-- mistakes does not get a slow Mistakes page, they get a crashed one. An RPC
-- is a POST with a JSON body, so the ids travel where there is no such limit,
-- 1,500 mistakes become ONE round trip instead of four, and - unlike a column
-- on a shared table - the function can be scoped to the student.
--
-- WHY THE TEXT IS STRIPPED BEFORE IT IS CUT. `left(stem_html, 400)` is the
-- obvious version and it is wrong. Question HTML holds inline SVG charts and
-- MathML, so a fixed cut of the RAW html lands mid-<path> or mid-<math>; the
-- dangling markup then survives the app's `<[^>]+>` tag regex and SVG path
-- data appears in the student's preview. MEASURED in SQL across all 3,287
-- rows: a raw 400-character cut breaks 926 previews and a raw 600 breaks 547.
-- Growing the cut does not fix it, because the prose can sit behind kilobytes
-- of chart - measured in JavaScript with the app's own predicate, 2,000
-- characters still leaves 185 wrong.
--
-- Stripping FIRST and cutting after is byte-identical to today's output on
-- every one of the 3,287 rows, at any cut from 200 characters upwards.
-- Verified by hashing both sides of the whole ordered bank: SQL and
-- JavaScript both return md5 912993c3dfea5c548b8e314df867f8c8.
--
-- The three regexes are exactly the ones src/lib/practice-session.ts applies
-- today, in the same order: drop <math> blocks whole (flattening them yields
-- "12 x + 28 4" for a fraction), drop remaining tags, collapse whitespace.
-- Postgres ARE supports the non-greedy `*?` and matches newlines with `.` by
-- default, which is what makes it identical to the JavaScript. Entity
-- decoding, the "Equation-only question" fallback and the final 140-character
-- cut stay in TypeScript, so the rule the student sees is still written down
-- in one place.
create or replace function public.attempt_question_previews(
  p_user_id      text,
  p_question_ids text[]
)
returns table (
  id           text,
  section      text,
  domain       text,
  skill        text,
  difficulty   text,
  stem_preview text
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
               regexp_replace(q.stem_html, '<math.*?</math>', ' ', 'gi'),
             '<[^>]+>', ' ', 'g'),
           '\s+', ' ', 'g'),
         400) as stem_preview
  from public.questions q
  where q.id = any(p_question_ids)
    -- CLAUDE.md non-negotiable #3. The ids already come from a read filtered
    -- by the signed-in student, and this says so a second time in SQL: a
    -- question this student has never attempted cannot come back through here
    -- whatever ids are passed in.
    and exists (
      select 1
      from public.question_attempts a
      where a.user_id = p_user_id
        and a.question_id = q.id
    );
$$;

revoke all on function public.attempt_question_previews(text, text[]) from public, anon, authenticated;
grant execute on function public.attempt_question_previews(text, text[]) to service_role;

-- --------------------------------------------- 2. THE WHOLE HOME SCREEN
--
-- /app is the most-visited page in the product and it read the student's
-- ENTIRE answer history to produce about ten scalars: fetchAllRows over
-- question_attempts with an embedded questions(section) join and no cap, up
-- to 3,287 rows over four serial pages at 208 bytes a row, plus two count
-- queries, plus two dependent mock reads, plus a past-paper read. Six round
-- trips minimum, growing to nine as a student works through the bank.
--
-- HOW THIS CANNOT RETURN ANOTHER STUDENT'S DATA, which is the only thing that
-- matters about moving a read into SQL:
--
--   1. Every one of the three user-owned tables is filtered by p_user_id in
--      its own WHERE clause - question_attempts, mock_sessions and
--      past_paper_attempts. There is no unfiltered read of a user table in
--      this body.
--   2. mock_session_modules carries no user_id at all. It is never read on
--      its own; it is reachable only through a join to mock_sessions, which
--      is itself filtered by p_user_id. That is the same two-step the
--      TypeScript did, expressed as a join instead of two round trips.
--   3. The function returns SCALARS - counts, a section name, a streak, a
--      handful of dates. There is no row shape here that could carry another
--      student's answers even if a filter were missed.
--   4. It is `security invoker`, not definer, so it cannot be used to escape
--      the caller's privileges, and EXECUTE is revoked from public, anon and
--      authenticated and granted to service_role alone. The browser cannot
--      reach it even holding the public anon key.
--   5. p_user_id is never client-supplied: getDashboardStats() takes no
--      argument, and passes the id getCurrentUserId() got from Clerk.
--
-- Every number below was compared against the JavaScript fold it replaces, on
-- the three live accounts with the most history, and matched exactly - see
-- tests/scale-under-load.test.ts and the report that accompanied this change.
--
-- Asia/Tashkent, not UTC and not a hard-coded +5, because that is what the
-- question_attempts_record_day trigger (20260906200000) already uses to fill
-- answered_days. Two different spellings of "today" on one table is how a
-- streak silently loses a day.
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
  -- CLAUDE.md non-negotiable #3, read one.
  mine as (
    select a.is_correct, a.wrong_count, a.answered_at, a.first_answered_at,
           a.answered_days, a.saved, q.section
    from public.question_attempts a
    join public.questions q on q.id = a.question_id
    where a.user_id = p_user_id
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
    (select count(*)::int from answered where section = 'math')          as math_solved,
    (select count(*)::int from answered where section = 'rw')            as rw_solved,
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
    -- done this week. Question-bank questions only - a mock's answers live in
    -- mock_answers and are not among them.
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

-- ------------------------------------------- 3. THE COUNT THAT COULD BE LOST
--
-- submitAnswer read wrong_count, added one to it in JavaScript, and wrote it
-- back in an upsert. The only serialisation was a queue ref inside ONE React
-- component: two tabs, or a client retry after a timeout whose first write
-- actually landed, both read the same stored value and both write the same
-- incremented one. One of the two misses is simply gone.
--
-- That matters more than the name suggests. is_correct only ever holds the
-- answer STANDING now, so once a student who missed a question re-picks and
-- gets it right, is_correct flips to true and every trace of the miss is gone
-- from that column - the question leaves Mistakes and stops counting against
-- accuracy. wrong_count is the ONE field that survives the re-pick, which
-- makes it the only way first-attempt correctness is recoverable at all.
--
-- Same lesson, same shape as claim_rate_limit_slot (20260908140000): a single
-- INSERT ... ON CONFLICT DO UPDATE that computes the new value FROM THE
-- STORED ONE. The ON CONFLICT path takes a row lock on that student's one row
-- for that one question, so concurrent calls serialise behind each other
-- instead of racing, and the arithmetic happens inside the statement holding
-- the lock rather than in a browser tab that read the row a second ago.
--
-- The old code also had to leave wrong_count out of the payload when its read
-- failed, so that a failed read could not reset a student's history to zero.
-- There is no read any more, so there is nothing to fail: `a.wrong_count + n`
-- cannot produce a smaller number than a.wrong_count.
--
-- answered_at and updated_at use now() rather than a timestamp from the
-- client, and both the first_answered_at trigger (20260906183000) and the
-- answered_days trigger (20260906200000) still fire, because this is an
-- ordinary INSERT/UPDATE on the table.
create or replace function public.record_question_answer(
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
  insert into public.question_attempts as a (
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
        -- FROM THE STORED VALUE, inside the lock. This is the whole point.
        wrong_count     = a.wrong_count + case when p_is_correct then 0 else 1 end,
        answered_at     = excluded.answered_at,
        updated_at      = excluded.updated_at;
$$;

revoke all on function public.record_question_answer(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.record_question_answer(text, text, text, boolean) to service_role;

comment on function public.dashboard_stats(text) is
  'The whole home screen as one row of scalars. Replaces a read of the student''s entire answer history - up to 3,287 rows over four serial pages - folded in JavaScript. Every user-owned table it touches is filtered by p_user_id; mock_session_modules has no user_id and is reachable only through a filtered join to mock_sessions.';

comment on function public.record_question_answer(text, text, text, boolean) is
  'Records one practice answer and increments wrong_count atomically, computed from the stored value inside the row lock ON CONFLICT takes. Replaces a read-then-write in JavaScript that two tabs could interleave.';

-- ON MIGRATION HISTORY. Never diff these filenames against
-- supabase_migrations.schema_migrations: the applied version ids are
-- timestamps Supabase generated at apply time and do not match the numbers in
-- these filenames. Check the OBJECTS instead. For this file, all three of
-- these must come back true after it is applied:
--
--   select to_regprocedure('public.attempt_question_previews(text,text[])') is not null;
--   select to_regprocedure('public.dashboard_stats(text)') is not null;
--   select to_regprocedure('public.record_question_answer(text,text,text,boolean)') is not null;
--
-- ...and none of them may be executable by anon:
--
--   select has_function_privilege('anon', 'public.dashboard_stats(text)', 'EXECUTE');
