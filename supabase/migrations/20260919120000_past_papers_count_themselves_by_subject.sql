-- PAST PAPERS ON THE PERFORMANCE SCREEN, COUNTED BY POSTGRES.
--
-- The owner: "past papers also should be went into performance section as well
-- you know so that they should be able to see their performance in past papers
-- as well". /app/performance only ever read practice_checkpoints, so a student
-- who had worked six printed Reading passages saw nothing of it there.
--
-- WHY THIS IS AN RPC AND NOT A READ IN TYPESCRIPT. The 2026-09-10 audit found
-- the home screen reading a student's ENTIRE answer history to print about ten
-- scalars, and 20260910190000 fixed it by doing the fold in SQL. The obvious
-- way to put past papers on the Performance screen repeats exactly that
-- mistake on the next-heaviest page: past_paper_attempts carries no section
-- and no subject, so counting by subject in JavaScript means shipping every
-- one of a student's attempt rows, with an embedded join, to add three pairs
-- of numbers. This returns one row per subject - at most three - and the whole
-- block costs ONE round trip whatever a student has answered.
--
-- WHAT IT COUNTS, AND WHY IT MUST MATCH THE CATALOGUE EXACTLY.
-- src/lib/past-papers.ts already adds these same rows up for the Past Papers
-- cards ("12 of 52 right"), in readMyPastPaperResults, and two screens adding
-- one set of rows up two different ways is worse than one screen showing
-- nothing: a student who reads 12 of 31 on one page and 13 of 31 on the other
-- cannot tell which is lying. So the rule here is that function's rule,
-- written out:
--
--   * ONE ATTEMPT ROW IS ONE ANSWERED QUESTION. Not "rows where answered_at is
--     not null" - a row is only written when an answer is given, and all 95
--     live rows carry answered_at. Not "rows that were checked" either: 62 of
--     those 95 have checked_at null, because marking a whole passage and
--     checking it at the end is how the printed paper is meant to be worked
--     (20260907120000). Every one of those is an answer the student gave.
--   * IS_CORRECT TRUE IS A RIGHT ANSWER. Decided on the server at answer time
--     against past_paper_questions.correct_answer, so this only counts it.
--     NULL is not counted as wrong; there are none today, and inventing a
--     reading for one would be inventing a statistic.
--
-- HOW THIS CANNOT RETURN ANOTHER STUDENT'S WORK (CLAUDE.md non-negotiable #3):
--
--   1. past_paper_attempts is the only user-owned table here and it carries
--      `where a.user_id = p_user_id` in its own WHERE. past_paper_questions
--      and past_paper_sections hold no user data at all - they are the bank.
--   2. It returns SCALARS grouped by subject. There is no row shape in the
--      result that could carry another student's answers even if a filter were
--      missed, and no user id leaves the function.
--   3. It is `security invoker`, not definer, and EXECUTE is revoked from
--      public, anon and authenticated and granted to service_role alone, so a
--      browser cannot reach it even holding the public anon key.
--   4. p_user_id is never client-supplied: getMyPastPaperPerformance() takes
--      no argument and passes the id getCurrentUserId() got from Clerk.
--
-- MEASURED against the live database on 2026-09-19: 42 sections (3 Math, 23
-- Reading, 16 Writing) holding 571 questions (174 / 240 / 157), and 95 answer
-- rows across 14 students. The bank halves are counted here too rather than
-- written into the page, because the next import moves them.
create or replace function public.past_paper_performance(p_user_id text)
returns table (
  subject          text,
  bank_questions   integer,
  bank_sections    integer,
  answered         integer,
  correct          integer,
  sections_worked  integer,
  last_answered_at timestamptz
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  -- How much of the printed bank there is to work, per subject. LEFT JOIN, so
  -- a section that has been created but has no questions imported yet still
  -- counts as a section and contributes no questions - the honest reading, and
  -- the same one listPastPaperSections gives a part-imported section.
  with bank as (
    select s.subject,
           count(q.id)::int          as bank_questions,
           count(distinct s.id)::int as bank_sections
      from public.past_paper_sections s
      left join public.past_paper_questions q on q.section_id = s.id
     group by s.subject
  ),
  -- ...and how much of it THIS student has worked. CLAUDE.md non-negotiable
  -- #3: the filter is on the attempts table itself, which carries user_id on
  -- the row.
  mine as (
    select s.subject,
           count(*)::int                                      as answered,
           (count(*) filter (where a.is_correct is true))::int as correct,
           count(distinct s.id)::int                           as sections_worked,
           max(a.answered_at)                                  as last_answered_at
      from public.past_paper_attempts a
      join public.past_paper_questions q on q.id = a.question_id
      join public.past_paper_sections  s on s.id = q.section_id
     where a.user_id = p_user_id
     group by s.subject
  )
  -- Every subject the bank has, whether or not this student has opened it, so
  -- the page can say "0 of 157 answered" for Writing rather than leave the
  -- subject out and let a student think it does not exist.
  select b.subject,
         b.bank_questions,
         b.bank_sections,
         coalesce(m.answered, 0),
         coalesce(m.correct, 0),
         coalesce(m.sections_worked, 0),
         m.last_answered_at
    from bank b
    left join mine m on m.subject = b.subject;
$$;

revoke all on function public.past_paper_performance(text) from public, anon, authenticated;
grant execute on function public.past_paper_performance(text) to service_role;

comment on function public.past_paper_performance(text) is
  'One row per past-paper subject for one student: how big that half of the printed bank is, how much of it they have answered, and how much of that they got right. Counts by the same rule src/lib/past-papers.ts uses for the catalogue cards - one attempt row is one answered question, is_correct true is a right one - so the two screens cannot disagree. Filtered by p_user_id, which the server passes from Clerk.';

-- ON MIGRATION HISTORY. Never diff these filenames against
-- supabase_migrations.schema_migrations: the applied version ids are
-- timestamps Supabase generated at apply time and do not match the numbers in
-- these filenames. Check the OBJECT instead. After applying this file:
--
--   select to_regprocedure('public.past_paper_performance(text)') is not null;
--
-- ...and it must not be executable by anon:
--
--   select has_function_privilege('anon', 'public.past_paper_performance(text)', 'EXECUTE');
--
-- UNTIL IT IS APPLIED, nothing breaks: getMyPastPaperPerformance() reads
-- PostgREST's PGRST202 ("function not found"), writes one warning naming this
-- file, and the Performance screen renders without the past-paper block rather
-- than failing. The same thing readSectionRows already does for a missing
-- reading_passage_types column.
