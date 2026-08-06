# Your assignment: Phase 9 (AI "explain more simply") + Phase 10 (Bluebook annotation layer)

## Context (read this first)

SAT TOP is a Digital SAT practice platform for Uzbek students. **Read `CLAUDE.md` now**,
then read `SAT-TOP-BUILD-SPEC-v2.md` sections on Phase 9 and Phase 10 in full.

**Note a real inconsistency in that spec, found while writing this brief and not yet
resolved:** the stack table (around "AI | Groq") labels this feature "Phase 8 only,"
while the phase-by-phase roadmap list labels it "Phase 9." Phase 8 is unambiguously
"Video courses" elsewhere in the same document, so treat "Phase 9" as correct - but
mention this to the user rather than silently trusting either number.

**You are in an isolated git worktree**, branch `phase9-10-ai-bluebook`, cut from
`development` at commit `4b84959` - after Phase 2, Phase 5, and Phase 3's stat display
have all merged. Other sessions may be working in sibling folders: **do not touch
sibling folders, never commit to `development`, only push to
`origin phase9-10-ai-bluebook`.**

Run `npm install` first. `.env.local` is already here - never commit it, never print its
contents, never paste a key into any file under `src/`.

Both phases touch the same file (`src/components/practice/QuestionBody.tsx`, the shared
renderer used by both practice mode and the mock exam - see its own header comment for
why it's shared). Building them together in one worktree avoids the merge conflict this
would otherwise cause if split across two parallel agents.

---

## Phase 9 — "Explain more simply"

### What it's actually for

**100% of questions already have an official `rationale_html`.** This feature is not
"ask an AI to solve the SAT question" - it is "ask an AI to rewrite the existing,
correct rationale in simpler words," for a student who read the official explanation and
still didn't follow it. Grounding every request in the real rationale is what makes this
affordable and low-risk. Do not build a version that lets Groq answer from scratch.

### Hard constraints from the spec

- Provider: **Groq** free tier. Real limits: 30 req/min, 6,000 tokens/min, 14,400
  req/day account-wide. The spec's own math says this supports roughly 2 concurrent
  students - build for that ceiling, not for scale, and fail gracefully (a clear "try
  again in a moment," never a crash) when Groq's own rate limit is hit.
- **Capped at 3 requests per student per day.** Track this server-side
  (a new table, or a counter column - your call, but it must not be client-enforced
  only, since a client-side cap is not a cap).
- **Cached.** A "simpler explanation" of a given question's rationale is the same text
  regardless of who asks. Cache per `question_id` (not per student) so the first student
  to ask pays the Groq call and every later student on the same question gets the cached
  row - this is what makes "capped 3/day" and "30 req/min" survive real usage. Store the
  cached explanation in the database, not in memory (a dev-server restart must not
  silently lose every cached explanation).
- The Groq API key is a secret. It belongs in `.env.local` only, read via
  `process.env` in a server-only file (see `src/lib/email.ts` for the established pattern
  of a server-only integration file in this codebase), never sent to the browser.

### Where it lives in the UI

A button on the question screen (practice mode only - **never in the mock exam**, where
outside help of any kind would compromise the score). Reasonable placement: near
"Explanation" in `QuestionScreen.tsx`, visible only after the student has checked their
answer, matching how the official explanation itself only appears then.

### Verify by using it, not by reading it

- [ ] Ask for a simplified explanation on a real question, confirm it is grounded in
      that question's actual rationale (not generic test-prep advice)
- [ ] Ask a 4th time in one day as the same student - confirm the cap actually blocks it,
      with a clear message, not a silent failure
- [ ] Ask for the same question as a different student after another student already
      triggered a generation - confirm it comes back instantly from cache, not a second
      Groq call (check your Groq dashboard usage or log the cache hit/miss)
- [ ] Simulate/force a Groq error (bad key, or throttle by hand) and confirm the UI
      degrades to a clear message instead of an unhandled error

---

## Phase 10 — Bluebook annotation layer

Highlighting, notes, and a draggable divider, matching the real Digital SAT app's
interaction model on Reading & Writing questions (the split passage/question layout).

### Highlighting
- A student selects text in the passage or the question stem and can mark it
  highlighted. Persist it (new table, keyed by student + question + the highlighted
  range) so it survives a reload - an SAT student re-reading a passage on Monday should
  see Friday's highlights.
- Reasonable minimum: one highlight color. The real Bluebook supports exactly one, so
  matching that is not under-building.

### Notes
- Attach a short note to a highlight (or to the question generally - your call, but
  justify it). Persisted the same way.

### Draggable divider
- The R&W split view is currently a fixed `md:w-1/2` / `md:w-1/2` column split in
  `QuestionBody.tsx`. Make the boundary between the passage and the question draggable,
  matching Bluebook. Does not need to persist between questions - resetting to 50/50 on
  a new question is fine and matches the real app.

### Rules specific to this phase
- **The exam's `QuestionBody` usage must not gain any of this.** Highlighting your own
  notes into a *timed exam* is a real Bluebook feature too, technically - but that is a
  separate, higher-stakes scope (must never affect the exam's `expiresAt`/scoring, and
  the exam's `RenderableQuestion` type deliberately carries less data than practice's).
  **Build this for practice mode only in this pass.** Note in your final report that
  extending it to the exam screen is explicitly out of scope here, not forgotten.
- Reuse the existing `beforeStem` / `stemAside` / `children` slots on `QuestionBody`
  where they fit rather than restructuring the component; add new slots the same way
  the Phase 3 `communityStats` prop was added, if you need one it doesn't have.
- Highlighting and selecting text inside HTML rendered via `dangerouslySetInnerHTML`
  (the passage/stem markup, which may contain native MathML) is the genuinely hard part
  of this phase. Read how `stimulusHtml`/`stemHtml` are rendered in `QuestionBody.tsx`
  before designing your approach, and test specifically with a passage that contains
  inline MathML or a table - a naive `Range`-based highlight implementation often breaks
  on non-text-node content.

### Verify by using it, not by reading it
- [ ] Highlight text in a passage, reload the page, confirm the highlight is still there
- [ ] Add a note, reload, confirm it persists
- [ ] Drag the divider, confirm both panes resize together and neither becomes
      unusably narrow
- [ ] Try highlighting across a MathML equation or a table inside the passage without it
      breaking the layout or throwing a console error
- [ ] Confirm none of this appears anywhere in the mock exam screen

---

## Traps that have already bitten this codebase
- Supabase silently truncates unbounded `.select()` at ~1000 rows. Use
  `src/lib/supabase/fetch-all.ts` for anything that could exceed that.
- A `"use server"` file may only export async functions - see
  `src/lib/support-topics.ts` for the standard workaround if you need a plain constant
  alongside server actions.
- `npm run dev` caches its module graph. After adding a new file, a running dev server
  can report "Module not found" for a file that exists - restart it before trusting
  that error.
- Every server action reachable from a client component is a public endpoint. Re-check
  the signed-in user's identity inside the action itself (via `getCurrentUserId()`),
  never rely on a page-level guard alone.

## When you think you're done - run this self-review before saying so

```
This work is finished. Act as a reviewer who did not write it and is
looking for reasons to reject it.

1. Run typecheck, lint and build. Paste all output.
2. Demonstrate every checkbox above with what you actually did and saw in
   a browser - not what the code intends to do.
3. Show the Groq API key is not reachable from the browser (check the
   client bundle, not just "I put it in .env.local").
4. Show the 3/day cap is enforced server-side, not just hidden by a
   disabled button.
5. Confirm the mock exam screen has zero AI or annotation code paths -
   grep for it, don't just remember not adding it.
6. Name the two weakest parts of what you built and why.

Report problems rather than papering over them.
```

## When you're done
Push: `git push -u origin phase9-10-ai-bluebook`. **Do not merge into `development`
yourself and do not remove this worktree** - report that it is ready and let that happen
from the main repo folder after review.
