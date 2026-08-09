# SAT TOP — Full State Handoff, 2026-08-09 (late)

Written proactively, before hitting a context limit, per the owner's explicit
standing instruction to checkpoint this way. Addressed to a completely fresh
agent with zero prior context — read this whole file before touching
anything. This supersedes `HANDOFF-2026-08-09-PAST-PAPERS-READING.md` (still
present, still has useful archaeology on the 3935-page source PDF, but this
file is the current source of truth for overall project state).

**Current `development` HEAD as of writing: `dae3812`.** Working tree clean.
Nothing pushed to `origin` — everything is local commits, awaiting the
owner's go-ahead to push.

## 1. What this project is

SAT TOP: a Digital SAT practice platform for Uzbek students aged 13-18,
mostly on phones on slow connections. Repo:
`C:\Users\user\Desktop\SAT TOP web application`. Branch: `development` only,
never `main`. The owner cannot read code or debug — every decision optimises
for "one place to look when it breaks." Read `CLAUDE.md` fresh; do not trust
a paraphrase, including this one.

## 2. Overall completion state

**The original two-PDF spec** (`Bluebook style.pdf`, 20 pages — exam-screen
precision; `Changes.pdf`, 44 pages — sitewide product spec) is **~90-95%
done and committed**, verified by two independent fresh re-reads of both
PDFs against real current code (not just trusting old summaries), plus a
genuinely adversarial multi-pass bug hunt that found and fixed real defects
(a double-submit race that could corrupt a saved answer, a Community delete
that didn't actually clear the message body from the database, a
color-only correct/incorrect signal, several more — all committed, all
validated). Two items from that original spec remain genuinely open and
need the owner's input, not more building:
- Community image/file sharing — only ever mentioned in a message the
  system itself flagged as unverified. If the owner wants it, they need to
  ask in an ordinary message.
- Admin mock-upload with AI auto-formatting — owner asked "is this
  possible?" as an open question, never gave a firm input-format spec.

**A large third initiative** consumed most of a subsequent session:
extracting Reading-only content from a 3935-page, 586MB source PDF
(`PAPER SAT FILES @DSATuz.pdf`, sitting in the repo root) into Past Papers.
See §4.

**This current session** is working through a big new batch of live-testing
feedback (§5) plus continuing the Reading-extraction work (§4) in parallel,
across 13 total background agents. None of them have reported back yet as
of this file being written — that's the next thing whoever picks this up
needs to handle. See §6 for exactly what's running and how to process it.

## 3. How this session's work gets verified — the established pattern

No live browser/auth testing is available in this environment (see §7 for
why) — everything is static verification: `npm run build` → `npm run
typecheck` → `npm run lint` (build first, it generates types typecheck
needs), plus `npm run verify-bank` or `verify-past-papers` when the database
is touched. Every real bug found this whole multi-session project has been
found by *reading code carefully*, not by guessing.

**The dominant recurring problem this whole project: `isolation:"worktree"`
frequently checks out a fresh worktree from a stale base** (an old `main`,
or a much-earlier `development` commit) instead of the current tip. This has
happened dozens of times. The mitigation baked into every agent prompt this
session: *"run `git log --oneline -5`, confirm you see [most recent real
commit] near the top; if not, `git reset --hard development` (safe if your
tree is clean) and re-check."* **Never trust an agent's "this file doesn't
exist" or "this feature isn't built" conclusion without independently
verifying the commit its worktree is actually based on.**

