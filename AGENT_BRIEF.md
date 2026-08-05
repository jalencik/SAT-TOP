# Your assignment: Phase 2 — The Practice Engine

## Context (read this first)

SAT TOP is a Digital SAT practice platform for Uzbek students aged 13-18, mostly on
phones on slow mobile connections. Read `CLAUDE.md` in this folder now — it is the
constitution for every change in this repo and it is short on purpose.

**You are in an isolated git worktree**, not the main project folder. This folder
(`SAT-TOP-Phase2-PracticeEngine`) is checked out on its own branch, `phase2-practice-engine`,
created from `development` at commit `c70bb3c`. Phase 1 (the question bank) is already
done: 3,287 questions live in Supabase `public.questions`, images extracted, `npm run
verify-bank` passes clean. You do not need to touch that.

**Three other Claude Code sessions are working in parallel** in sibling folders on their
own branches (Phase 4 landing page, Phase 5 mocks data layer, Phase 6-8 vocabulary/video/
past-papers). This is deliberate, not an accident — do not be alarmed if you notice their
folders on the Desktop. **Stay inside this folder and this branch.** Never `cd` into a
sibling folder, never touch `development` directly, never push anywhere except
`origin phase2-practice-engine`. A prior session on this project once had two Claude
instances silently overwrite each other's uncommitted work in the same folder — worktrees
exist specifically to prevent that from happening again. Commit and push often (every
green validation loop) so your progress is never only local.

## Your goal

A student signs in, picks Math or Reading & Writing, filters by topic, answers questions,
and sees the official explanation. This is the product — everything else in the roadmap
supports this one screen. Budget: two to three weeks of steady work, one step at a time.

**Follow CLAUDE.md's non-negotiable #1 literally: change at most 2 files per response.**
Do not build multiple steps below in one shot. Run the validation loop
(`npm run typecheck && npm run lint && npm run build`) after every step and paste the
real output before saying anything is done. Commit after every green loop.

## Build in this order

### Step 1 — Sign-in
Add Clerk authentication. Google sign-in first and most prominent, email + password below
it as a smaller secondary option. Protect every route under `/app` except the landing
page. After signing in, send the user to `/app`. Use the dark theme design tokens from
CLAUDE.md — no gradients.
Test: sign in with Google, sign out, sign in again. Open `/app` in a private window while
signed out — it must redirect away.

### Step 2 — The shell
Left sidebar + content area.
- PRACTICE: Question Bank, Mocks, Past Papers, Vocabulary
- PROGRESS: Saved, Mistakes
- SETTINGS: Report a bug, Contact support
- Bottom: student's name and avatar
Under 768px, the sidebar becomes a bottom bar with 4 items: Practice, Mocks, Saved,
Profile.
**Items for sections not built yet must be visibly marked "Coming soon" and must not be
clickable.** Mocks, Past Papers, and Vocabulary are being built by other sessions right
now — leave them as "Coming soon" for now; someone will flip a single line to activate
each one later. Do not build dead buttons.

### Step 3 — Choosing a section
At `/app/question-bank`, two large cards: Math and Reading & Writing. Each shows the real
question count from the database — never hardcoded.

### Step 4 — The filter tree
After choosing a section, show its domains as collapsible rows. Expanding a domain lists
its skills, each with a checkbox and the real question count (query `public.questions`
grouped by `domain`/`skill`). Also filter by difficulty (Easy/Medium/Hard) and status
(Unanswered/Correct/Incorrect/Marked for review).
Show "X of Y solved" per skill with a percentage, colored: 0-32% red, 33-64% orange,
65-85% yellow, 86-100% green. **Hide the percentage when a skill has fewer than 10
questions** (e.g. "Evaluating statistical claims" has 11, "Cross-Text Connections" has
only 2 — a percentage on 2 questions is meaningless).
"Start" button fixed bottom-right shows the count the current filter selects. "Clear all"
bottom-left. Both ≥44px tall.

### Step 5 — The question screen (the biggest step — split into two requests)

**First request:**
- Layout R&W: passage left, question+choices right, split down the middle. Mobile:
  passage on top, question below, one scrolling column.
