# oneprep vs SAT TOP — an honest read

Written 2026-08-06 from the `competitive-edge` worktree.

## How to read this document

Every claim below carries one of three labels. Nothing is unlabelled.

- **[OBSERVED]** — I loaded the page myself and saw it, or I measured it with a
  script whose numbers are reproducible.
- **[BEHIND SIGNUP]** — it exists, but the part that matters is only reachable
  with an account. The brief forbids signing up, so I did not, and I am not
  guessing what is on the other side.
- **[INFERENCE]** — my reasoning, not a fact I checked. Treat as an opinion.

**The single most important caveat: I never saw their practice engine.**
Their question bank, filtering, AI tutor, study planner and analytics are all
behind a sign-up wall. That is exactly the half of the product this document
would most like to compare, and I cannot. Where the brief invited a line like
"their filtering is two taps and ours is five", I have left the gap open rather
than fill it with something I made up.

**Domain note:** `oneprep.xyz` redirects to `www.oneprep.com`. Same product.
**[OBSERVED]**

---

## 1. What oneprep does better than us

### 1.1 It answers "what do I do next?" — we answer "what do you want to filter?"

Their landing page is organised around a three-step loop: take a diagnostic,
get a plan built from your test date and target, then drill your weakest
skills. The plan is described as rebuilding itself as your accuracy changes.
**[OBSERVED — as a marketing claim on the landing page. The planner itself is
[BEHIND SIGNUP] and I have not seen it work.]**

Our app opens on a dashboard and then asks the student to choose a section,
expand a domain, tick skills, pick difficulty, pick status, and press Start.
Every one of those is a decision the student has to make correctly to get value.
A 15-year-old who does not yet know that "Craft and Structure" is their weak
domain cannot use that filter tree to find out. **[OBSERVED — read from
`src/components/practice/FilterTree.tsx`.]**

This is the deepest gap and it is not a UI problem. They ship a product that
has an opinion; we ship a very good tool that waits for instructions.

### 1.2 Breadth of surface

Reachable from their footer **[OBSERVED]**: SAT Masterclass (described as 110+
lessons), question bank, challenge questions, full-length/predicted papers,
Question Rush (a timed speed drill), vocab wordbank, study planner, an AP
question bank and AP lessons, an ACT section, a score predictor, an SAT score
calculator, AP score calculators, a blog, a scholarship, a jobs page, a tutor
application, gift cards, a schools/classrooms offering, and seven
"OnePrep vs <competitor>" comparison pages.

They also ship an iOS app and run Discord, Instagram and TikTok. **[OBSERVED]**

### 1.3 They monetise, and they have a funnel

Two one-time plans **[OBSERVED on `/pricing`]**:

| | list | sale | through |
|---|---|---|---|
| Plus | $85 | $64 | 23 Aug 2026 |
| Pro | $95 | $69 | 23 Aug 2026 |

A live countdown advertises 25% off. Plus meters AI usage at 50 "orbs" per week
and 3 Question Rush sessions per week; Pro is unlimited and adds challenge
questions, 4 full tests, the Masterclass, advanced analytics and unlimited AI
walkthroughs. There is a money-back score-improvement guarantee, a
"email a parent to pay" flow, and gift cards. **[OBSERVED]**

The parent-pays flow is the one I would steal conceptually. In Uzbekistan the
parent is the payer far more often than the student. **[INFERENCE]**

### 1.4 Social proof, at volume

"350k+ students", named testimonials with avatars, flags and before/after
scores, a university logo row, and a score-improvement chart sourced to "1,063
surveyed users (December 2025)". **[OBSERVED — these are their claims. I have
no way to verify any of them and I am not repeating them as facts.]**

We have none of this, correctly, because CLAUDE.md forbids inventing it and we
do not yet have real numbers to show. **[OBSERVED]**

---

## 2. What oneprep does worse

### 2.1 It is heavy — much heavier than us

