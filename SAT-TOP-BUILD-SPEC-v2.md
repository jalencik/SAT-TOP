# SAT TOP — Build Spec v2 (Locked)

**Date:** 5 August 2026 · **Supersedes:** the 162-page PRD, the Master System Instruction, and v1 of the decision document wherever they conflict.
**Status of stack decisions:** locked by your answers. Do not revisit.

Every number here was computed this session from your actual files, or verified against a live source.

---

## VERDICT

Your roadmap is sound. Three things change it materially, and all three came out of the files you just uploaded.

1. **Two of your five new PDFs are worth zero hours.** `SATQuestionBankEnglish` (938 questions) and `SATQuestionbankMATH` (773 unique questions) contain **not a single question that isn't already in your database**. I checked all 1,711 question IDs against all 3,290 in `questions.db`. Overlap: 100%. That's 2,295 pages you never have to open.

2. **You do not need to upload anything to have mock exams.** Your existing bank already supports **25 complete, blueprint-faithful, non-overlapping full-length mocks** — or **16 fully adaptive ones** with both Module 2 difficulty paths. A mock is a *query over data you already own*, not a PDF import. This dissolves the hardest question you asked.

3. **The mock exam's real difficulty isn't parsing — it's the session.** A 2-hour-14-minute timed test, on a teenager's phone, on Uzbek mobile data. Server-authoritative timer, answer autosave, resume-after-disconnect, auto-submit. Every advisor and every reviewer missed this on the first pass; it is the part that will actually break in front of a student.

---

## A. New verified facts from your uploads

| File | Pages | What it actually is | Verdict |
|---|---|---|---|
| `SATQuestionBankEnglish+@DSATuz.PDF` | 1,090 | 938 R&W questions | **100% already in your DB. Zero new. Do not parse.** |
| `SATQuestionbankMATH+@DSATuz.pdf` | 1,205 | 1,050 blocks / 773 unique Math questions | **100% already in your DB. Zero new. Do not parse.** |
| `PAPER SAT FILES @DSATuz.pdf` | 3,935 (586 MB) | **46 complete paper SATs, 2017–2020** — test + answer key + explanations + scoring curve, indexed by sitting (Jan 2017 USA … Dec 2020 INT) | **The only genuinely new content you own.** |
| `All SAT 2021 Writing & Language Tests` | 193 | Paper-era W&L tests | New, English only |
| `All SAT 2022 English Tests' Answer Key` | 19 | Answer keys | Companion file |

**Technical properties of `PAPER SAT FILES`, tested directly:**

- It **does** have an extractable text layer — it is not a scan. (One council advisor assumed it was scanned; that was wrong, and the wrong diagnosis would have sent you to OCR unnecessarily.)
- **But:** math equations inside it are rendered as images and vanish in text extraction. Reading passages are two-column with heavy whitespace noise. The scoring-curve pages are images with no text at all.
- The index has an error: entry 33 (Dec 2019 USA, pp. 2740–2936) overlaps entry 34 (Dec 2019 INT, pp. 2837–2926). Expect a few boundary corrections when you slice it.

**Your existing bank, re-measured against the real Digital SAT blueprint:**

The Digital SAT is 98 questions: R&W 2 modules × 27 questions × 32 min, Math 2 modules × 22 questions × 35 min, 2h14m total, Module 2 difficulty adapting to Module 1 performance.

| Section | Domain | You have | Needed per mock | Mocks supported |
|---|---|---|---|---|
| Math | Algebra | 569 | 15.4 | 36.9 |
| Math | Advanced Math | 479 | 15.4 | 31.1 |
| Math | Problem-Solving & Data Analysis | 383 | 6.6 | 58.0 |
| Math | Geometry & Trigonometry | 269 | 6.6 | 40.8 |
| R&W | Information and Ideas | 478 | 14.0 | 34.0 |
| R&W | Craft and Structure | 412 | 15.1 | 27.2 |
| R&W | Expression of Ideas | 343 | 10.8 | 31.8 |
| R&W | **Standard English Conventions** | **357** | **14.0** | **25.4 ← binding constraint** |

→ **25 complete static mocks, or 16 fully adaptive mocks, from data you already have.**

