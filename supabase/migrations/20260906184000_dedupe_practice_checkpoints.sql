-- One checkpoint per practice session, and the ones already written twice
-- (or six times) taken back out.
--
-- WHAT WAS WRONG. The Performance page ADDS checkpoint rows up
-- (src/app/app/performance/page.tsx sums questions_answered and correct_count
-- across every row), so a duplicated row is a student being shown work they
-- never did. Measured on the live table on 2026-09-06:
--
--   6 byte-identical rows for ONE ten-question session
--   (session_id 6c72bfa9-bc63-43ee-af71-ecfa55e66e65,
--    user_id user_3IuINjdyr8LE9PF9Y1PLWOBA2vd), created between
--   11:38:00.248Z and 11:38:12.624Z, each questions_answered = 10,
--   correct_count = 7, identical domain_breakdown.
--
--   That student's Performance page totalled 60 questions for a session of 10.
--   Table-wide: 10 rows, 5 distinct (user_id, session_id) pairs, 0 rows with a
--   null session_id.
--
-- A client-side guard was added afterwards (finishingRef in
-- QuestionScreen.tsx) and it stops the double-tap that caused these. It is not
-- enough on its own: a ref lives in one tab's memory, Restart on the summary
-- clears it (handleRestart), a second tab never sees it at all, and none of
-- that touches the rows already in the table. The rule belongs here.

-- Keep the EARLIEST row per (user_id, session_id) and delete the rest.
-- Earliest rather than "the fullest" because in the one real case every
-- duplicate is identical, and a rule that does not depend on comparing
-- payloads is the one that stays predictable. (id) breaks a tie on identical
-- created_at so the choice is deterministic if two ever share a timestamp.
--
-- Rows with a null session_id are left alone: there are none today, and
-- without a session there is nothing to say two such rows are the same batch.
delete from public.practice_checkpoints c
 where c.session_id is not null
   and exists (
     select 1
       from public.practice_checkpoints keep
      where keep.user_id = c.user_id
        and keep.session_id = c.session_id
        and (keep.created_at, keep.id) < (c.created_at, c.id)
   );

-- Expected on the live database at the time of writing: 10 rows before,
-- 5 deleted, 5 after.

-- And make a second one impossible. PARTIAL, because session_id is nullable
-- and Postgres treats every NULL as distinct - an unfiltered unique index on
-- (user_id, session_id) would happily allow unlimited sessionless duplicates,
-- which is exactly the thing this index exists to make impossible.
--
-- recordCheckpoint (src/lib/performance.ts) now looks for this session's
-- existing row and UPDATES it rather than inserting a second, so this index is
-- the backstop for the case application code cannot win: two tabs finishing
-- the same run at the same instant. The loser gets a 23505, which that
-- function reads as "the row I wanted is already there" - the same pattern
-- practice_sessions_one_active_idx and createPracticeSession already use.
create unique index if not exists practice_checkpoints_one_per_session_idx
  on public.practice_checkpoints (user_id, session_id)
  where session_id is not null;
