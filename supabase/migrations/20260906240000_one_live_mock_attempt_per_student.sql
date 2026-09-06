-- One live attempt per student, per mock.
--
-- WHAT COULD HAPPEN. startOrResumeSession() reads "does this student already
-- have an in_progress session for this mock?", and if not, inserts one. Two
-- taps on Start that land inside the same round trip both read "no" and both
-- insert. Nothing said no.
--
-- WHY IT IS WORSE THAN A SPARE ROW. The two halves of the app then disagree
-- about which attempt is the real one:
--
--   startOrResumeSession picks .order("id").limit(1) - the lower uuid.
--   listMocks (mock-session.ts) walks the student's sessions and keeps the
--   last in_progress one it happens to see.
--
-- uuids are random, so those are two independent coin flips. A student can
-- answer a full module inside one attempt, press Start again from the mocks
-- list, and be handed the OTHER one: an empty Module 1, with the work they
-- just did nowhere on screen and no way to reach it. Their answers are not
-- lost - they are in a session the UI will not open.
--
-- Unlike the vocabulary duplicates in 20260906230000, this one has not
-- happened yet: the live table has 9 in_progress sessions and zero duplicate
-- (user_id, mock_id) pairs. It is being closed before 300 students arrive,
-- not after - a double-tap on a slow phone is exactly what a first-time user
-- does when a button does not visibly react.
--
-- WHY A CONSTRAINT AND NOT A DISABLED BUTTON. Same reason as the vocabulary
-- one: two taps are two HTTP requests and neither has committed when the
-- other reads. Disabling the button after the first tap does not help the
-- request already in flight, and does nothing for a second tab, a retry after
-- a timeout, or a browser that replays the action.

-- Partial on 'in_progress'. A student must be able to finish a mock and sit
-- it again, so only LIVE attempts are the ones that must be unique - the
-- submitted and expired history is untouched and stays as many rows as it
-- needs to be.
create unique index if not exists mock_sessions_one_live_attempt_per_student
  on public.mock_sessions (user_id, mock_id)
  where status = 'in_progress';