Difficulty is well balanced in both sections (Math E 617 / M 558 / H 525; R&W E 557 / M 534 / H 499), so building both an easy and a hard Module 2 variant is comfortably supported.

---

## B. Stack — LOCKED

| Layer | Decision | Why |
|---|---|---|
| **Shape** | **One Next.js app** (App Router, UI + route handlers, one repo, one deploy) | Unanimous across the council. With no ability to read a stack trace, "which of my two services failed?" is an unanswerable question. Render's free tier also spins down after 15 minutes idle with a 30–60 second cold start — a student tapping your Telegram link would hit a blank screen. |
| **Hosting** | **Netlify free**, upgrade to paid only if you outgrow it | $0/mo, and Netlify's terms explicitly permit commercial use — unlike Vercel Hobby, which bans it and enforces the ban. 100 GB bandwidth, 300 build minutes. This corrects my earlier Cloudflare recommendation: Cloudflare is also free and commercial-friendly, but Next.js there needs the OpenNext adapter, whose 3 MB worker limit, `next/image` custom-loader requirement and build-time env-var quirks are exactly the class of failure you cannot debug. |
| **Database** | **Supabase** (Postgres + Storage) | 500 MB DB (you need ~23.5 MB), 1 GB storage (you need ~9.2 MB), 50,000 MAU, 5 GB egress. **Trap: free projects auto-pause after 7 days with no database requests.** Set an UptimeRobot ping on day one. |
| **Auth** | **Clerk**, Google OAuth primary | Free to 50,000 monthly retained users as of Feb 2026. You will not outgrow it. |
| **AI** | **Groq**, Phase 8 only, cached, capped 3/student/day | 30 req/min, 6,000 tokens/min, 14,400/day. Real ceiling is ~2 concurrent students. Only viable because 100% of your questions already have official explanations. |
| **Read-aloud** | `window.speechSynthesis` | Free, offline. Chunk by sentence (Chrome truncates past ~250 chars). Feature-detect — Firefox Android has no synthesis engine. |
| **Video** | Unlisted YouTube via `youtube-nocookie.com/embed/{id}?start={s}&modestbranding=1&rel=0` | Kills related-video suggestions and the cookie drop. |
| **Math rendering** | **Native MathML** — no MathJax, no KaTeX | Ships in Chrome 109+, Safari 14+, Firefox. Your 1,221 MathML questions render with zero JavaScript. |

**Do not change any of the above for at least three months.**

---

## C. Mocks — the architecture

This was your hardest question. The answer is that you asked it backwards.

### The reframe

You asked: *"How does an uploaded mock automatically reshape itself into Bluebook format?"*
The answer: **it doesn't need to, because a mock is not a document — it is an ordered list of question IDs plus timing metadata.**

You already have 3,290 rendered questions. A mock is:

```
mocks          (id, title, kind: 'generated'|'manual', status: 'draft'|'published')
mock_modules   (id, mock_id, section: 'rw'|'math', module_no: 1|2,
                variant: 'base'|'easy'|'hard', time_limit_sec, question_count)
mock_questions (mock_module_id, position, question_id)
```

That's three tables. No OCR. No PDF parsing. No new rendering engine — it renders through the exact same question component you built in Phase 2.

### Three ways a mock gets created, in build order

**1. Generated (build this first — one afternoon).**
An admin clicks "Generate mock", the server selects questions by blueprint from the existing bank:

- R&W Module 1: 27 questions — Information & Ideas 7, Craft & Structure 8, Expression of Ideas 5, Standard English Conventions 7; difficulty mix ~1/3 each, medium average.
- R&W Module 2 (easy) and Module 2 (hard): same domain split, weighted easy or hard.
- Math Module 1: 22 questions — Algebra 8, Advanced Math 8, PSDA 3, Geometry & Trig 3.
- Math Module 2 easy / hard: same split, weighted.
- Excludes every question ID used in any previously published mock.

This gives you **25 mocks with zero content work**, and it is a query, not a feature.

**2. Manual entry (build second — a form, not a parser).**
Admin panel form: paste question text → paste choices → mark the correct one → upload a screenshot for any equation or figure that won't survive as text → tag domain / skill / difficulty → assign to a module and position → save as draft. Publishing requires an explicit review step where the admin sees the question rendered exactly as a student will.

