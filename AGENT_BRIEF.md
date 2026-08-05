# Your assignment: Phase 7 continuation — 2-3 more past-paper sittings

## Context (read this first)

SAT TOP is a Digital SAT practice platform for Uzbek students. Read `CLAUDE.md` now.

**You are in an isolated git worktree**, branch `phase7-past-papers-data-2`, created
from `development` at commit `90fcc0d`. This already includes: the question bank
(Phase 1), the landing page (Phase 4), vocabulary + video courses (Phase 6/8), and the
first past-paper pilot (Phase 7, January 2017 USA Math — 58 questions, already merged
and verified). **Other sessions may be working in parallel** in sibling folders — do not
touch sibling folders, never touch `development` directly, only push to
`origin phase7-past-papers-data-2`.

## Your goal

The pilot proved the pipeline works. Now extend it: import 2-3 more sittings' Math
sections, toward the master plan's "ship 3-4 tests" target. One sitting at a time —
verify each before starting the next.

## The source file

`C:\Users\user\Desktop\SAT TOP web application\PAPER SAT FILES @DSATuz.pdf` — 586 MB,
3,935 pages, 46 complete paper SATs 2017-2020. Read pages 1-15 for the index of all 46
sittings and their page ranges. **Known index error:** entry 33 (Dec 2019 USA,
pp. 2740-2936) overlaps entry 34 (Dec 2019 INT, pp. 2837-2926) — correct the boundary if
you touch that range.

The schema already exists (`past_papers`, `past_paper_sections`,
`past_paper_questions` — see `supabase/migrations/20260805210000_create_past_paper_tables.sql`).
Reuse `scripts/import-past-papers.ts` and `scripts/verify-past-papers.ts` as your
starting point — the previous session's version (which you already have, merged in)
converted math notation to native MathML/SVG directly rather than extracting base64
images, which worked well and matches CLAUDE.md's "Math renders as native MathML" rule
better than image extraction would. Keep that approach.

## Do this, one sitting at a time

For each new sitting:
1. Pick the next one in chronological order (or ask which one, if unsure) — check
   `SELECT id FROM public.past_papers` first so you don't redo January 2017 USA.
2. Extract that sitting's Math section into the same shape.
3. Run `npm run verify-past-papers` — must exit clean.
4. Print and personally read 5 of the new questions: does the question make sense, is
   the marked answer actually correct, does the rationale match. **Show your work** —
   don't just say "verified," show the actual question/answer/rationale you checked.
5. Only then move to the next sitting.

## Rules
- Do not build any screen. This is still data-only work.
- Do not leave base64 image data in the database.
- Do not touch English/Reading & Writing sections yet — Math only, matching the
  existing pattern (converting R&W passages to digital single-question format would be
  authoring new questions, not converting existing ones, per CLAUDE.md's data rules).
- Change at most 2 files per response; run typecheck/lint/build after every step.

## When you think you're done — run this self-review before saying so

```
This phase is finished. Act as a reviewer who did not write this script
and is looking for reasons to reject the data it produced.

1. Run typecheck, lint, build and verify-past-papers. Paste all output.
2. Print 5 full extracted questions from EACH new sitting (stem, choices,
   correct answer, rationale). For each: does it make sense, is the marked
   answer actually correct, does the rationale match the question?
3. Query for any row with an empty stem, empty rationale, or empty
   correct_answer. There should be zero.
4. Query for any base64 data still left in the database. There should
   be zero.
5. Name the two most likely ways this extraction is subtly wrong for
   questions you didn't manually check.

Do not fix anything yet unless it's a one-line bug. If the data itself
is wrong, report it and stop - do not guess at a correction.
```

## When you're done
Push: `git push -u origin phase7-past-papers-data-2`. **Do not merge into `development`
yourself, and do not delete or `git worktree remove` this folder yourself** — tell the
user (or the orchestrating session) it's ready, and let that happen from the main repo
folder after review.
