-- Wave 1: the Bluebook selection toolbar needs two things the original
-- annotation table could not store - what COLOUR a highlight is, and whether
-- the student underlined it.
--
-- This is a NEW migration on purpose. 20260806201000 has already run against
-- the live database, so it is now history and must never be edited
-- (CLAUDE.md non-negotiable #2). Everything that file says about HOW a
-- highlight is addressed - target, start_offset, end_offset and the
-- quoted_text check on load - is unchanged and still the design. This only
-- adds how it LOOKS.
--
--   colour            which of the three highlighter pens the student used.
--                     Exactly three, because the toolbar shows exactly three
--                     swatches: yellow, blue, pink. Constrained in the
--                     database rather than trusted from the browser, because
--                     a server action is a public endpoint - anyone can post
--                     "colour: octarine" to it.
--   underline_style   solid, dashed or dotted, or 'none' for a highlight with
--                     no underline. Four values: the three the toolbar draws
--                     plus the "None" button that clears them.
--
-- Both are NOT NULL with a default, so every highlight already in the table
-- stays valid without a backfill: the rows saved before today were all drawn
-- in yellow with no underline, which is exactly what the defaults say.
--
-- Spelled "colour" to match the rest of this codebase's English. The browser
-- side has to say "color" in CSS; the database does not have to.

alter table public.question_annotations
  add column if not exists colour text not null default 'yellow',
  add column if not exists underline_style text not null default 'none';

-- Added as separate statements rather than inline with the columns so that
-- re-running this file on a database that already has the columns still
-- installs the constraints. `add constraint if not exists` does not exist in
-- Postgres, hence the guard blocks.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'question_annotations_colour_check'
  ) then
    alter table public.question_annotations
      add constraint question_annotations_colour_check
      check (colour in ('yellow', 'blue', 'pink'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'question_annotations_underline_style_check'
  ) then
    alter table public.question_annotations
      add constraint question_annotations_underline_style_check
      check (underline_style in ('none', 'solid', 'dashed', 'dotted'));
  end if;
end $$;

-- Why there is no "overlapping highlights" table, and no parent/child link:
--
-- Painting a second highlight over part of an existing one MERGES them. The
-- two rows become one row spanning both, wearing the colour and underline the
-- student just picked, and any notes they carried are kept and joined. That is
-- done in the app by inserting the merged row and then deleting the rows it
-- swallowed - insert first, so a failure halfway leaves a student with one
-- highlight too many rather than none at all.
--
-- The alternative - keeping both rows and drawing one on top of the other -
-- was rejected because it cannot round-trip. Two overlapping rows redraw as
-- one <mark> nested inside another, and which colour a student sees then
-- depends on which row the database happened to return first. A highlight
-- that comes back a different colour from the one that was saved is the same
-- class of bug as a highlight sitting on the wrong words, and 20260806201000
-- already ruled on that: it must not happen.
--
-- Two highlights that merely TOUCH (one ends exactly where the next begins)
-- are only merged when they are the same colour and the same underline. A
-- student who highlights one word yellow and the next word pink meant two
-- highlights, and gets two.
