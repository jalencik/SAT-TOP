-- One module per slot in a mock.
--
-- mock_modules is keyed in the application by the tuple
-- (mock_id, section, module_no, variant) - that is the "slot" a module fills:
-- Math, module 2, the harder variant, of this particular mock. Two places read
-- it that way and BOTH end in .single():
--
--   src/lib/mock-session.ts  startOrResumeSession  - finds the first module
--   src/lib/mock-session.ts  the adaptive routing  - finds the next one
--
-- .single() is answered with an error by PostgREST when the filter matches
-- more than one row. So a duplicate slot does not degrade the mock, it breaks
-- it outright: every student who tries to start or advance through that mock
-- gets an error, and there is no self-heal path - unlike mock_sessions and
-- practice_sessions, which do have their equivalent partial unique indexes.
-- One bad row, and one whole exam is unusable for everybody until a human
-- notices.
--
-- Nothing prevented it. scripts/generate-mock.ts writes these rows, and
-- re-running a generator, patching a mock by hand, or fixing content with SQL
-- are all ordinary operations that could insert a second row for a slot that
-- already has one.
--
-- Checked before writing this: the live table has 30 modules and zero
-- duplicate tuples. This is closing the door before it is used, not after.

create unique index if not exists mock_modules_one_per_slot
  on public.mock_modules (mock_id, section, module_no, variant);
