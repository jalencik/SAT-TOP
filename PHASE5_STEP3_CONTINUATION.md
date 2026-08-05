# Phase 5 status — what's done, what's blocked, and why

This worktree completed **Steps 1-2 only** of the 6-step Phase 5 spec (tables +
generator). That is the entire scope this worktree can safely complete — Steps 3-6 all
depend on Phase 2's question-rendering component and autosave mechanism, which did not
exist yet when this work was done. Building them here would mean writing a second,
throwaway question renderer, guaranteeing rework and directly contradicting the plan's
own instruction: *"reuses Phase 2's exact renderer... nothing new is drawn on screen."*

## Done, verified against live data
- [x] Migration: `mocks`, `mock_modules`, `mock_questions`, `mock_sessions`, `mock_answers`
- [x] `scripts/generate-mock.ts` — builds one blueprint-faithful adaptive mock per run
- [x] `scripts/verify-mocks.ts` — structural checker
- [x] **5 generated mocks exist, 735 question links, zero reuse across mocks, zero
      dangling references** (`npm run verify-mocks` exits clean)

That satisfies exactly one of Phase 5's eight done-when items: *"At least 5 generated
mocks exist with no repeated questions between them."*

## Blocked — do not attempt until Phase 2 (`phase2-practice-engine`) has merged into `development`

**Step 3 — exam session runtime.** Needs Phase 2's question component to reuse, and its
established "write every answer to the server the instant it's picked" pattern. Requires:
- Server-owned timer (`started_at`/`expires_at` on `mock_sessions`, client only displays
  a countdown, never decides expiry)
- Autosave to `mock_answers` on every pick
- Resume: reopening restores exact question, real remaining time, every answer given
- Auto-submit when `expires_at` passes, even if the student isn't connected — this needs
  a mechanism that doesn't depend on the client (e.g. check-and-expire on every read of a
  session, or a scheduled job)
- Adaptive routing: score Module 1 server-side on submit, route to hard or easy Module 2
- UI: countdown, question navigator, mark-for-review, review screen before final submit

**Step 4 — results screen.** Needs a completed session to exist (depends on Step 3).
Raw score per section, an ESTIMATED scaled score (always labelled as an estimate — never
use the 2017-2020 paper scoring curves, they don't convert to digital scores), breakdown
by domain/skill, every question reviewed with the official explanation, a button to add
missed questions to Mistakes.

**Step 5 — admin manual mock entry.** The spec requires "a review screen where the admin
sees each question rendered exactly as a student will see it" — that's Phase 2's
renderer again. Also needs some notion of admin access control that doesn't exist yet.

**Step 6 — AI-assisted entry.** Explicitly "optional, much later" per the spec itself —
correctly not attempted.

## Remaining done-when items (all blocked on the above)
- [ ] Timer keeps running correctly after a page refresh
- [ ] Closing the browser mid-module and reopening restores the exact state
- [ ] Airplane mode on/off mid-exam does not lose an answer
- [ ] Module auto-submits when time expires even with the tab closed
- [ ] Module 2 difficulty demonstrably changes based on Module 1 performance
- [ ] The scaled score is labelled as an estimate everywhere it appears
- [ ] A complete mock has been taken end to end on a phone, on mobile data

## When Phase 2 merges
Open a **new** worktree/branch (e.g. `phase5-exam-session`) off the updated
`development`, and pick up exactly at Step 3 above.
