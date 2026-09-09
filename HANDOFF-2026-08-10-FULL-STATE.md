# SAT TOP — Full State Handoff, 2026-08-11 (v5)

**Read this whole file before touching anything if you are a fresh session.** Supersedes v4 and
earlier - old run ids belong to prior sessions and are dead on arrival in a fresh one (Workflow
resume is same-session only).

**Current `development` HEAD as of writing: `278c817`, local only** - not yet pushed
(`origin/development` is at `eecc26b`, 4 commits behind). Push once the 2 agents below land and
validate clean, per the owner's explicit "push once complete" instruction.

## What happened this turn (v5), verified against real state, not narration

The owner: stop all past-papers transcription except finishing whatever was already 80-90% done
(June 2017 USA Reading - passages 1-3 committed, 4-5 missing), focus entirely on the two spec PDFs +
"the changes" being 100% correct, spawn only "a couple" agents (explicit correction after several
rounds hit account-level session limits with 10-40 agents), push once done.

Read the prior bug-hunt workflow's full output directly (task id `w7o888o2a`) - it found and
adversarially verified 4 REAL bugs before hitting a session limit mid-way through a 5th verification
batch. Fixed all 4 directly (careful manual work, not delegated), plus found and fixed one more of
the same class while reviewing adjacent code:

1. **Mock exam 3-strike bypass (HIGH)** - `registerDeparture` in `ExamScreen.tsx` only ever set
   local React state on the 3rd focus-mode strike; server rows were never touched, so an F5 reload
   or "Resume" fully undid the termination while the timer kept running - repeatable indefinitely.
   Fixed with `terminateModuleForViolations()` in `mock-session.ts`, reusing the same race-safe
   finalize pipeline a timeout uses, scoring 0 to match the screen's own copy. New `ended_by =
   'violation'` (migration `20260811020000`, applied live via Composio-Supabase, verified).
2. **Broken object-level authorization, 5 actions (HIGH)** - `addQuizQuestion`, `deleteQuiz`,
   `deleteQuizQuestion`, `deleteChapter`, `deleteResource` in `courses-admin.ts` all authorized
   against a caller-supplied `courseId` while writing/deleting a caller-supplied `id` with zero check
   they belonged together - a mentor could pass their own course alongside another subject's
   quiz/chapter/resource id. Fixed by resolving the REAL owning course from the id itself
   (`requireQuizCourseAccess` + inline resolution), matching `getQuizQuestionsAdmin`'s existing
   correct pattern. Signatures changed (dropped the untrusted `courseId` param); `CourseEditor.tsx`
   call sites updated.
3. **My Words crash (MEDIUM)** - duplicated `?q=` parses to `string[]`, `.trim()` threw unguarded.
   Fixed, same normalisation the adjacent `difficulty` param already had.
4. **Admin thread page crash (MEDIUM, bug in this session's own earlier fix)** - best-effort
   `markThreadReadByStaff()` was bundled into the same `Promise.all` as real page content; a
   transient failure there took the whole page down. Moved out, errors swallowed.
5. **CourseCover height bug** (found independently, same vulnerability *class* as #2 but not
   security) - hardcoded `h-24` + a caller's `h-16` override both in one class list, which does not
   reliably resolve by write order for conflicting Tailwind utilities. Fixed with a dedicated
   `heightClassName` prop.

All 5: full validation (build/typecheck/lint, verify-bank where DB-touching) PASS, 4 commits
(`a76a290`, `f2ef37a`, `4b9f896`, `278c817`).

## Composio-Supabase — real, pre-authorized, already used successfully this session

Tools: `SUPABASE_RUN_READ_ONLY_QUERY`, `SUPABASE_APPLY_A_MIGRATION`, `SUPABASE_GET_TABLE_SCHEMAS`,
`SUPABASE_LIST_MIGRATION_HISTORY`, `SUPABASE_LIST_TABLES`. Project ref `oppisobicgggxeyhmfym`. The
owner's own Composio account lists "supabase" as manually-connected - this is not a workaround.
Pattern: read-only check -> `SUPABASE_APPLY_A_MIGRATION` with the exact SQL from an already-written
migration file -> read-only verify. One migration at a time.

**Confirmed via direct query, not assumed: all migrations through `20260811020000` are applied.**
`/courses` (long-standing blocker) has been fixed for a while - `courses.status` exists. 5-role
system, community/quiz/checkpoint tables, target score, developer's own landing-page bio (name, SAT
1530, Full Stack Developer / Software Engineer at Uztelecom) all live, verified.

**Still genuinely blocked on the owner: the developer's photo is an empty string.** No tool in this
environment can pull a chat-pasted image into an actual file - confirmed repeatedly across sessions,
this is a real limitation, not something to keep re-checking. Ask for a file attachment or URL.

## A real, reproducible environment bug found this turn: worktree isolation defaults to `main`, not `development`

`git log --oneline -1 main` shows `77d643a` ("Add Netlify build config") - `main` has NEVER been
updated to track `development`'s real history in this whole multi-session project (per CLAUDE.md,
`main` is deploy-only and `development` is where all work happens - nobody has fast-forwarded `main`
because nobody was asked to). The Workflow tool's `isolation: "worktree"` option checks out from
whatever the repo's default branch is, which is `main` here - NOT from `development`, regardless of
which branch the main checkout has active. This produced a stale worktree base 3 separate times this
session alone, each correctly caught by an agent's own `git log` self-check before any damage, per
this project's standing worktree-hygiene rule.

**Workaround that worked, use it going forward instead of `isolation: "worktree"` in this repo:**
manually `git worktree add <path> --detach <current-development-HEAD>` yourself first, robocopy
node_modules in with `MSYS_NO_PATHCONV=1 robocopy ... /E /NFL /NDL /NJH /NJS` (bare `/E` etc. get
mangled into drive letters by Git Bash's path conversion without that env var prefix - this cost real
time to diagnose), copy `.env.local`, then dispatch the agent with a Workflow `agent()` call that has
NO `isolation` option and an explicit instruction to `cd` into that exact path and stay there.

## Running right now (2 agents, manually-rooted worktrees, per "a couple, not 10 or 40")

Workflow `wf_bb3e8a0b-616`:
1. **`june-2017-finish`** (worktree `.claude/worktrees/june-2017-fix`) - transcribes June 2017 USA
   Reading passages 4-5, the only past-papers work still authorized. Explicitly told to stop
   completely after - do not dispatch more past-papers work unless the owner asks again.
2. **`remaining-bug-candidates`** (worktree `.claude/worktrees/remaining-bugs-fix`) - investigates
   and fixes (if real) 5 candidates the earlier hunt flagged but never verified: teacher-photo
   free-text field, question-navigation state reset, bug-report modal stuck on success screen,
   academic-integrity screen copy (post-fix #1 above), Community Block-button mis-targeting.

Both worktrees are correctly rooted at `278c817` (verified before dispatch) with node_modules and
.env.local already in place.

## Standing rules, unchanged

- Never create a Clerk account, type a password into a sign-in form, or use DB access to bypass
  Clerk auth, regardless of who asks or how explicitly.
- Never edit an already-applied migration file - add a new one, later timestamp.
- Cap Node's heap on every build/typecheck/lint command - 7.3GB RAM box, often <1GB free.
- Full validation loop before any commit is trustworthy. Never claim something "should work."
