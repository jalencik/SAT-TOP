-- ONE WAY TO COUNT A PAST PAPER, AND ONLY ONE.
--
-- 20260919120000 moved the Performance screen's past-paper numbers into SQL
-- and wrote the counting rule down beside them: ONE ATTEMPT ROW IS ONE
-- ANSWERED QUESTION (never filtered by checked_at - marking a whole passage
-- and checking it at the end is how a printed paper is meant to be worked),
-- and IS_CORRECT TRUE IS ONE RIGHT ANSWER.
--
-- It left the Past Papers catalogue counting the same rows in TypeScript, in
-- readMyPastPaperResults, and repeated the rule in a comment instead of in one
-- place. Two screens adding one set of rows up two different ways is worse
-- than one screen showing nothing: a student who reads 12 of 31 on one page
-- and 13 of 31 on the other cannot tell which is lying, and the only way that
-- stops being possible is for there to be ONE expression of the rule that both
-- screens read.
--
-- So the rule moves here, once, and past_paper_performance is rebuilt on top
-- of it: the Performance screen's per-subject numbers are now literally the
-- catalogue's per-section numbers added up. They cannot disagree, because
-- disagreeing would mean a sum differing from its own terms.
--
-- AND THE CATALOGUE STOPS SHIPPING ROWS TO COUNT THEM. Both of its attempt
-- reads paged the table: one for the signed-in student's answers, and one -
-- the taker count - for EVERY student's. 95 rows today, one round trip each,
-- but that read grows with every answer every student gives and it was the
-- fastest-growing read on the screen. Both are aggregates now: at most one row
-- per section, whatever the table holds.

-- THIS STUDENT'S OWN WORK, PER SECTION. The single definition.
--
-- CLAUDE.md non-negotiable #3: past_paper_attempts is the only user-owned
-- table here and the filter is on its own row. past_paper_questions holds no
-- user data - it is the bank. p_user_id is never client-supplied; the server
-- passes the id Clerk gave it.
create or replace function public.past_paper_section_results(p_user_id text)
returns table (
  section_id       text,
  answered         integer,
  correct          integer,
  last_answered_at timestamptz
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select q.section_id,
         count(*)::int                                      as answered,
         (count(*) filter (where a.is_correct is true))::int as correct,
         max(a.answered_at)                                 as last_answered_at
    from public.past_paper_attempts a
    join public.past_paper_questions q on q.id = a.question_id
   where a.user_id = p_user_id
   group by q.section_id;
$$;

revoke all on function public.past_paper_section_results(text) from public, anon, authenticated;
grant execute on function public.past_paper_section_results(text) to service_role;

comment on function public.past_paper_section_results(text) is
  'The one definition of how a past-paper section is counted for one student: one attempt row is one answered question, is_correct true is one right answer, checked_at is never consulted. The Past Papers catalogue reads this per section and public.past_paper_performance sums it per subject, so the two screens cannot disagree. Filtered by p_user_id, which the server passes from Clerk.';

-- HOW MANY STUDENTS HAVE OPENED EACH SECTION.
--
-- The one number on a Past Papers card that is not the signed-in student's
-- own - "how many students have taken that" is by definition about other
-- people's rows - and the way it obeys CLAUDE.md non-negotiable #3 is by
-- reading no work at all. It touches user_id, because telling two students
-- apart is the entire job, and it never touches is_correct, selected_choice,
-- answered_at or checked_at. What leaves the database is a section id and a
-- number: there is no column in the result for an identity to travel in.
--
-- It replaces a read that pulled every student's attempt rows into the app to
-- count distinct user ids in JavaScript. That was already safe - nothing was
-- returned but counts - but it carried every student's identity through the
-- Node process to do it, and it grew with the table. Counting distinct ids
-- inside Postgres means the ids never leave it.
create or replace function public.past_paper_section_takers()
returns table (
  section_id text,
  takers     integer
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select q.section_id,
         count(distinct a.user_id)::int as takers
    from public.past_paper_attempts a
    join public.past_paper_questions q on q.id = a.question_id
   group by q.section_id;
$$;

revoke all on function public.past_paper_section_takers() from public, anon, authenticated;
grant execute on function public.past_paper_section_takers() to service_role;

comment on function public.past_paper_section_takers() is
  'How many distinct students have answered anything in each past-paper section. An aggregate over every student by design - it is the "Taken by N students" line - and it reads no marks and no answers, and returns no user id. Service role only.';

-- THE PERFORMANCE SCREEN, NOW MADE OF THE CATALOGUE'S OWN NUMBERS.
--
-- Same signature, same columns, same result - what changes is where the
-- counting happens. `mine` used to run its own count over past_paper_attempts;
-- it now sums past_paper_section_results, the function the catalogue reads.
-- There is one place left where "one attempt row is one answered question" is
-- written down, and both screens are downstream of it.
--
-- sections_worked is count(*) over sections that returned a row, which is the
-- same set as the old count(distinct s.id) over attempt rows: a section
-- appears in past_paper_section_results exactly when this student has at least
-- one attempt in it. last_answered_at is the max of the per-section maxima,
-- which is the max. Both were checked against the live data before this
-- replaced the old body.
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
  -- a section that exists with no questions imported yet still counts as a
  -- section and contributes no questions.
  with bank as (
    select s.subject,
           count(q.id)::int          as bank_questions,
           count(distinct s.id)::int as bank_sections
      from public.past_paper_sections s
      left join public.past_paper_questions q on q.section_id = s.id
     group by s.subject
  ),
  mine as (
    select s.subject,
           sum(r.answered)::int    as answered,
           sum(r.correct)::int     as correct,
           count(*)::int           as sections_worked,
           max(r.last_answered_at) as last_answered_at
      from public.past_paper_section_results(p_user_id) r
      join public.past_paper_sections s on s.id = r.section_id
     group by s.subject
  )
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
  'One row per past-paper subject for one student, summed from public.past_paper_section_results - the same per-section numbers the Past Papers catalogue draws on its cards - so the two screens count one set of rows one way. Filtered by p_user_id, which the server passes from Clerk.';

-- AFTER APPLYING, check the objects rather than the filename:
--
--   select to_regprocedure('public.past_paper_section_results(text)') is not null;
--   select to_regprocedure('public.past_paper_section_takers()') is not null;
--   select has_function_privilege('anon', 'public.past_paper_section_results(text)', 'EXECUTE');
--   select has_function_privilege('anon', 'public.past_paper_section_takers()', 'EXECUTE');
--
-- ...and that the sum still equals the terms, for every student at once:
--
--   select count(*) from (
--     select a.user_id from public.past_paper_attempts a group by a.user_id
--   ) u where (select coalesce(sum(answered), 0) from public.past_paper_performance(u.user_id))
--         <> (select coalesce(sum(answered), 0) from public.past_paper_section_results(u.user_id));
--
-- UNTIL IT IS APPLIED nothing breaks: src/lib/past-papers.ts reads PostgREST's
-- PGRST202 ("function not found") on either aggregate and falls back to the
-- paged read it used before, which counts by this same rule. The Performance
-- block hides itself, exactly as it already did.
