# SAT TOP — performance record, 6 September 2026

## What this document is, and what it is not

Everything below is either **measured** on this machine or on the live
database, or it is **reasoned from the code** and labelled as such. Nothing is
estimated and presented as measured.

There is one thing this report cannot contain, and it matters: **no
authenticated interaction timings**. Every screen worth timing — Practice,
Mocks, Past Papers, Vocabulary, Community — is behind Clerk sign-in, and this
work had no signed-in browser session. Timing them would mean inventing
numbers. The interaction table that a full performance report should contain
is therefore **absent rather than fabricated**, and the sign-in needed to
produce it is in the human action queue.

What *can* be measured from outside — bundle sizes, chunk composition, row
counts, query shapes, render-tree size, round-trip counts — is measured here.

---

## 1. Round trips removed

Round trips are the thing that matters most for this audience: Uzbek students
on mobile data, where one avoidable request is worth more than a lot of CPU.

| Change | Before | After | Basis |
|---|---:|---:|---|
| `getSimplerExplanation` (`src/lib/ai-explain.ts`) | 2 sequential round trips before any work | 1 (guard and cache read in parallel) | Counted in source; same shape `practice-session.ts` already uses |
| Past-paper section open (earlier commit `0d646c2`) | 58 server actions | 1 batched read | Counted in source |

The `getExamClock` parallelisation that an audit proposed was **deliberately
refused**: `reconcile` mutates rows the second read fetches, so running them
together would be a real race. The refusal is recorded in the code rather than
in a document, next to the thing it applies to.

---

## 2. Renders removed

### Practice screen — measured tree size

`QuestionScreen`'s return renders, directly:

- **15 distinct components** (16 element occurrences)
- **18 intrinsic elements**

Counted mechanically from the JSX of its final `return`. Those 15 include
`QuestionBody` (which itself contains the MathML renderer, the annotatable
passage, the split-pane drag logic and the figure zoom), `ExamTopBar`, two
progress strips, `ExplanationPanel`, `QuestionNavigator` and a
mounted-but-hidden `DesmosCalculator`. Nothing in `src/components` uses
`React.memo` (verified by repo-wide grep), so a re-render of `QuestionScreen`
re-renders and re-diffs all of it.

| | Before | After |
|---|---|---|
| `setState` calls per second on `QuestionScreen` | **2** | **0** |
| Components re-rendered per tick | the whole tree above | **2** leaves (`LiveExamTimer`, `LiveTimingChip`) |
| Duration | every second, for the whole length of every session | unchanged in frequency, changed in scope |

The tick now goes through a subscribable store
(`src/components/practice/practice-clock.ts`) read with
`useSyncExternalStore`. This is the shape `ExamScreen`'s `Countdown` already
used for the mock exam; practice needed a shareable version because it has two
clocks read in three places.

**Not measured:** the frame-time improvement on a real low-end Android. The
mechanism is certain and the tree size is counted; the felt difference is not
quantified here because it was not measured.

### Community room

The read-count poll merged with `{ ...prev, ...counts }`, a new object every
tick regardless of content, and `liveReadCounts` is read inline while
rendering the message list.

| | Before | After |
|---|---|---|
| Full message-list re-renders from this poll | every **8s** for any student who had posted | only when a count actually changed |

Read counts change rarely, so nearly every tick was a no-op costing a full
list render — on top of the 5s mark-read and 10s message polls already running.

---

## 3. Bundle sizes — measured

Measured with `gzip -c` on the built chunks from `npm run build` on this
machine.

| Chunk | Raw | Gzipped | Contains |
|---|---:|---:|---|
| `34wvn5zw0a69w.js` | 200 KB | **63 KB** | — |
| `2ixcd6osh8d2w.js` | 160 KB | **42 KB** | **Clerk** (only chunk matching `clerk`) |
| `2uu33qpsioymr.js` | 128 KB | 33 KB | — |
| `0cz1d0mv5g_q7.js` | 112 KB | 38 KB | — |

### The Clerk chunk — measured, and deliberately NOT changed

