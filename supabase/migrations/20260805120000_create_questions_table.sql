-- Phase 1: normalized question bank.
-- One shape for all 3,290 questions, regardless of source format.
-- See CLAUDE.md "Data rules" - there is no "legacy format" outside this migration.

create table if not exists public.questions (
  id              text primary key,                 -- existing uId from questions.db
  section         text not null check (section in ('math', 'rw')),
  domain          text not null,
  skill           text not null,
  difficulty      text not null check (difficulty in ('E', 'M', 'H')),
  question_type   text not null check (question_type in ('mcq', 'spr')),
  stimulus_html   text,                              -- passage, for reading questions only
  stem_html       text not null,
  choices         jsonb,                             -- [{label:'A', html:'...'}, ...], null for spr
  correct_answer  text not null,
  rationale_html  text not null,
  source          text not null check (source in ('qbank', 'legacy'))
);

create index if not exists questions_section_idx    on public.questions (section);
create index if not exists questions_domain_idx     on public.questions (domain);
create index if not exists questions_skill_idx      on public.questions (skill);
create index if not exists questions_difficulty_idx on public.questions (difficulty);
