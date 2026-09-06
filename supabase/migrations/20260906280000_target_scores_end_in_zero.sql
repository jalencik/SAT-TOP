-- A target score has to be a score that exists.
--
-- Each SAT section is scored 200-800 in steps of ten, so a total is always a
-- multiple of ten by construction. There is no such score as 1523.
--
-- TargetScoreCard's input carries step={10}, which has never done anything:
-- the form is noValidate (deliberately - see that file's comment about the
-- browser silently refusing to submit and making the card look broken), and
-- noValidate switches off every native constraint including step. The card
-- checked the 400-1600 range by hand and nothing checked the step, so any
-- number in range saved.
--
-- Two students had one when this was written:
--
--   1236  and  1523
--
-- Rounded to the nearest ten (1240 and 1520) rather than cleared. The student
-- picked a goal; the nearest real score is what they meant, and wiping it
-- would silently delete something they set on purpose.
update public.profiles
   set target_score = round(target_score / 10.0) * 10,
       updated_at = now()
 where target_score is not null
   and target_score % 10 <> 0;

-- Belt to the application's braces. setTargetScore is a server action and
-- therefore a public HTTP endpoint, so the card's validation is what a student
-- sees and this is what is actually true. 1523 reached the database through
-- exactly the gap between those two things.
alter table public.profiles
  drop constraint if exists profiles_target_score_step;

alter table public.profiles
  add constraint profiles_target_score_step
  check (target_score is null or target_score % 10 = 0);