`<ClerkProvider>` is a client component mounted in `src/app/app/layout.tsx`,
which wraps every route under `/app`. A client component in a layout is loaded
for every page beneath it, so that 42 KB gzipped is paid on every signed-in
route. The only client-side Clerk usage inside `/app` is two `<SignOutButton>`s
— on `/app/profile` and `/app/settings` (verified: no `useUser`, `useAuth`,
`useClerk`, `UserButton`, `SignedIn` or `SignedOut` anywhere else in `src/`).

Moving the provider down to those two routes would remove it from the other
signed-in routes. **It was not done**, and the reason is not caution for its
own sake:

ClerkJS refreshes the short-lived session token in the browser. Remove it from
a route and the longest-lived page in this product — a **three-hour mock exam**
— has nothing keeping its session fresh. The failure mode is a student being
signed out mid-exam. That cannot be established as safe by reading code; it
needs one authenticated long-session test, which this work could not run.

Shipping it blind would trade 42 KB against the worst failure this product
has. It is in the human action queue with the exact test.

---

## 4. Database — measured on the live database

Row counts as of 6 September 2026:

| Table | Rows |
|---|---:|
| `questions` | 3,287 |
| `past_paper_questions` | 424 (174 Math, 250 Reading & Writing) |
| `mock_modules` | 30 |
| `mock_sessions` | 29 (9 in progress) |
| `question_attempts` | 137 |
| `vocabulary_words` | 23 → 16 active, 7 archived |
| `profiles` | 25 |
| `courses` | 1 published, 1 chapter |

### Silent truncation closed

PostgREST caps an unbounded select at 1,000 rows and reports no error.

| Read | Before | After |
|---|---|---|
| `getUserCheckpoints` (`src/lib/performance.ts`) | unbounded; ordered `created_at DESC`, so the rows silently dropped past 1,000 would have been the **oldest** | paged with `fetchAllRows` **plus a unique tiebreak** (`.order("id")`) |

The tiebreak is not cosmetic: OFFSET paging over a non-unique order has no
defined row order in Postgres, so a row can appear on two pages while another
appears on none. That would have silently skewed overall accuracy and the whole
domain breakdown. `dashboard.ts` and `practice-session.ts` already append a
unique column for this reason; this read was converted without one and then
corrected.

### Constraints added (each verified against the live database)

| Constraint | Purpose | Verified |
|---|---|---|
| `vocabulary_words_one_active_per_student` | one active card per word per student | 16 active / 7 archived / **0 duplicate groups** after dedupe |
| `mock_sessions_one_live_attempt_per_student` | one live attempt per mock per student | second insert **refused with `unique_violation`**, probed inside a rolled-back transaction |
| `mock_modules_one_per_slot` | one module per (mock, section, module_no, variant) | 30 modules, **0 duplicate tuples** before creation |
| `question_attempts_record_day` (rewritten) | only an answer marks a practice day | probed live: bookmark added today = **false**, answer added today = **true**; rolled back |

---

## 5. What is still unmeasured, and why

| Item | Why not measured |
|---|---|
| Interaction timings (sign-in → dashboard, Check, Next, mock save, Past Paper open, Community send) | Requires a signed-in browser session |
| Cumulative Layout Shift on `/app` screens | Same |
| Real frame times on a low-end Android | No such device available here |
| 300-concurrent-student behaviour | Needs a load test against production with real accounts; not run, and not simulated, because a simulated number here would be worth nothing |

The measurable parts of layout stability were addressed structurally instead:
`AnswerChoiceList` reserves its chrome band on **every** row rather than only
the selected one, so picking or checking an answer cannot resize the list —
that reserve is what removed a previously measured 99.3px → 56px row collapse
at 375px.

---

## 6. Method notes worth keeping

Two mistakes were made while producing these numbers, and both are the kind
that produce confident wrong answers:

1. **A build's exit code was read through a pipe into `tail`.** The pipeline
   returns `tail`'s status, so a failing build reports success. Every check in
   this report was re-run writing to a file and reading `$?` directly.

2. **A concurrency probe used `ctid` as a row key.** Postgres gives an updated
   row a new `ctid`, so the probe stopped matching after its first write and
   reported a failure that was entirely its own. Re-run with a `%rowtype`
   variable, it gave the correct result. The first output looked like evidence
   and was not.

Neither changed a conclusion, because both were caught — but both would have.