- Layout Math: question on top, choices below, single column.
- Every question shows: number/total, Mark for review, the stem rendered as HTML with
  native MathML (no MathJax, no KaTeX), choices A-D as ≥44px tap targets, Previous/Check/Next.
- After Check: correct choice turns green, wrong pick turns red, and `rationale_html`
  appears below. **Never generate an explanation — always use the stored one.**
- Save every answer to the server the instant it's given.

**Second request:**
- A timer that counts up, with Hide/Show toggle.
- A Save button (adds to the student's saved list).
- An answer eliminator per choice with undo.
- A metadata panel: difficulty, domain, skill, question ID.

**This matters more than it looks like it does:** the answer must be written to the
server the moment the student picks it — not on Next, not on unmount. The mock exam
(being built in parallel right now) reuses this exact autosave mechanism. Get it right
here and nobody has to rebuild it later.

### Step 6 — Saved and Mistakes
`/app/saved` and `/app/mistakes`. Each lists questions with: section badge (Math blue,
R&W yellow), difficulty badge, skill name, attempt count. Filter All/Math/R&W. Remove
control per row. A black button at top: "Practice All Saved Questions (N)" /
"Practice All Mistakes (N)" opens the question screen filtered to that exact set.

### Step 7 — Silently collect answer statistics
Every answer records which choice was picked. Add an endpoint returning, per question,
the percentage who chose each option. **Do NOT display these anywhere yet** — that's
Phase 3. Collecting now matters because you can never retroactively gather data from
students who already answered.

## Data reference

The `public.questions` table (already populated, see the migration in
`supabase/migrations/`):
`id, section('math'|'rw'), domain, skill, difficulty('E'|'M'|'H'), question_type('mcq'|'spr'),
stimulus_html, stem_html, choices(jsonb: [{label,html}]), correct_answer, rationale_html, source`

You will need new tables for user state (answers, saves, mistakes) — write a new
migration under `supabase/migrations/` (never edit `20260805120000_create_questions_table.sql`,
it already ran). Every read of user data must filter by the signed-in user's id — no
exceptions (CLAUDE.md non-negotiable #3).

## Done when
- [ ] Google sign-in works; signed-out visitors can't reach `/app`
- [ ] Sidebar works; every unbuilt item is "Coming soon" and not clickable
- [ ] Domain/skill counts come from the database, never hardcoded
- [ ] A MathML question renders correctly with no extra library
- [ ] A question with an image loads it from Supabase Storage
- [ ] Answering, then refreshing, keeps the answer
- [ ] The official explanation appears after Check on 10/10 questions tested
- [ ] Saved and Mistakes both work; their Practice All buttons work
- [ ] The whole flow works on your own phone, on mobile data
- [ ] `npm run typecheck && npm run lint && npm run build` all pass, output pasted
- [ ] `npm run verify-bank` still passes (you haven't touched question data)

## When you think you're done — run this self-review before saying so

Paste this to yourself and act on it honestly. Do not fix anything it finds in the same
pass — report first, let a human choose what to fix, exactly like CLAUDE.md's validation
loop:

```
This phase is finished. Act as a reviewer who did not write this code
and is looking for reasons to reject it.

1. Run typecheck, lint, build and verify-bank. Paste all output.
2. List every button, link and form added in this phase. For each, say
   whether it actually does something or is currently dead.
3. Find every place a student could lose typed input by refreshing,
   going back, or switching tabs.
4. Find every clickable element smaller than 44x44 pixels.
5. Find every hardcoded number, date or statistic in the UI.
6. Name the three most likely ways this phase breaks in production.
7. Tell me one thing you would remove to make this simpler.

Do not fix anything yet. Just report. I will choose what to fix.
```

Only after that report is clean (or its findings are fixed and re-checked) is this phase
actually done — not before.

## When you're done

Push your branch: `git push -u origin phase2-practice-engine`. **Do not merge into
`development` yourself, and do not delete or `git worktree remove` this folder yourself**
— tell the user (or the orchestrating session) it's ready, and let that happen from the
main repo folder after review. This branch will very likely merge first among the four,
since Mocks/Vocabulary/AI all build on the question screen and autosave you're building
here.