Measured on 2026-08-06 with the same script against both sites, requesting
`br, gzip`, counting every `<script src>` and modulepreload the HTML declares.
Reproducible; script kept out of the repo in the session scratchpad.

| | SAT TOP `/` | oneprep `/` | ratio |
|---|---|---|---|
| JS transferred (wire) | **331.1 KB** | **862.0 KB** | 2.60× |
| JS uncompressed | 1,184.0 KB | 2,784.9 KB | 2.35× |
| Script files | 14 | 46 | 3.29× |
| HTML (wire) | 18.3 KB | 43.7 KB | 2.39× |
| Page weight, html+js (wire) | **349.4 KB** | **905.7 KB** | 2.59× |

**[OBSERVED — measured.]**

For a student on mobile data in Tashkent this is the most consequential
difference in this document, and it is in our favour. 46 script files over a
high-latency link is also 46 chances to stall, not just more bytes.
**[INFERENCE]**

### 2.2 The core product is locked behind a sign-up wall

Their `/question-bank` URL, logged out, is a marketing page. It states that you
must sign in to practise with explanations and progress tracking. **[OBSERVED]**

So a student who arrives from a search result cannot answer a single question
without creating an account. **[OBSERVED]** That is a real cost in a market
where students are cautious about signing up for foreign services and where a
lot of traffic is a one-time curious visit. **[INFERENCE]**

### 2.3 Their explanations are theirs; ours are the official ones

