-- Phase 7: paper SAT past papers (2017-2020 format), kept separate from the
-- digital public.questions bank. See CLAUDE.md "Data rules" and AGENT_BRIEF.md -
-- the paper SAT is a different exam and must never feed into mock generation
-- or the digital question bank's skill progress.

create table if not exists public.past_papers (
  id      text primary key,                              -- slug, e.g. '2017-01-usa'
  year    integer not null check (year between 2017 and 2020),
  month   integer not null check (month between 1 and 12),
  region  text not null check (region in ('USA', 'INT', 'other')),
  title   text not null                                   -- display label, e.g. 'January 2017 USA'
);

create table if not exists public.past_paper_sections (
  id                text primary key,                     -- slug, e.g. '2017-01-usa-math'
  past_paper_id     text not null references public.past_papers (id),
  section           text not null check (section in ('math', 'rw')),
  source_page_start integer not null,                      -- page range in the source PDF, for traceability
  source_page_end   integer not null
);

create table if not exists public.past_paper_questions (
  id              text primary key,                        -- slug, e.g. '2017-01-usa-math-001'
  section_id      text not null references public.past_paper_sections (id),
  position        integer not null,                         -- order within the section
  stem_html       text not null,
  choices         jsonb,                                    -- [{label:'A', html:'...'}, ...], null for grid-in
  correct_answer  text not null,
  rationale_html  text not null
);

create index if not exists past_papers_year_month_idx        on public.past_papers (year, month);
create index if not exists past_paper_sections_paper_idx      on public.past_paper_sections (past_paper_id);
create index if not exists past_paper_questions_section_idx   on public.past_paper_questions (section_id);
create unique index if not exists past_paper_questions_position_idx
  on public.past_paper_questions (section_id, position);