**3. AI-assisted extraction (build last, if ever).**
Admin uploads a page image → a vision model proposes stem, choices, answer and tags → **the proposal lands in the draft form from method 2, never in the live bank.** A human confirms every field before publish. Fully automatic publishing is forbidden. A silently mis-mapped answer key in a test-prep product means a student rehearses a wrong answer before a real exam, and the first person to find out is a parent with a screenshot.

### The part that actually matters: the exam session

This is where mocks break, and it has nothing to do with PDFs.

- **Server-authoritative timer.** The session row stores `started_at` and `expires_at`. The client displays a countdown but never decides when time is up. A client clock is trivially editable by a teenager and drifts anyway.
- **Autosave every answer immediately**, one row per response. Never hold a module's answers in memory until submit.
- **Resume after disconnect.** Uzbek mobile data drops. Reopening the mock must restore the exact question, the elapsed time and every answer already given. This is not a nice-to-have — over a 2h14m session, a disconnect is close to certain.
- **Auto-submit** when `expires_at` passes, whether or not the student is connected.
- **Adaptive routing.** On Module 1 submit, score it server-side; if raw score ≥ threshold, serve the hard Module 2, else the easy one. About twenty lines of code, and it is what makes your mock a *real* Digital SAT mock rather than a static worksheet. Very few competitors in your market do this.
- **Scoring.** Do **not** use the paper-era curves in `PAPER SAT FILES` to score digital mocks. Digital SAT scoring is adaptive and multistage; a 2018 raw-to-scaled table does not convert. Those 46 curves are valid only for scoring the paper tests they belong to. For digital mocks, show a raw score and a clearly-labelled *estimated* range, and say it is an estimate.

**Build order consequence:** autosave and resume must exist in the Phase 2 practice engine, because the mock session reuses them. Building the practice engine without persistence means rebuilding it for mocks later.

---

## D. Past papers — you chose both Math and English

You chose both. That is workable, but only if you do it a specific way, because the naive version would hurt your students.

**The problem.** The paper SAT is a different exam. It had a 25-minute no-calculator Math section that no longer exists, and Reading passages of 500–750 words carrying 10–11 questions each, where the Digital SAT uses short standalone stimuli with one question. A student who trains on paper-format Reading is rehearsing a pacing skill the real exam no longer tests.

**The solution — don't convert, segregate.** Serve paper content *as paper content*, in its own clearly-labelled section, never mixed into the digital practice bank or into mock generation.

```
Practice  → Question Bank        (digital format · 3,290 questions · counts toward skill progress)
Practice  → Mocks                (digital format · generated from the bank · adaptive)
Practice  → Past Papers (Legacy) (2017–2020 paper format · labelled · separate progress)
              ├── Math           ← transfers well, high value
              └── Reading & Writing ← extra reading stamina practice, explicitly labelled
```

Every past-paper screen carries one honest line at the top: *"Paper SAT, 2017–2020 format. Useful for content practice. The section timing and passage length differ from the digital exam you'll sit."*

That sentence costs you nothing, takes ten seconds to write, and is the difference between a resource and a liability.

**Sequencing within past papers:**

1. **Math first.** It transfers 1:1 and your database already contains 478 legacy Math items — note that *all 478 are Math and none are English*, which tells you where the effort has historically gone.
2. **English second**, served in original paper format (passage + its 10–11 questions as one unit). Do not attempt to split long passages into digital-style single-question stimuli — that is authoring several hundred new questions, not converting existing ones, and your official explanations would not transfer to them.
3. **Ship 3–4 tests, not 46.** Then look at whether anyone opens them before digitizing test five.

---

## E. Live lessons

Your teachers currently sell 1-on-1 and group lessons by Telegram DM, and that works. Do not rebuild it.

**v1 (Phase 4, part of the landing page):** a teacher profile page per mentor — photo, real SAT score, students taught, verified results — with a single "Book a lesson" button that opens `t.me/SAT_Top_admin` with a prefilled message. Zero backend.

**v2 (much later, only if booking volume becomes annoying):** a slot table, a request form, an admin confirm action, and an email. Still no payments, still no calendar integration, still no video calls — lessons happen wherever they happen today.

