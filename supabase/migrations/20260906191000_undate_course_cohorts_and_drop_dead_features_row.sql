-- Two site_content rows, both of which were telling students things that were
-- not true on 2026-09-06.
--
-- ---------------------------------------------------------------------------
-- 1. THE COURSES ROW SOLD TWO SITTINGS THAT DO NOT EXIST
-- ---------------------------------------------------------------------------
-- The Pricing block on the homepage - one of four links in the public header,
-- and therefore on the highest-traffic page this product has - offered:
--
--   "SAT August Intensive / 60-Day SAT Preparation Program
--    Designed for students aiming for the August SAT exam."      550,000 UZS
--   "SAT September Intensive / 90-Day SAT Preparation Program
--    Perfect for students targeting the September SAT exam."     850,000 UZS
--
-- Checked against sat_exam_dates, which is the table /sat-imtihon-sanalari
-- renders: the only August sitting was 2026-08-22, fifteen days before this
-- migration, and there is NO September sitting at all. The next three are
-- 2026-10-03, 2026-11-07 and 2026-12-05. So two of the three paid offers on
-- that page could not be delivered as described, and the 90-day one named a
-- month that never had an exam in it.
--
-- Nobody typed anything wrong. The copy simply outlived the date it named,
-- which is what any hand-typed exam month does. So the fix is not to type in
-- "October" and wait for the same failure in four weeks:
--
--   * The TITLE loses the month. A cohort is named by its length, which does
--     not change, instead of by a sitting, which does.
--   * The SUMMARY is no longer stored copy at all. src/lib/site-content.ts
--     (applyCourseSittings) regenerates it on every render from sat_exam_dates,
--     naming the first CONFIRMED sitting at least `programDays` away - today
--     that is November 7 for the 60-day cohort and December 5 for the 90-day
--     one. The text below is only what shows if the calendar is unreachable,
--     and it names no date, because a sentence without a date beats a date
--     that is wrong. tests/truth.test.ts sweeps a year of start dates and
--     fails if any cohort ever advertises a sitting that has already passed.
--   * programDays is written explicitly so the rule does not depend on parsing
--     the subtitle, though it falls back to that if an admin adds a cohort
--     through the admin screen, which has no field for it.
--
-- The ids change with the titles ("sat-august-intensive" would have been a
-- month name preserved in the one place nobody thinks to re-read). Nothing
-- joins on them: they are React keys and nothing else - src/lib/courses.ts is
-- a different table entirely, and the enrol button builds its Telegram message
-- from the TITLE (src/components/landing/Courses.tsx).
--
-- Everything else in each course - highlights, requirements, goal, both
-- prices, the untouched Pre-SAT Math course - is carried through byte for
-- byte. This rewrites two of the three items and only the fields named above.

update public.site_content
set data = jsonb_set(
      data,
      '{items}',
      (
        select jsonb_agg(
                 case
                   when item->>'id' = 'sat-august-intensive' then
                     item
                       || jsonb_build_object(
                            'id', 'sat-intensive-60-day',
                            'title', 'SAT Intensive — 2 Months',
                            'summary', 'Designed for students preparing for their next SAT sitting.',
                            'programDays', 60
                          )
                   when item->>'id' = 'sat-september-intensive' then
                     item
                       || jsonb_build_object(
                            'id', 'sat-intensive-90-day',
                            'title', 'SAT Intensive — 3 Months',
                            'summary', 'Designed for students preparing for their next SAT sitting.',
                            'programDays', 90
                          )
                   else item
                 end
                 order by ordinality
               )
        from jsonb_array_elements(data->'items') with ordinality as t(item, ordinality)
      )
    ),
    updated_at = now()
where section = 'courses'
  -- Idempotent, and it leaves alone a row an admin has already rewritten by
  -- hand: if neither old id is present there is nothing here to fix.
  and data->'items' @> '[{"id": "sat-august-intensive"}]'::jsonb;

-- ---------------------------------------------------------------------------
-- 2. THE FEATURES ROW WAS DEAD DATA THAT STILL READ AS LIVE
-- ---------------------------------------------------------------------------
-- The homepage feature grid is hardcoded in src/components/landing/Features.tsx
-- - "admins should not touch features section, features should stay inherent
-- in the website" (the owner's own words). site-content-admin.ts has no
-- saveFeaturesSection and the admin screen has no editor for it, so this row
-- has been unreachable and unwritable for a while.
--
-- What it still held, verbatim, was the state of the product BEFORE several
-- features shipped:
--
--   "Real exam-style mocks"      status: soon   -- five mocks are published
--   "Built-in Desmos calculator" status: soon   -- DesmosCalculator ships
--   "Courses and feedback"       status: live   -- "courses that match your
--                                                  weak points" and "what to
--                                                  fix before the next mock",
--                                                  neither of which exists
--   "...not flashcard drudgery"  status: live   -- Flashcards is one of the
--                                                  vocabulary section's tabs
--
-- Nothing served any of it, which is precisely why it is dangerous: the next
-- person to open this table has no way to tell the row is dead, and "the
-- database says mocks are coming soon" is a plausible thing to act on. The
-- matching shape has been removed from src/lib/site-content.ts in the same
-- change, so after this there is exactly one place to look for what the
-- feature grid says, and it is the component.
--
-- Deleting rather than updating: an updated row would still be dead data,
-- just fresher. Re-running this is a no-op.

delete from public.site_content where section = 'features';
