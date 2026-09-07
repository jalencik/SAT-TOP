-- A PICK IS NOT A CHECK, AND ONLY A CHECK MAY REVEAL THE ANSWER.
--
-- Past Papers saves an answer the instant it is given (CLAUDE.md
-- non-negotiable #5), so tapping an option writes selected_choice AND
-- is_correct. Pressing "Check" is a separate, deliberate act: it is what asks
-- to be told whether the answer was right, and it is the only thing that may
-- disclose the correct option and the official rationale.
--
-- The server could not tell those two apart. Both produced the same row, so
-- resuming a section read is_correct = true and restored the question as
-- "solved, revealed, locked". A student who worked the passage the way the
-- printed paper is meant to be worked - mark every question, check them at the
-- end - came back the next day to find the answers already given to them for
-- every question they happened to get right. That is the same disclosure the
-- owner objected to in the live session ("it should be concealed"); the fix
-- then covered the live path and left the resume path reading a column that
-- could not carry the distinction.
--
-- checked_at is written ONLY on the reveal paths - Check, and the grid-in
-- flush that records an answer without revealing it writes nothing here. NULL
-- means "answered but never checked", which resumes with the answer restored
-- and the explanation still closed.
--
-- Nullable with no backfill, deliberately. Every existing row is genuinely
-- ambiguous: it may or may not have been checked, and inventing a value would
-- either re-create the leak or wrongly re-open a question the student
-- finished. NULL resumes them all as "answered, not revealed", which is the
-- safe direction - a student can press Check again and lose nothing.
alter table public.past_paper_attempts
  add column if not exists checked_at timestamptz;

comment on column public.past_paper_attempts.checked_at is
  'When the student pressed Check on this question. NULL means they answered but never asked to be told - resume must NOT reveal the answer or the rationale.';