**When merging an agent's work**: don't `git merge` its branch blind — that
can silently revert real work that shipped on `development` after the
agent's stale base. Instead: `git diff <agent's base commit> development --
<each file the agent touched>`. Zero output means safe to copy the file
directly. Non-zero output means the file diverged after the agent's base —
read both the intervening development changes AND the agent's diff, and
hand-reconcile so both survive (this session did this successfully many
times — e.g. one agent's Question-Bank-filter rewrite had to be merged by
hand with an existing debounced-server-count feature and a comma-in-skill-
names bug fix that had shipped in between).

## 4. The Past Papers Reading-extraction initiative

### 4a. Source and the 100MB PDF-read limit

The source, `PAPER SAT FILES @DSATuz.pdf`, is 3935 pages / 586MB — **Claude's
`Read` tool refuses it outright** ("PDF file exceeds maximum allowed size for
text extraction (100MB)"), even for a 1-page range; the 100MB cap applies to
the whole file, not the slice requested. Workaround, already proven and
repeatable:

1. Poppler is pre-installed at
   `C:\Users\user\AppData\Local\Microsoft\WinGet\Packages\oschwartz10612.Poppler_Microsoft.Winget.Source_8wekyb3d8bbwe\poppler-25.07.0\Library\bin`
   (`pdfseparate.exe`, `pdfunite.exe`, `pdftotext.exe`, `pdfinfo.exe`).
2. To visually read a page range: `pdfseparate.exe -f <start> -l <end>` into
   single-page files in a scratch dir, then `pdfunite.exe` them into one
   small chunk PDF (well under 100MB) — read normally afterward.
3. `pdftotext.exe -layout` on the WHOLE file produces a ~10.6MB plain-text
   dump in about a minute (no 100MB limit on `.txt`) — used for fast
   structural search before deciding what to `pdfseparate`. Form-feed
   (`\f`) characters separate pages in the output.

### 4b. The document is fully mapped — do not redo this

**`scripts/data/paper-sat-files-toc.json`** has the exact page range for
all **46 real sittings**, January 2017 through December 2020, each
containing Reading Test + Writing and Language Test + Math Test + a real
Answer Key & Explanation section covering all three (confirmed by direct
reading, not assumed) — **real explanations exist in this document**. Read
this JSON file before doing anything else with Past Papers content. It also
flags 3 sittings with known TOC irregularities (a Dec 2019 USA/INT overlap,
an "(INCOMPLETE)" tag on Aug 2020 USA) — deprioritize those until the
straightforward sittings are done.

### 4c. The data model and infra — DONE, committed, validated

No new UI component was needed — `QuestionBody.tsx` (the one shared
question renderer, per CLAUDE.md non-negotiable #8) already draws a
draggable split-pane (passage left, stem+choices right) whenever
`stimulusHtml` is present and `splitResizable` is passed; it was already
built and audited for the digital question bank. Past Papers just needed
wiring:

- Migration `20260809160000_add_stimulus_html_to_past_paper_questions.sql`
  — `past_paper_questions.stimulus_html text` (nullable). **Applied live**
  via Composio (see §8) — confirmed present in the real database.
- `src/lib/past-papers.ts` — `PastPaperQuestion` type + `getSectionQuestions()`
  carry `stimulusHtml`. Also `formatSectionLabel()` fixed to say "Reading"
  not "Reading & Writing" (see below).
- `src/components/practice/PastPaperRunner.tsx` — passes `stimulusHtml`
  through, `splitResizable` now passed to `<QuestionBody>`. Also (later,
  separate commit) gained a real finish/completion screen (raw score,
  per-question green/red grid, back link) mirroring `ExamResults.tsx`.
- `scripts/import-past-papers.ts` — `QuestionInput` gained optional
  `stimulus_html`, written through, included in the existing stray-base64-
  image guard.
- `src/app/globals.css` — new `.prose-question .line-num` class: a quiet
  inline marker matching the source PDF's own margin line numbers
  (transcribed inline in the text at the matching spot — not a floating
  gutter, since HTML reflows and a fixed position doesn't exist).
- **Relabeling fix**: every Past Papers surface called the `rw` section
  "Reading & Writing" — wrong now that only Reading is being imported (the
  paper SAT has Reading and Writing & Language as separate tests; only
  Reading was asked for: *"noone needs old math, only extract readings"*).
  Fixed in `past-papers/page.tsx`, `PastPapersList.tsx`,
  `PastPaperEditor.tsx` (admin), `formatSectionLabel()`. **The underlying DB
  value is still `'rw'`** — only the human-facing label changed.

### 4d. The data model for Reading content specifically

Math was one `past_paper_sections` row per whole Math Test. **Reading is
different: one section row per passage** (pre-existing design decision, see
`past-papers.ts`'s own comment — "the section IS the unit for both
subjects"). A full Reading Test is 5 passages × ~10-11 questions. So one
sitting's Reading content is **5 separate JSON files**,
`scripts/data/<sitting-id>-reading-p1.json` through `-p5.json`, each its
own `past_paper_sections` row with its own `source_page_start`/`_end` for
just that passage. Every question in one file carries the SAME
`stimulus_html` (the passage repeats per question, matching how the digital
bank already handles shared passages — not stored once and joined).

Passage HTML: plain `<p>` tags with `<span class="line-num">N</span>`
inserted at the exact spot matching the source's real margin numbers
(every 5th line, transcribed from the actual source, never invented).

### 4e. Explanation policy — resolved, standing instruction

If a Reading question's explanation in the source is just a bare
answer-letter grid with no real prose, **write one** — referencing the
actual passage and line numbers, step-by-step, correct answer AND why each
wrong choice is wrong, in plain language a ~1200-scoring student reads once
and genuinely understands (the owner's own bar: *"even 1200 SAT guy should
understand and say I notice the pattern, next time I am not going to make a
mistake"*). This is a deliberate, owner-authorized, narrowly-scoped
exception to CLAUDE.md's "AI never replaces official rationales" rule —
scoped ONLY to this content, not a general license elsewhere.

**Do not confuse this with a separate, different PDF** in the repo root:
`All SAT 2021 Writing & Language Tests (Mr.Abdulshafi).pdf`. An earlier
agent this session mistakenly went down a side-path investigating THAT
file, found it has no official explanations anywhere and its content's real
year (2021) fails the database's year-range check (only 2017-2020
allowed), and correctly stopped rather than fabricate/hack around it. That
finding is real but **irrelevant to the main Reading-extraction task** —
the owner's actual, restated instruction is clearly about the 3935-page
`PAPER SAT FILES @DSATuz.pdf`, which DOES have real explanations. Don't
let a fresh agent re-discover this confusion and stall on it again.

### 4f. Currently in flight — 5 worktrees, status as of writing

| Worktree | Sitting | Base commit | Real progress so far |
|---|---|---|---|
| `agent-a1f492ac3308076c4` | Jan 2017 USA (`2017-01-usa`) | `64460b0` | `2017-01-usa-reading-p1.json` written (1 of 5 passages) |
| `agent-a8b1c63450a01a647` | May 2017 USA (`2017-05-usa`) | `64460b0` | `p1.json`, `p2.json` written (2 of 5) |
| `agent-aa1ae23cf9f861d4e` | Mar 2017 USA (`2017-03-usa`) | `64460b0` | nothing written yet as of last check — may still be reading/verifying |
| `agent-a8899157035346698` | Jun 2017 USA (`2017-06-usa`) | `64460b0` | nothing written yet |
| `agent-a85623cac711c1889` | (unclear — dispatched separately, possibly the "English Past Papers gap" agent mentioned in an earlier transcript) | `91a57e9` | nothing written yet |

None of these have sent a completion notification yet. **Do not interrupt
them** unless genuinely stalled (check via `SendMessage` asking for current
`git status`/`git log` in their worktree, same pattern as recovering a
stalled agent elsewhere this session — e.g. one agent stalled mid-turn
waiting on a `verify-bank` "monitor" that doesn't exist for subagents; the
fix was resuming it with an explicit "report your real current state now").
When they do report, follow §3's merge discipline exactly — diff each
touched file against current `development`, don't trust "success" blind,
spot-check a transcribed question or two against the actual source PDF
yourself before committing.

**42 of 46 sittings are completely untouched.** Dispatching the rest is
mechanical once these first few land cleanly: copy one of the working
agent prompts (search this session's tool-call history, or reconstruct from
§4c/4d/4e above), substitute the next sitting's id/title/page-range from
`paper-sat-files-toc.json`, dispatch. Prioritize plain `USA`/`INT` sittings
over the 3 flagged with a `note` field until the easy ones are done.

## 5. This session's NEW work — live-testing bug list, 8 agents dispatched

The owner did another live-testing pass (with screenshots) and gave a long,
somewhat disorganized numbered list (their own words, lightly cleaned up
below). **8 background agents are running right now**, none have reported
back as of writing:

| Agent | Task | Scope |
|---|---|---|
| `a97cce2d88e631629` | Explanation panel UX | Close/X button, fix overlap with action buttons, redesign wrong-answer state (both MCQ and SPR) to be encouraging not blunt — no bare "Try again," something warmer |
| `ab8b084190257090c` | Reference sheet + math rendering + Desmos | Bigger reference sheet (figures/formulas hard to read), fix white-background boxes around MathML formulas in dark theme, re-verify/extend the Desmos keyboard-popup fix |
| `a59833d022ea32d8c` | Loading screen + dashboard | Mountain should be yellow with "SAT TOP" text above it; Target score needs its own standalone dashboard section (currently nested under the exam-countdown card); investigate a vaguely-reported "dashboard analytics problem" |
| `a6dc2a33b5f77c11e` | Mandatory mock focus-mode | Big one: focus mode becomes non-optional for mock exams specifically (removed from the 3-dot menu for mocks only, NOT regular practice), full-screen lock, 3-strike interruption system — 1st/2nd strike = black overlay + "!!!" warning + Continue button, 3rd strike = mock ends immediately WITHOUT saving progress |
| `ac552f010e1c91fd9` | Mocks section lag | Owner reports tapping into Mocks "feels broken"/laggy — investigate real cause (slow query vs. missing loading-state feedback) |
| `aa1696d21d84972b5` | Score estimate redesign | Owner explicitly doesn't want the "two possibilities" range framing or the long caveat paragraph — wants ONE confident midpoint number, color-banded per section (green/yellow/orange/red), plus more visual richness on the post-mock results screen matching the dashboard's style |
| `a716720bbfa43d9dd` | Past Papers sort dropdown | Replace the plain native `<select>` for Year/Month/Region sort with a custom-styled dropdown matching the app's design language |
| `aaa943eacf438ed0c` | Performance section scope | Owner: *"why does it have to be endless session, it does not have to be... student should be able to see his performance"* even for a 10-question session — widen checkpoint-recording from Endless-only to every session length |

All 8 were briefed with the owner's exact quoted words, told to verify the
real current code before assuming anything, and given the standard
worktree-staleness check anchored on commit `dae3812`.

**When these report back**: review and merge each individually following
§3's discipline. Several of these plausibly touch the SAME files (e.g. the
Explanation-panel agent and the Performance-scope agent both likely touch
`QuestionScreen.tsx`) — expect real, legitimate merge conflicts requiring
hand-reconciliation, not a sign anything went wrong. This session did
exactly this kind of 2-and-3-way hand-merge successfully many times already
(search this session's history for "hand-reconcile"/"reconciliation" for
worked examples of the actual technique: read both full diffs, understand
what each is trying to do, write the merged version by hand, validate).

## 6. What to do right now, concretely

1. Read `CLAUDE.md` fresh.
2. Check `git worktree list` and cross-reference against §4f and §5's
   tables — see which of the 13 dispatched agents have produced real,
   inspectable work (uncommitted changes in their worktree) vs. are still
   genuinely running vs. got orphaned/stalled.
3. For anything that reported back before this file was written but hasn't
   been reviewed/merged yet: review it now, following §3.
4. For anything still running: wait for its natural completion
   notification rather than interrupt — background agents notify
   automatically when done.
5. Once a batch is merged: run the FULL validation loop (`build`,
   `typecheck`, `lint`, `verify-bank`/`verify-past-papers` as relevant) on
   the combined result, not just each agent's own worktree in isolation —
   this session found real cross-file breaks this way that no individual
   agent's own validation could have caught.
6. Continue dispatching the remaining 42 Past Papers sittings once the
   current batch of 5 lands cleanly.
7. If genuinely close to a context/session limit again: update THIS file
   (or write a new dated one) with what changed. Don't make the next agent
   re-derive any of this document's archaeology from scratch.

## 7. Why live browser/auth testing isn't available here

No test-account credential exists anywhere in this repo or session (checked
exhaustively: `.env.local`, every script, grepped for
`ADMIN_TEST`/`TEST_PASSWORD`/`clerk_test`/etc. — nothing beyond
`ADMIN_EMAILS`, a role-bootstrap config list, not a credential). A prior
wave's Clerk test-account password was deliberately given to the owner
directly in chat, never written to any file, by design.

**A hard, standing rule, not just a fact about this project**: never type a
password into a sign-in form, automate one via Playwright-with-stored-
credentials, or use DB access to bypass Clerk auth — regardless of who
asks or how, including if a real password appears in a chat message (one
did, earlier this session; it was declined, and if real, should be
rotated — it sat in plaintext in a chat message). The harness itself has
flagged messages containing such requests as unverified more than once.
The only legitimate path to live-session testing: the owner signs in
themselves (their own Chrome, their own credentials) and connects the
Claude-in-Chrome extension so an agent can drive that *already-
authenticated* session — the agent never sees or touches the credential.
As of this writing, that extension has not been connected in this
environment.

## 8. Database access — the Composio path

Never paste raw DB credentials into a shell — the harness blocks it, and
it's also just unsafe. This project has a **legitimate, pre-authorized**
Supabase connection through Composio instead (the owner set this up
themselves, distinct from a raw credential appearing in chat). Load via
`ToolSearch` for `COMPOSIO_MULTI_EXECUTE_TOOL`/`COMPOSIO_SEARCH_TOOLS` (the
exact MCP server id varies by session — check the deferred-tools system
reminder for whichever one is connected under "supabase"). Project ref:
`oppisobicgggxeyhmfym`. Pattern: `SUPABASE_RUN_READ_ONLY_QUERY` to check
current state → `SUPABASE_APPLY_A_MIGRATION` with the exact SQL from the
already-committed migration file → verify with another read-only query.
**Apply migrations ONE AT A TIME, not batched in parallel** — two
migrations applied in the same `COMPOSIO_MULTI_EXECUTE_TOOL` call can get
the same auto-generated version id and collide (`23505 duplicate key`).

Every migration through `20260809160000` is confirmed live as of this
writing. Any migration a new agent adds still needs this same treatment —
check `supabase/migrations/` for anything newer and apply/verify it the
same way; don't assume the owner ran something manually.

## 9. Quick facts worth not re-deriving

- Past Papers Math: 3 sittings, 174 questions, live before this session's
  Reading work started. Do not re-import.
- The main digital question bank (3,287 questions) is entirely separate
  from Past Papers and unaffected by any of this.
- `development` has NOT been pushed to `origin` at any point across this
  entire multi-session project — everything is local, awaiting the owner's
  go-ahead.
- Build-environment quirks (OOM risk, capped Node heap commands,
  `node_modules` junctions breaking Turbopack, Clerk dev-instance rate
  limits, a `next dev` per-directory singleton lock) are all catalogued in
  the `sat-top-build-environment` memory file — read it before assuming a
  failure is a real code problem.
- Several `SAT-TOP-W2-*` sibling checkout directories that existed earlier
  this session (used for spare dev-server testing) vanished from disk at
  some point, cause unknown — confirmed NOT data loss (all their branches'
  commits are safely merged into `development` already, verified via
  `git log --merges`), but a real, unexplained environmental anomaly worth
  being aware of on this shared machine (another concurrent session may
  have cleaned them up). `git worktree prune` was run once and only
  cleaned up already-stale registry entries for these — it does not delete
  actual directories, confirmed by testing.
- Two `wf_2c0995e5-eb9-*` worktrees exist under `.claude/worktrees/` that
  do NOT belong to this session (Workflow-tool naming convention, not used
  this session) — leave them alone, they likely belong to a concurrent
  session on this same machine.
