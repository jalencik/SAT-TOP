-- Phase 10: Bluebook annotation layer - highlights and their notes.
--
-- One row per highlight. A note is a column on the highlight rather than its
-- own table: in the real Bluebook a note is always anchored to highlighted
-- text, and a note with no text under it is just "Mark for review", which
-- this app already has.
--
-- How a highlight is addressed (the part that matters):
--
--   target        which block it is in - the passage ('stimulus') or the
--                 question ('stem'). Two separate blocks of HTML, so two
--                 separate offset spaces.
--   start_offset  character offsets into the PLAIN TEXT of that block, taken
--   end_offset    by walking its text nodes in document order. Not a DOM path
--                 and not an HTML byte offset: the question HTML contains
--                 native MathML, tables and inline SVG, and any addressing
--                 scheme that names elements breaks the moment the renderer
--                 changes. Text offsets survive that.
--   quoted_text   the exact text those offsets covered when it was saved.
--                 Verified on load: if the question's HTML is ever corrected
--                 the offsets drift, and a highlight silently sitting on the
--                 WRONG words is worse than one that quietly disappears. A
--                 mismatch drops the highlight instead of misplacing it.
--
-- Practice mode only in this pass. The mock exam never reads this table.

create table if not exists public.question_annotations (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  question_id  text not null references public.questions(id),
  target       text not null check (target in ('stimulus', 'stem')),
  start_offset integer not null check (start_offset >= 0),
  end_offset   integer not null,
  quoted_text  text not null,
  note         text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- A zero-length or reversed highlight is a bug, not data.
  check (end_offset > start_offset)
);

-- Every read is "this student's highlights on this question" - never one
-- without the other (CLAUDE.md non-negotiable #3).
create index if not exists question_annotations_user_question_idx
  on public.question_annotations (user_id, question_id);
