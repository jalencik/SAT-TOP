-- Three things the Past Papers screen and the figure toggle need, which no
-- existing table can hold.
--
-- 1. PAST PAPER ANNOTATIONS.
-- The Past Papers runner has cross-out, focus mode and reporting, but not
-- highlighting - and it could not have it. question_annotations.question_id is
-- a foreign key to public.questions, while past-paper questions live in
-- past_paper_questions. Pointing the existing toolbar at that table would have
-- rendered a highlighter whose every save failed a foreign-key check: visibly
-- working, silently losing the student's notes.
--
-- This mirrors question_annotations deliberately rather than generalising it.
-- Generalising would mean dropping that foreign key and losing the guarantee
-- that a highlight points at a question that exists, which is the constraint
-- doing the most work in the original design. Two narrow tables with real
-- foreign keys beat one wide table with none.
--
-- Everything 20260806201000 says about HOW a highlight is addressed applies
-- unchanged: character offsets into the plain text of a block, never a DOM
-- path, with quoted_text verified on load so a corrected question drops a
-- highlight rather than silently moving it onto the wrong words. Colour and
-- underline_style match 20260810... 's three pens and four underline values,
-- constrained in the database because a server action is a public endpoint.
--
-- 'stimulus' is kept in the target check even though past_paper_questions has
-- no stimulus column today: the digital bank grew one after the fact, and
-- leaving room costs nothing.

create table if not exists public.past_paper_annotations (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null,
  question_id     text not null references public.past_paper_questions(id) on delete cascade,
  target          text not null check (target in ('stimulus', 'stem')),
  start_offset    integer not null check (start_offset >= 0),
  end_offset      integer not null,
  quoted_text     text not null,
  note            text,
  colour          text not null default 'yellow' check (colour in ('yellow', 'blue', 'pink')),
  underline_style text not null default 'none' check (underline_style in ('none', 'solid', 'dashed', 'dotted')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- A zero-length or reversed highlight is a bug, not data.
  check (end_offset > start_offset)
);

-- Every read is "this student's highlights on this question", never one
-- without the other (CLAUDE.md non-negotiable #3).
create index if not exists past_paper_annotations_user_question_idx
  on public.past_paper_annotations (user_id, question_id);

-- 2. STUDENT-REPORTED PAST PAPER SCORES.
-- The spec asks for a "Score:" input a student fills in once they have sat a
-- paper, and for the card to show an average that updates as more students
-- report one.
--
-- One row per student per paper, so a second submission corrects the first
-- rather than skewing the average - a student who mistypes 1200 as 12000 must
-- be able to fix it, and without the unique constraint their typo would sit in
-- the mean forever. Range is the real SAT composite scale; enforced here
-- because the input is a public endpoint.
--
-- Deliberately NOT derived from past_paper_attempts. These papers are the
-- pre-2016 paper SAT with its own scoring, students often sit them offline on
-- paper, and a score they report is a fact about their sitting, not something
-- this app computed.

create table if not exists public.past_paper_scores (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null,
  past_paper_id text not null references public.past_papers(id) on delete cascade,
  score         integer not null check (score between 400 and 1600),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, past_paper_id)
);

create index if not exists past_paper_scores_paper_idx
  on public.past_paper_scores (past_paper_id);

-- 3. THE DARK-FIGURES PREFERENCE.
-- The owner's binding decision was to enlarge figures, keep each on a white
-- card, and add a student-facing toggle - explicitly NOT automatic inversion,
-- because inverting silently changes colours on scatterplots and shaded
-- regions where colour carries meaning.
--
-- A column rather than localStorage because the preference has to follow the
-- student between their phone and a school computer. Default 'light' keeps
-- every existing row on today's behaviour.

alter table public.profiles
  add column if not exists figure_theme text not null default 'light'
    check (figure_theme in ('light', 'dark'));

comment on column public.profiles.figure_theme is
  'Student preference for question figures: light keeps the white card, dark inverts it. Not automatic - the owner ruled out silent inversion.';
