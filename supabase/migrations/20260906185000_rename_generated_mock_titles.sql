-- The five published mock exams were called "Generated Mock 1".."Generated
-- Mock 5" - on the mocks list, on the exam screen, in the "You finished ..."
-- line after 2h14m of testing, and in the aria-label a screen reader reads on
-- every Start button.
--
-- That name is a build artefact. scripts/generate-mock.ts builds a mock by
-- drawing questions from the bank and titles the row
-- `Generated Mock ${count + 1}` (scripts/generate-mock.ts:140) purely so the
-- operator running the script can tell the rows apart. Nobody renamed them
-- before publishing, so the internal word for "assembled by a script" became
-- the name ~300 students are about to read. "Generated" also quietly tells a
-- student the exam was machine-made, which is the opposite of the claim the
-- product actually makes about it.
--
-- "Practice Test N" is what College Board's own Bluebook calls these, so it is
-- the name a student has already met, and it does not stutter against the card
-- that carries it: /app/mocks prints a "MOCK EXAM" eyebrow directly above the
-- title, which is where the word "mock" belongs.
--
-- Matched on the exact old title rather than on kind='generated' or on
-- created_at order, so:
--   * running this twice changes nothing the second time,
--   * a mock an admin has ALREADY renamed by hand is left alone,
--   * a sixth mock generated after this migration is not silently renamed
--     behind the operator's back.
--
-- Verified against production before writing (SELECT id, title, kind, status
-- FROM mocks): exactly five rows, all kind='generated', all status='published',
-- titled "Generated Mock 1" through "Generated Mock 5" in created_at order.
--
-- THIS DOES NOT FIX THE SOURCE. generate-mock.ts still names the next mock
-- "Generated Mock 6". That one-line change belongs in the script, not in a
-- migration that can only rename what already exists.
--
-- Nothing in the app reads a mock by title - mock_sessions joins on mock_id
-- (src/lib/mock-session.ts), and src/app/app/mocks/page.tsx renders
-- `mock.title` as opaque text - so renaming is display-only and cannot orphan
-- an in-progress attempt.

update public.mocks set title = 'Practice Test 1' where title = 'Generated Mock 1';
update public.mocks set title = 'Practice Test 2' where title = 'Generated Mock 2';
update public.mocks set title = 'Practice Test 3' where title = 'Generated Mock 3';
update public.mocks set title = 'Practice Test 4' where title = 'Generated Mock 4';
update public.mocks set title = 'Practice Test 5' where title = 'Generated Mock 5';