**Why this ordering:** the council's Expansionist made one point worth keeping. Your market runs on anonymous Telegram DMs, and nobody publishes outcomes. A teacher profile showing *verified* results — 15 students, average 1,399, average gain +111 — is the first trust signal in that market. That is a content and honesty advantage, not an engineering one, and it costs you a page.

---

## F. Design system — locked, and computed

Your art-director prompt is aimed correctly. Here is a system that survives it, with the contrast ratios calculated rather than estimated.

### The tells to avoid, named

These are the specific things ten designers identify in two seconds:

1. **The indigo-to-violet gradient.** The single loudest signal. Ban gradients on backgrounds, buttons and headline text entirely.
2. **Inter at default weights.** Correct, neutral, and instantly readable as a default choice.
3. **`slate-900` canvas with `slate-800` cards and `slate-400` text.** The AI dark-mode fingerprint. It also fails audits: `slate-500` on `slate-900` computes to **3.75:1** and `indigo-500` on `slate-900` to **4.00:1** — both below the 4.5:1 body-text threshold. This is why AI-generated dark themes fail contrast checks so reliably.
4. **`rounded-xl` on every surface.** One uniform radius everywhere reads as a framework default.
5. **The centred hero over a blurred photo with an overlay**, followed by a three-column feature grid of circular icon badges.
6. **Generic glyphs as meaning** — rocket, lightning bolt, gear, graduation cap.
7. **Glassmorphism / `backdrop-blur` panels.**
8. **Round claims** — "TOP 1%", "10,000+ students".

### Typography

**Display / numerals: `Unbounded`. Interface / body: `Onest`.**

Both are free on Google Fonts, both carry complete Latin **and Cyrillic**, and neither is used by AI-default output. Cyrillic matters — your users read Uzbek in both scripts and often Russian too, and Inter's Cyrillic is the giveaway when a site is otherwise fine.

- Scores and big numbers set in Unbounded, tabular figures, tight tracking. Your product is about numbers — 1,500, +111, 27 questions, 32:00 — and the numerals should be the most designed thing on the page.
- Onest for everything else: body, UI labels, question text.
- **Question text is not brand typography.** Set it at 18px/1.65 in Onest, maximum 72 characters per line. Readability outranks personality inside the exam.

### Colour — verified against WCAG AA

```css
--canvas:        #0A0C10   /* not slate-900 */
--surface:       #141820
--divider:       #242A35   /* decorative hairlines only */
--border-input:  #5C6880   /* interactive borders — 3.49:1, passes non-text 3:1 */
--text:          #F2F4F7   /* 17.76:1 on canvas */
--text-2:        #98A2B3   /* 7.60:1  */
--text-3:        #8792A6   /* 6.24:1  — still passes body text */
--blue:          #3D7BFF   /* links/accents on canvas — 5.10:1 */
--blue-btn:      #2450C7   /* button fill; white label on it — 6.89:1 */
--yellow:        #FFC53D   /* summit accent; canvas-black label on it — 12.40:1 */
--green:         #3DD68C   /* correct — 10.43:1 */
--red:           #FF6B6B   /* incorrect — 7.05:1 */
```

Every pair above was computed, and every one passes. Two rules: **the yellow is the only decorative colour and it appears at most twice per screen**, and **no gradients anywhere**.

### Form

- **Two radii, not one.** `2px` on inputs, buttons and answer choices; `0` on data tables and the exam surface. Nothing rounder. The exam should feel like an instrument, not a consumer app.
- **Asymmetric, left-aligned editorial layout** on the landing page. Not centred, not a three-up card grid.
- **Data as the ornament.** Your 15 student results set at display size, flush left, with names in Latin Uzbek and their own testimonial quotes in Uzbek. Nobody can generate that — it is the one thing on your site that provably came from a real business.
- **The mountain logo is the only illustration.** No stock photography, no blurred hero, no icon library as decoration. Real photographs only where a real person is depicted — your teachers.
- **Touch targets ≥ 44 × 44 px** for every interactive element, including the timer's hide button, the calculator toggle, the flag-for-review control and every filter chip. Your users are on phones.
- **Loading state:** the PRD's rotating logo with a progress bar that fills fast then slows is good instinct and worth keeping. Cap it at 90% until the data actually arrives.

---

