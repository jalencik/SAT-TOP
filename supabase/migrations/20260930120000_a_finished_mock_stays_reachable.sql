-- A FINISHED MOCK STAYS REACHABLE, AND IT SHOWS UP IN PERFORMANCE.
--
-- The owner wants every mock a student finishes "saved in the performance
-- section", with a way back into its review. Two things stood in the way:
--
--   1. /app/performance read practice_checkpoints and the past-paper
--      aggregates and nothing else. A student who had sat four full mocks saw
--      no trace of any of them there.
--   2. The mocks page links only the LATEST finished attempt at each mock
--      (listMocks -> pickLastFinished). Measured against the live database on
--      2026-09-30: 19 student+mock pairs have more than one finished attempt,
--      and every older one of those is unreachable from anywhere in the app.
--      The rows are there; there is simply no link that leads to them.
--
-- This is one row per finished attempt, newest first, and the Performance
-- screen draws one card per row with a link into that attempt's review.
--
-- WHY THIS IS AN RPC AND NOT A READ IN TYPESCRIPT. Same reason as
-- 20260919120000: the per-section sums need mock_session_modules joined to
-- mock_modules, and doing that in JavaScript means shipping every module row a
-- student has - four per attempt, forever - to add up four numbers per card.
-- This returns exactly the rows the screen draws, in ONE round trip.
--
-- WHAT "FINISHED" MEANS. status IN ('submitted', 'expired'), never
-- status = 'submitted' alone. 'expired' is the server closing the last module
-- on the clock's authority, and it is as finished as a pressed submit: 2 of
-- the 71 finished attempts on 2026-09-30 are expired, both with all four
-- modules sat. Leaving them out would lose a real exam a student sat.
--
-- WHEN IT FINISHED. max(mock_session_modules.submitted_at). NOT
-- mock_sessions.started_at, which looks like the natural field and is null on
-- every finished row - measured 0 of 71 set on 2026-09-30, because nothing
-- writes it when a session closes. listMocks already learned this the hard way
-- and orders by the same max; this matches it.
--
-- HOW THE SECTIONS ARE COUNTED, AND WHY IT MUST MATCH THE RESULTS SCREEN.
-- src/components/mock/ExamResults.tsx's sumBy adds raw_score and
-- question_count over the SUBMITTED modules of one section. The card here and
-- that screen are the same attempt read twice, and a student who reads 31 of 54
-- on one and 33 of 54 on the other cannot tell which is lying. So the rule is
-- that function's rule, written out:
--
--   * only modules with submitted_at set - a module never finished is not a
--     module sat, and contributes neither to the right answers nor the total;
--   * raw_score, coalesced to 0 exactly as getExamState's `m.raw_score ?? 0`;
--   * question_count from mock_modules, by mock_modules.section.
--
-- A module ended by focus mode (ended_by = 'violation') counts 0 of its
-- question_count BY DESIGN: the three-strike rule forces raw_score to 0 when it
-- closes one (finalizeCurrentModule), and all 41 such modules on 2026-09-30
-- carry 0. It is counted as sat and voided, not left out, because leaving it
-- out would make an ejected attempt read better than the one the student sat.
--
-- ATTEMPTS AT UNPUBLISHED MOCKS ARE INCLUDED. Withdrawing a mock from the
-- catalogue is the owner's decision about future students; it does not
-- un-happen an exam somebody already sat. The mocks page cannot reach those
-- attempts at all, which is exactly why this list must.
--
-- THE BANKED ESTIMATE rides along as jsonb and is parsed on the server by
-- parseStoredEstimate. Whether to SHOW it (four modules sat, none voided) is
-- decided in src/lib/mock-attempts.ts, not here, so this function reports what
-- is stored and never edits it.
--
-- HOW THIS CANNOT RETURN ANOTHER STUDENT'S WORK (CLAUDE.md non-negotiable #3):
--
--   1. mock_sessions is the only user-owned table here and it carries
--      `where s.user_id = p_user_id` in its own WHERE.
--   2. mock_session_modules has no user_id at all. It is reached only through
--      the lateral join on sm.session_id = s.id, so it can only ever see the
--      modules of sessions that filter already admitted.
--   3. mocks and mock_modules hold no user data - they are the catalogue.
--   4. No user id leaves the function; there is no column for one.
--   5. It is `security invoker`, not definer, and EXECUTE is revoked from
--      public, anon and authenticated and granted to service_role alone, so a
--      browser cannot reach it even holding the public anon key.
--   6. p_user_id is never client-supplied: getMyMockHistory() takes no argument
--      and passes the id getCurrentUserId() got from Clerk.
--
-- CHECKED BEFORE WRITING, read-only, with the user filter removed and only
-- aggregates printed: 71 rows for 71 distinct finished sessions, 0 with a null
-- finish time, 0 with more right than asked, 35 with all four modules sat, 36
-- partial (every one of them voided), 25 with a banked estimate that would be
-- shown, across 5 mocks. Its section sums add up to 188 modules and 1,202
-- right of 4,701 asked, which is exactly what a plain join-and-sum over every
-- submitted module of every finished session gives - the lateral fold loses
-- and doubles nothing.
create or replace function public.mock_attempt_history(p_user_id text)
returns table (
  session_id      uuid,
  mock_id         uuid,
  mock_title      text,
  status          text,
  finished_at     timestamptz,
  modules_sat     integer,
  modules_voided  integer,
  last_ended_by   text,
  rw_correct      integer,
  rw_total        integer,
  math_correct    integer,
  math_total      integer,
  score_estimate  jsonb
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select s.id,
         s.mock_id,
         mk.title,
         s.status,
         t.finished_at,
         t.modules_sat,
         t.modules_voided,
         t.last_ended_by,
         t.rw_correct,
         t.rw_total,
         t.math_correct,
         t.math_total,
         s.score_estimate
    from public.mock_sessions s
    -- Inner join, no status filter on the mock: an attempt at a withdrawn
    -- mock is still an exam this student sat. mock_id is a not-null foreign
    -- key, so this drops nothing.
    join public.mocks mk on mk.id = s.mock_id
    -- One pass over this session's submitted modules. Lateral rather than a
    -- GROUP BY on the outer row, so the jsonb estimate is never a grouping key.
    cross join lateral (
      select max(sm.submitted_at)                                              as finished_at,
             count(*)::int                                                     as modules_sat,
             (count(*) filter (where sm.ended_by = 'violation'))::int          as modules_voided,
             -- The last module the student sat says how the attempt ended.
             (array_agg(sm.ended_by order by sm.seq desc))[1]                  as last_ended_by,
             coalesce(sum(coalesce(sm.raw_score, 0)) filter (where mm.section = 'rw'), 0)::int   as rw_correct,
             coalesce(sum(mm.question_count)         filter (where mm.section = 'rw'), 0)::int   as rw_total,
             coalesce(sum(coalesce(sm.raw_score, 0)) filter (where mm.section = 'math'), 0)::int as math_correct,
             coalesce(sum(mm.question_count)         filter (where mm.section = 'math'), 0)::int as math_total
        from public.mock_session_modules sm
        join public.mock_modules mm on mm.id = sm.mock_module_id
       where sm.session_id = s.id
         and sm.submitted_at is not null
    ) t
   where s.user_id = p_user_id
     and s.status in ('submitted', 'expired')
     -- An attempt with nothing submitted has nothing to review. There are none
     -- today; this is the guard that keeps an empty card off the screen if a
     -- future close path ever writes one.
     and t.modules_sat > 0
   order by t.finished_at desc nulls last, s.id;
$$;

revoke all on function public.mock_attempt_history(text) from public, anon, authenticated;
grant execute on function public.mock_attempt_history(text) to service_role;

comment on function public.mock_attempt_history(text) is
  'One row per finished mock attempt (status submitted or expired, at least one module submitted) for one student, newest first by max(mock_session_modules.submitted_at). Section sums count raw_score and question_count over submitted modules only, by mock_modules.section - the same rule as ExamResults sumBy, so a voided module counts 0 of its questions. Includes attempts at unpublished mocks. Filtered by p_user_id, which the server passes from Clerk.';

-- ON MIGRATION HISTORY. Never diff these filenames against
-- supabase_migrations.schema_migrations: the applied version ids are
-- timestamps Supabase generated at apply time and do not match the numbers in
-- these filenames. Check the OBJECT instead. After applying this file:
--
--   select to_regprocedure('public.mock_attempt_history(text)') is not null;
--
-- ...and it must not be executable by anon or authenticated:
--
--   select has_function_privilege('anon', 'public.mock_attempt_history(text)', 'EXECUTE');
--   select has_function_privilege('authenticated', 'public.mock_attempt_history(text)', 'EXECUTE');
--
-- ...and it must return every finished attempt that has a submitted module,
-- for every student at once (expect 0):
--
--   select count(*) from (
--     select s.user_id from public.mock_sessions s group by s.user_id
--   ) u where (select count(*) from public.mock_attempt_history(u.user_id))
--         <> (select count(*) from public.mock_sessions s
--              where s.user_id = u.user_id
--                and s.status in ('submitted', 'expired')
--                and exists (select 1 from public.mock_session_modules m
--                             where m.session_id = s.id and m.submitted_at is not null));
--
-- UNTIL IT IS APPLIED, nothing breaks: getMyMockHistory() reads PostgREST's
-- PGRST202 ("function not found"), writes one warning naming this file, and
-- the Performance screen renders without the mock block rather than failing -
-- the same thing getMyPastPaperPerformance does for its own function.