They describe their questions as expert-written and their walkthroughs as
step-by-step. **[OBSERVED — claim.]** Ours are the official written
rationales that already ship with all questions in our bank. **[OBSERVED — the
project's own data rules.]** For a student who wants to know how the exam board
explains a question, that is a different and better thing, not merely a cheaper
one. **[INFERENCE]**

### 2.4 AI is metered

Plus gets 50 orbs a week. Running out mid-session is a hard stop on the exact
feature that is meant to unstick you. **[OBSERVED — from the plan comparison.]**
Our "explain more simply" button has its own limits in `src/lib/ai-explain-limits.ts`,
so this is a difference of degree, not of kind. **[OBSERVED]**

---

## 3. What they have that we do not — and whether to build it

| Their feature | Build it? | Why |
|---|---|---|
| Adaptive study plan from test date + accuracy | **Yes, eventually** | Biggest real gap. We already store every attempt, so the data exists. Large piece of work; not a three-improvement item. |
| "Continue where you left off" / next-best-question | **Yes, now** | The cheap 80% of the study plan. We have the attempt data today. |
| Question Rush (timed speed drill) | **Maybe** | Cheap on top of our engine and a genuine retention hook. Not the highest leverage right now. |
| Score predictor from practice accuracy | **Maybe** | We have the data. But a wrong predicted score is worse than none, and CLAUDE.md forbids invented statistics. Needs care. |
| Pacing vs other students | **Maybe** | `getCommunityStats()` already does the threshold-gated version of this for answer choices. |
| Activity heatmap | **No** | We already have streaks and a 7-day view in `StreakCard`. Duplication. |
| AP / ACT | **No** | Out of scope. Our bank is Digital SAT. |
| iOS app | **No** | A PWA is far cheaper and our audience is Android-first. |
| Comparison SEO pages, blog, scholarship | **Not code** | Marketing decisions for the founder, not engineering. |
| Parent-pays / gift flow | **Not yet** | Relevant to this market, but we have no payments at all yet. |
| Testimonials, university logos, score claims | **Never invent** | Only when real students give real permission. |

---

## 4. What we have that they do not

- **A free, unmetered bank with official rationales.** Their equivalent access
  costs $64–$69 and meters the AI. **[OBSERVED]** At roughly 800,000 UZS this is
  not a small difference for our students — it is the whole decision.
  **[INFERENCE]**
- **No sign-up wall on marketing surfaces**, and a landing page 2.6× lighter.
  **[OBSERVED]**
- **Native MathML**, no KaTeX or MathJax bundle. Part of why we are lighter.
  **[OBSERVED — CLAUDE.md and confirmed by our script's 14-file count.]**
- **Bluebook-style highlighting and notes** (`AnnotatableHtml.tsx`), a
  **server-owned exam timer** (`mock-session.ts`), **past papers**, **video
  courses**, **spaced-repetition vocabulary**. **[OBSERVED — code present.]**
  I cannot compare these against theirs, which are **[BEHIND SIGNUP]**.
- **Built for one market.** Tashkent-timezone greeting, exam-date countdown
  against real local sitting dates. **[OBSERVED — `src/app/app/page.tsx`.]**

---

## 5. Interface speed, in taps and seconds

### Ours, traced in code

Signed in, from app open to the first question on screen:

| step | tap | navigation |
|---|---|---|
| land on `/app` | — | server render |
| tap a section card | 1 | → `/app/question-bank/[section]` |
| tap **Start (N)** | 2 | → `.../practice?…` |

**2 taps, 3 server-rendered navigations.** **[OBSERVED — traced through
`src/app/app/page.tsx` → `FilterTree.tsx` → `.../practice/page.tsx`. Not
verified in a signed-in browser session: `/app(.*)` is Clerk-protected by
`src/proxy.ts` and I am not permitted to sign in.]**

Two taps is not bad. The cost is the **three round-trips** on a slow link, and
that the middle screen is a decision the student may not be equipped to make.

### Theirs

**[BEHIND SIGNUP — not measured.]** I will not put a number here.

### One thing I can compare

A returning student re-walks the same three screens every session. There is no
"continue" anywhere in our app. **[OBSERVED — no resume path exists in
`src/app/app/page.tsx`.]** Their landing page advertises a Continue control on
the question bank card. **[OBSERVED — on the marketing mock, not in product.]**

---

## 6. The three gaps I propose to close

Chosen against the brief's test: fewer taps to a question, faster first paint on
a slow Android, and something that brings a student back tomorrow.

1. **Stop shipping the auth SDK to logged-out visitors.**
   `ClerkProvider` wraps the *root* layout, so `/`, `/privacy`, `/terms` and
   `/courses` all download Clerk. Measured: **99.4 KB of 331.1 KB wire — 30% of
   all JavaScript on the landing page** — for a page with no Clerk component on
   it at all. Grep confirms client-side Clerk is used only in `/sign-in`,
   `/app/settings` and `/app/profile`. **[OBSERVED]**

2. **One tap from opening the app to answering a question.**
   Add a resume/next-question path from the dashboard that skips the filter
   screen: 2 taps → 1, and 3 navigations → 2. Doubles as the "come back
   tomorrow" hook, because it remembers where the student was.

3. **Make a practice session finite.**
   `getFilteredQuestionIds()` returns every matching id and `QuestionScreen`
   receives all of them as props. Counted against the live database: the bank
   holds **3,287 questions — 1,697 Math, 1,590 R&W** — so unfiltered Math sent
   **1,697 UUIDs ≈ 64.6 KB** of raw id text on every practice start, and UUIDs
   compress badly. **[OBSERVED — counted, not estimated.]**

   Two further costs found while tracing it, both [OBSERVED] in code:
   `QuestionNavigator` renders one button per question, so "Go to question"
   built a **1,697-button** grid on a phone; and `SessionSummary` — the screen
   whose own comment says "the point is that they come back tomorrow" — only
   renders after the *last* question, so at 1,697 questions **no student ever
   reached it**. Capping the session fixes all three at once.

   (CLAUDE.md states 3,290 questions. The live count is 3,287.)

Measurements before and after each of these belong in the final report, not
here.

---

## 7. What I did not do

- Did not sign up, pay, or use anyone's details. **The whole authenticated
  product is therefore unassessed.**
- Did not copy their text, design or questions.
- Did not verify any of their student numbers, score gains or testimonials.
- Did not expand their "What's included in the free plan?" FAQ, so **the exact
  boundary of their free tier is [BEHIND SIGNUP] / unverified.** This matters
  for §2.2 and I would check it before the founder repeats any claim about it.
