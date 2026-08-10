-- Closes a real bug: reaching 3 focus-mode strikes during a mock only ever
-- set local React state (never a server write), so a page reload or the
-- normal "Resume" flow fully undid the termination while time remained -
-- the module was still "in_progress" server-side the whole time. Fixing
-- this reuses the exact same finalize-and-route pipeline a timeout already
-- goes through (finalizeCurrentModule in src/lib/mock-session.ts), which
-- needs a third ended_by value alongside the existing 'student'/'timeout'
-- to record why. CLAUDE.md non-negotiable #2: this is a NEW file: the
-- already-applied 20260806100000_create_mock_session_modules.sql (which
-- defined the original 2-value check) is not edited.
alter table public.mock_session_modules
  drop constraint if exists mock_session_modules_ended_by_check;

alter table public.mock_session_modules
  add constraint mock_session_modules_ended_by_check
    check (ended_by in ('student', 'timeout', 'violation'));
