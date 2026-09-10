-- A READING PASSAGE SAYS WHAT KIND OF PASSAGE IT IS.
--
-- The owner: "you are gonna add one more filter, it is gonna be for reading
-- section... there is specifically gonna be 5 types man, Literature, History,
-- Social Science, Science, and Paired passages and you are gonna divide the
-- passages into those categories... the more categories student chooses the
-- narrower it is gonna get".
--
-- A SET, NOT A BUCKET, and that is the whole reason "the more categories the
-- narrower" is achievable at all. A printed SAT Reading Test is one Literature
-- passage, one or two History / Social Science, two Science - and exactly ONE
-- of those is a PAIRED set. "Paired" is not a sixth genre competing with the
-- other four; it is a property the Lincoln-Douglas debates have on top of being
-- History, and the teixobactin articles have on top of being Science. Model it
-- as one exclusive column and a student who ticks Science and Paired gets an
-- empty screen, because no row could ever be both. So: text[], and a passage
-- stores ARRAY['history','paired'].
--
-- NULL MEANS NOBODY HAS SAID, AND THAT IS A REAL STATE.
-- scripts/classify-reading-passages.ts refuses to guess: a passage it cannot
-- place confidently comes out unclassified and is REPORTED rather than forced
-- into a bucket. The column is therefore nullable on purpose, the app renders
-- no type chip for such a row, and the filter hides it the moment any type is
-- ticked rather than letting it masquerade as whichever one the student
-- chose. An empty array would say "we looked and it is none of the five",
-- which is not a thing anybody has established about any row here.
--
-- MATH AND WRITING SECTIONS KEEP IT NULL TOO. They have no passage to classify.
-- The column lives on past_paper_sections rather than on a Reading-only table
-- because a Reading passage IS a section here - one 'rw' section is one
-- passage, with its 10-11 questions - and inventing a second table to hold two
-- columns about rows that already exist is a join the catalogue would then pay
-- for on every visit.
--
-- WHERE THE VALUE CAME FROM IS STORED BESIDE IT.
-- reading_passage_types_source records who decided, and _set_at when. This is
-- not bookkeeping for its own sake: the first pass is a SCRIPT reading the
-- passage's own introductory italic line and its text, and the owner is going
-- to correct some of them by hand. Six months from now the only question that
-- matters about a wrong chip is "did a person put that there, or did the
-- classifier?", and without this column there is no way to answer it - and no
-- way to re-run the classifier over its own output without silently
-- overwriting a human correction. classify-reading-passages.ts leaves any row
-- whose source is not its own alone.
--
-- APPLIED BY HAND BY THE OWNER, and the app does not wait for it: until this
-- runs, src/lib/past-papers.ts catches PostgREST's 42703 (undefined column),
-- re-reads the sections without it, and every Reading passage simply reports no
-- type. The filter then offers "All types" and nothing else, and the rest of
-- the catalogue is untouched. Nothing 500s.

alter table public.past_paper_sections
  add column if not exists reading_passage_types text[],
  add column if not exists reading_passage_types_source text,
  add column if not exists reading_passage_types_set_at timestamptz;

-- THE FIVE, AND NOTHING ELSE, EVER.
--
-- <@ is array containment: every element of the stored array must be one of
-- these five. A typo'd 'social science' (space, not underscore) would otherwise
-- store fine, match no filter chip, and make a passage silently unreachable -
-- the exact failure that is invisible on screen and impossible to explain.
--
-- Empty arrays are refused as well. Null is how "nobody has classified this"
-- is written; an empty array is a second way to write almost the same thing,
-- and two ways to say one thing is how one of them stops being handled.
--
-- src/lib/past-papers.ts filters unrecognised values on the way OUT too. That
-- is deliberate belt-and-braces: this constraint is the guarantee, and that
-- filter is what keeps a chip off the screen if this constraint is ever
-- dropped.
alter table public.past_paper_sections
  drop constraint if exists past_paper_sections_reading_types_known;

alter table public.past_paper_sections
  add constraint past_paper_sections_reading_types_known
  check (
    reading_passage_types is null
    or (
      cardinality(reading_passage_types) > 0
      and reading_passage_types <@ array[
        'literature',
        'history',
        'social_science',
        'science',
        'paired'
      ]::text[]
    )
  );

-- A TYPE WITHOUT A PROVENANCE IS NOT A TYPE.
--
-- The two travel together or not at all. A row carrying types but no source is
-- a value nobody can account for, and that is precisely the state this column
-- exists to prevent - it would be indistinguishable from a hand edit made in
-- the Supabase table editor at 2am.
alter table public.past_paper_sections
  drop constraint if exists past_paper_sections_reading_types_have_provenance;

alter table public.past_paper_sections
  add constraint past_paper_sections_reading_types_have_provenance
  check (
    (reading_passage_types is null and reading_passage_types_source is null)
    or (
      reading_passage_types is not null
      and reading_passage_types_source is not null
      and reading_passage_types_set_at is not null
    )
  );

comment on column public.past_paper_sections.reading_passage_types is
  'Reading passage genres: any of literature, history, social_science, science, paired. A passage carries a SET - paired sits on top of a genre. NULL means nobody has classified it; the catalogue shows no chip and the filter hides it once any type is ticked. Always NULL for math and writing sections.';

comment on column public.past_paper_sections.reading_passage_types_source is
  'Who decided: "classify-reading-passages@<ISO date>" for the script, "owner" for a hand correction. The script never overwrites a row it did not write.';

comment on column public.past_paper_sections.reading_passage_types_set_at is
  'When reading_passage_types was last written.';

-- NO BACKFILL IN THIS FILE, AND THAT IS THE POINT.
--
-- Every other past-paper migration that added a column backfilled it in the
-- same transaction, because the value was derivable - the subject column came
-- out of the id slug, once, against ids that already existed. This one is not
-- derivable. It is a judgement about 23 passages of prose, and the owner asked
-- to SEE the proposed classification before any of it is applied:
--
--     npm exec tsx scripts/classify-reading-passages.ts
--
-- prints every passage, the types proposed for it, the evidence for each, and
-- anything it could not place. Nothing is written until that same script is run
-- again with --apply.