## G. Your roadmap, optimized

Your ten phases are right. Five changes:

| Change | Why |
|---|---|
| **Move `CLAUDE.md` into Phase −1**, alongside Git | It is the artifact that stops an AI session from reinventing your schema. It has to exist before the first prompt that writes code, not after. |
| **Phase 1 Step 5 becomes a permanent script, not a one-time eyeball** | `npm run verify-bank` — checks every question has a stem, ≥2 choices (or an SPR answer), a correct answer, a rationale, and that every referenced image file exists. Run it after every data change. This is the QA layer the council said was missing everywhere. |
| **Build autosave + resume in Phase 2, not later** | The mock session reuses the exact same mechanism. Skipping it now means rebuilding the practice engine in Phase 6. |
| **Collect community stats in Phase 2, display them in Phase 3** | The data is worthless until roughly 30 responses exist per question. Collect from the first student; show the percentages only once a question crosses the threshold. Nothing is more obviously fake than "100% of users chose B" on a sample of one. |
| **Move launch from Phase 10 to Phase 2.5** | This is the biggest improvement available to you. Put ten students on the bare practice engine the week it works. Everything from Phase 3 onward should be shaped by what you watch them do, not by what the PRD guessed a year ago. |

**Revised sequence:**

```
Phase -1  Git, branches, Netlify preview deploys, CLAUDE.md
Phase  0  Lock the stack (done — Section B)
Phase  1  Normalize data + verify-bank script
Phase  2  Practice engine MVP (with autosave/resume + stat collection)
Phase 2.5 LAUNCH TO 10 STUDENTS ← moved up
Phase  3  Polish: dark mode, responsive, speed, stat display
Phase  4  Landing page + teacher profiles + Telegram booking
Phase  5  Mocks (generated from the bank + exam session runtime)  ← was not in your list
Phase  6  Vocabulary
Phase  7  Past papers (Math first, then English, 3–4 tests, labelled)
Phase  8  Video courses
Phase  9  AI: "explain more simply", cached, capped
Phase 10  Bluebook annotation layer (highlighting, notes, draggable divider)
```

Mocks moved ahead of vocabulary and past papers because they are nearly free — 25 of them come out of a query — and because a full-length adaptive mock is the single most valuable thing your platform can offer a student six weeks out from a test date.

---

## H. Cost

At 12,000 UZS/USD.

| Item | USD/mo | UZS/mo |
|---|---|---|
| Netlify free (commercial use permitted) | $0 | 0 |
| Supabase free | $0 | 0 |
| Clerk free (to 50,000 users) | $0 | 0 |
| Groq free (Phase 9, cached) | $0 | 0 |
| Web Speech TTS · YouTube hosting | $0 | 0 |
| Domain (annualized) | ~$1 | ~12,000 |
| **Total** | **~$1** | **~12,000 UZS** |

Netlify Pro is $19/mo (228,000 UZS) if you outgrow the free tier — you'll know because builds start failing on credits, not because anything breaks for students.

---

## I. Open items

- **Desmos.** Still unresolved and still commercial-use-restricted. Email their partnerships team; it costs one email. Until it lands, ship Math with no graphing calculator rather than shipping on a non-commercial key.
- **Uzbek privacy policy.** Cite the **March 2026 amendment** to Article 27-1, not the 2019 text. Localization is now conditional, not absolute.
- **The 46 scoring curves** are image-only pages. Transcribing all 46 is roughly 15 hours of manual work. Worth doing *only* for the paper tests you actually publish, and only for scoring those paper tests — never for estimating digital scores.
- **`PAPER SAT FILES` index error** at entries 33/34 (December 2019). Correct the page boundaries when you slice it.

---

## J. The one thing to do first

Nothing has changed here since v1: **write the normalization script.** One file, no framework, no UI. Flatten both schemas into one shape, extract all 4,163 base64 images to `.webp`, fix the `Cross-Text Connections` / `Cross-text Connections` split and the three trailing-space skill names, drop the 4 duplicate `external_id` groups, and finish by running `verify-bank` over the result.

You now know two things you didn't yesterday: 2,295 of the pages you uploaded need no work at all, and 25 full mock exams are already sitting inside a database you already own. Both of those savings only become real once the data is in one shape.
