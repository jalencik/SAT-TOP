-- WRITING AND LANGUAGE ARRIVES, AND 'rw' STOPS BEING ONE THING.
--
-- past_paper_sections.section has only ever been 'math' or 'rw', and until now
-- 'rw' meant Reading and nothing else: 23 sections, every one a Reading
-- passage. The whole surface was built on that. src/lib/past-papers.ts says so
-- out loud - "'rw' is Reading only here" - and the catalogue page has a test
-- forbidding the word "English" precisely to keep one word for one thing.
--
-- The 2017-2020 paper SAT is four tests though, and Reading and Writing and
-- Language are two different ones. They are printed separately, timed
-- separately and keyed separately:
--
--     Reading               65 min / 52 questions / 5 passages
--     Writing and Language  35 min / 44 questions / 4 passages
--
-- So sixteen Writing passages landing in 'rw' would make four separate things
-- wrong on screen at once, none of them loudly. A Writing passage would be
-- labelled "Reading". It would be timed against the 65-minute Reading clock,
-- which the app divides by question count, so an 11-question Writing passage
-- would claim 14 minutes instead of 9. It would be chained behind that
-- sitting's five Reading passages as "Passage 6 of 9" - a test nobody ever
-- sat. And "the paper's other subject" would point a Reading passage at
-- Writing instead of at Math.
--
-- STORED, NOT DERIVED FROM THE ID. The app deliberately refuses to read
-- meaning out of these slugs - see the unitIndex note in past-papers.ts, "not
-- from parsing the id slug" - because a slug is a key, and the next import is
-- free to shape it differently. The single place the slug is read is the
-- backfill below, which runs once, against ids that already exist and will not
-- change.
--
-- 'section' is left exactly as it is. It is the vocabulary the digital exam
-- uses for this half of the test, other code reads it, and widening an enum
-- that is already correct at its own level of detail would buy nothing.

alter table public.past_paper_sections
  add column if not exists subject text;

update public.past_paper_sections
   set subject = case
                   when section = 'math'      then 'math'
                   when id like '%-writing-%' then 'writing'
                   else 'reading'
                 end
 where subject is null;

alter table public.past_paper_sections
  alter column subject set not null;

-- The two columns describe one thing at two resolutions, so they are not
-- allowed to drift apart: 'math' on one is 'math' on the other, and 'rw' is
-- Reading or Writing and nothing else. Without this a later import could set
-- section='math', subject='reading' and every screen would disagree with
-- itself.
alter table public.past_paper_sections
  drop constraint if exists past_paper_sections_subject_check;

alter table public.past_paper_sections
  add constraint past_paper_sections_subject_check
  check (
    (section = 'math' and subject = 'math')
    or (section = 'rw' and subject in ('reading', 'writing'))
  );

-- Every read that matters now asks for one paper's sections of one subject in
-- printed order: the catalogue's unit numbering, the previous/next passage
-- chain, and the jump to the same sitting's other subject.
create index if not exists past_paper_sections_subject_idx
  on public.past_paper_sections (past_paper_id, subject, source_page_start);
