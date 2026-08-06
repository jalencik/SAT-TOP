# Your assignment: Phase 5, Step 3 — the mock exam session runtime

## Context (read this first)

SAT TOP is a Digital SAT practice platform for Uzbek students. **Read `CLAUDE.md` now**,
then read `PHASE5_STEP3_CONTINUATION.md` — it explains exactly why Steps 3-6 were
deliberately left undone and what "done" means.

**You are in an isolated git worktree**, branch `phase5-exam-session`, cut from
`development` at commit `dd36782` — the commit where Phase 2 (the practice engine)
merged. That merge is what unblocks this work. Other sessions may be working in sibling
folders: **do not touch sibling folders, never commit to `development`, only push to
`origin phase5-exam-session`.**

Run `npm install` first. `.env.local` is already in place — never commit it, never print
its contents.

## What already exists (do not rebuild any of this)

Phase 5 Steps 1-2 are done and verified:
- Tables `mocks`, `mock_modules`, `mock_questions`, `mock_sessions`, `mock_answers`
- `scripts/generate-mock.ts` and `scripts/verify-mocks.ts`
- **5 generated mocks, 735 question links, zero reuse across mocks.** `npm run verify-mocks`
  exits clean. Do not regenerate mocks.

Phase 2 gives you the pieces you are required to reuse:
- `src/components/practice/QuestionScreen.tsx` — the question renderer, choice handling,
  eliminator, mark-for-review, keyboard shortcuts, native MathML rendering
- `src/lib/practice-session.ts` — `submitAnswer` writes an answer the instant it is
  picked. **This is the autosave pattern the spec requires you to reuse.**
- `src/components/practice/SessionSummary.tsx` — the end-of-set results screen, a good
  starting point for the Step 4 results screen
- `src/lib/supabase/fetch-all.ts` — **use this for any full-table query.** Supabase
  silently truncates unbounded selects at ~1000 rows; this has already caused one real
  bug in this codebase.

## Your goal: Step 3 only

Build the exam session runtime. Do **not** start Step 4 (results screen) until Step 3
is genuinely working end to end.

Requirements, from the spec:

1. **Server-owned timer.** `started_at` / `expires_at` live on `mock_sessions`. The
   client only renders a countdown from server values — it must never decide when time
   is up. A student changing their device clock must not gain time.
2. **Autosave every pick** to `mock_answers`, reusing Phase 2's instant-write pattern.
3. **Resume.** Reopening a session restores the exact question, the real remaining time
   computed from the server, and every answer already given.
4. **Auto-submit when `expires_at` passes even if the student is not connected.** This
   cannot depend on the client being open. Check-and-expire on every read of a session
   is the simplest correct approach; say clearly in your final report which approach you
   chose and what happens if the student never reopens the app.
5. **Adaptive routing.** Score Module 1 server-side on submit and route to the hard or
   easy Module 2 accordingly.
6. **UI:** countdown, question navigator, mark-for-review, and a review screen before
   final submit.

## Rules
- Reuse Phase 2's renderer. If you find yourself writing a second question renderer,
  stop — that is the exact mistake this phase was paused to avoid.
- Never edit a migration that has already run. Add a new one.
- Every database read must filter by the signed-in user's id.
- Change at most 2 files per response; run `npm run typecheck && npm run lint && npm run build`
  after each step.
- Mobile-first, 44x44px minimum tap targets, and the app is a single fixed dark theme.

## Verify by using it, not by reading it

The Phase 2 work shipped four bugs that typecheck, lint and build all passed cleanly —
they were only caught by actually driving the app in a browser. Budget real time for
this. Specifically test:

- [ ] Timer keeps running correctly after a page refresh
- [ ] Closing the browser mid-module and reopening restores the exact state
- [ ] Going offline and back online mid-exam does not lose an answer
- [ ] A module auto-submits when time expires with the tab closed
- [ ] Module 2 difficulty demonstrably changes based on Module 1 performance
- [ ] The whole flow works on a phone-sized viewport

## When you think you're done — run this self-review before saying so

```
This step is finished. Act as a reviewer who did not write this code and is
looking for reasons to reject it.

1. Run typecheck, lint, build and verify-mocks. Paste all output.
2. Demonstrate each checkbox above with what you actually did and saw in a
   browser - not what the code intends to do.
3. Can a student gain extra time by changing their device clock, refreshing,
   or opening the session in two tabs? Show why not.
4. Find every query that could return more than 1000 rows and show it paginates.
5. Name the two most likely ways this runtime loses or corrupts a student's
   answer under bad network conditions.

Report problems rather than papering over them.
```

## When you're done
Push: `git push -u origin phase5-exam-session`. **Do not merge into `development`
yourself and do not remove this worktree** — report that it is ready and let that happen
from the main repo folder after review.
