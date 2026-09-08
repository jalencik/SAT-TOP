-- A SCORE, ONCE SHOWN TO A STUDENT, MUST STOP MOVING.
--
-- The mock results screen computes its scaled score with estimateScore(), and
-- one of that function's inputs is question_item_stats - an aggregate over
-- every student on the platform. That aggregate is SUPPOSED to change: it is
-- what makes the estimate self-calibrating, so that a question 80% of students
-- get right is treated as easier than its label claims.
--
-- But the screen recomputed from scratch on every view. So the same finished
-- answer sheet scored 1140 against an early stats table and 1240 once more
-- students had answered the same items. Nothing about the student changed.
-- They open their result a week later and find a different number, with no
-- explanation available to them - and none available to the owner either,
-- because nothing anywhere recorded what they were shown the first time.
--
-- The estimate is therefore computed once and banked here, and every later
-- view reads the banked copy.
--
-- WHY jsonb AND NOT FOUR INTEGER COLUMNS. The results screen shows the section
-- scores, the low/high band, the fitted ability and the calibration counts -
-- the whole ScoreEstimate, not just the headline. Banking only the total would
-- freeze the number at the top of the screen while the section scores beneath
-- it carried on drifting, which is a worse lie than the one being fixed.
--
-- NULLABLE, WITH NO BACKFILL. Attempts finished before this migration have no
-- banked score, and there is no honest value to invent for them: whatever they
-- were shown is not recorded anywhere. They bank whatever they compute on
-- their next view and stop moving from then on. That is strictly better than
-- today and does not pretend to know history it does not have.
--
-- WRITE-ONCE. The application guards the write with `is('score_estimate',
-- null)` so the first banked score wins and no later view can overwrite it.
-- Two tabs opening the results at the same instant may compute two slightly
-- different estimates; exactly one is banked, and both agree from the next
-- read onwards.
alter table public.mock_sessions
  add column if not exists score_estimate jsonb,
  add column if not exists scored_at timestamptz;

comment on column public.mock_sessions.score_estimate is
  'The ScoreEstimate this attempt was FIRST shown, banked so it cannot drift as question_item_stats accumulates. Write-once: never update a row where this is already non-null.';

comment on column public.mock_sessions.scored_at is
  'When score_estimate was banked. Diagnostic only - it is what tells the owner whether a disputed score predates a change to the score model.';
