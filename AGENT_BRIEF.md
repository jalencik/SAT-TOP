# Your assignment: Phase 7 — Past Papers data pipeline

## Context (read this first)

SAT TOP is a Digital SAT practice platform for Uzbek students. Read `CLAUDE.md` in this
folder now.

**You are in an isolated git worktree**, branch `phase7-past-papers-data`, created from
`development`. Phase 1 (question bank) is done: 3,287 questions in Supabase
`public.questions`. **Three other Claude Code sessions are working in parallel** in
sibling folders (Phase 2 practice engine, Phase 4 landing, Phase 5 mocks, Phase 6-8
vocabulary/video) — do not touch sibling folders, never touch `development` directly,
only push to `origin phase7-past-papers-data`.

**This phase is data work, not UI work** — same spirit as Phase 1. No screen exists at
the end and that's correct. You will write a migration, a script, and a verify script,
exactly like Phase 1's pattern. Your work here is almost entirely new files (new
migration, new scripts), so it should merge with near-zero conflict against the other
three sessions.

## The source file

`C:\Users\user\Desktop\SAT TOP web application\PAPER SAT FILES @DSATuz.pdf` — 586 MB,
3,935 pages. It holds **46 complete paper SATs, 2017-2020** (test + answer key +
explanations + scoring curve, indexed by sitting). Read the absolute path above directly
— it is gitignored (`*.pdf` in `.gitignore`) and deliberately not duplicated into this
worktree; don't copy it in.

It has an extractable text layer (not a scan) — but math equations render as images and
vanish in text extraction, reading passages are two-column with whitespace noise, and
scoring-curve pages are images with no text at all. **Known index error:** entry 33
(Dec 2019 USA, pp. 2740-2936) overlaps entry 34 (Dec 2019 INT, pp. 2837-2926) — correct
the boundary when you slice it.

Two companion files also exist in the parent folder if useful:
`All SAT 2021 Writing & Language Tests (Mr.Abdulshafi).pdf` (18 MB) and
`All SAT 2022 English Tests' Answer Key (Mr. Abdulshafi).pdf` (4.3 MB).

## Why this comes as its own track

The paper SAT is a **different exam** — a 25-minute no-calculator Math section that no
longer exists, and Reading passages of 500-750 words carrying 10-11 questions each, vs
the digital exam's short standalone stimuli. Serve paper content **as paper content**, in
its own section, never mixed into the digital `public.questions` bank or into mock
generation. Do not convert English passages into digital-style single-question stimuli —
that's authoring hundreds of new questions, not converting existing ones, and the
official explanations won't transfer.

## Scope for this session — start small, prove the pipeline

The master plan says "ship 3-4 tests, then stop and see if anyone opens them." Go
smaller still for a first pass: **get ONE complete sitting's Math section fully
extracted, imported, and verified before attempting a second.** This proves the whole
pipeline (PDF → structured rows → Supabase → verify script) on real data before you sink
hours into 45 more tests nobody has looked at yet. If that works cleanly and you have
time left, do 2-3 more Math sittings, then only then consider a Reading & Writing sitting
(served as whole passage + 10-11 questions, in original form, not split).

## Do this

**Step 1 — Read the index.** Read pages 1-15 or so of the PDF to get the full table
listing all 46 sittings and their page ranges (test, answer key, explanations, scoring
curve for each).

**Step 2 — Migration.** New file under `supabase/migrations/` (never edit
`20260805120000_create_questions_table.sql` — it already ran):
```
past_papers            id, year, month, region ('USA'|'INT'|other), title
past_paper_sections    id, past_paper_id, section ('math'|'rw'), source_page_start, source_page_end
past_paper_questions   id, section_id, position, stem_html, choices(jsonb), correct_answer, rationale_html
```
Add whatever indexes make sense for browsing by year/month.

**Step 3 — Extraction script.** `scripts/import-past-papers.ts`. For the one pilot
sitting: read the relevant page range, extract each Math question's stem, choices,
correct answer and rationale into the shape above. Math equations that only exist as
images in the PDF should be captured as images the same way Phase 1 handled it (extract
to Supabase Storage, reference by URL) — do not leave embedded binary in the database.
Print a summary: sittings processed, questions extracted, images extracted, anything that
failed and why. **If a question's answer can't be determined cleanly, skip it and report
it — do not guess.**

**Step 4 — Verify script.** `scripts/verify-past-papers.ts`, same shape as
`scripts/verify-bank.ts`: checks every row has a non-empty stem, rationale, correct
answer, and that every image URL resolves (no 404s). Exit 1 if problems found.

**Step 5 — Look at what you extracted.** Print 5 full questions with your own eyes:
does the question make sense, is the marked answer actually correct, does the
explanation match. This is not optional — a silently mis-extracted answer key means a
student rehearses a wrong answer before a real exam.

## Done when
- [ ] One complete sitting's Math section is in `past_paper_questions`
- [ ] The verify script exits clean for that sitting
- [ ] No base64 image data left in the database — everything is a Storage URL
- [ ] You've read 5 extracted questions yourself and found no wrong answers
- [ ] `npm run typecheck && npm run lint && npm run build` all pass, output pasted
- [ ] The entry 33/34 boundary note is documented in a code comment if you touch that
      range

## Do not
- Do not attempt all 46 tests in one session. One sitting, verified, first.
- Do not convert Reading passages into single-question digital-style stimuli.
- Do not build any screen. That's a later phase, once the data exists.
- Do not leave any base64 image in the database.

## When you think you're done — run this self-review before saying so

This is data work, not UI work, so review it like Phase 1 was reviewed — adversarially,
against the actual database, not by reasoning about the code:

```
This phase is finished. Act as a reviewer who did not write this script
and is looking for reasons to reject the data it produced.

1. Run typecheck, lint, build and verify-past-papers. Paste all output.
2. Print 5 full extracted questions (stem, choices, correct answer,
   rationale). For each: does it make sense, is the marked answer
   actually correct, does the rationale match the question?
3. Query for any row with an empty stem, empty rationale, or empty
   correct_answer. There should be zero.
4. Query for any base64 data still left in the database. There should
   be zero - everything is a Storage URL.
5. Confirm the entry 33/34 page-boundary fix, if you touched that range.
6. Name the two most likely ways this extraction is subtly wrong for
   questions you didn't manually check.

Do not fix anything yet unless it's a one-line bug. If the data itself
is wrong, report it and stop - do not guess at a correction.
```

## When you're done
Push: `git push -u origin phase7-past-papers-data`. **Do not merge into `development`
yourself, and do not delete or `git worktree remove` this folder yourself** — tell the
user (or the orchestrating session) it's ready, and let that happen from the main repo
folder after review.
