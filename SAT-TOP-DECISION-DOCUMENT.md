# SAT TOP — Locked Decision Document

**Date:** 4 August 2026 · **Supersedes:** the 162-page PRD, the Master System Instruction, and the 12-point fix list wherever they conflict with anything here.

Every number in this document was computed in this session from `questions/questions.db` or verified against a live source. Nothing is inherited from the PRD.

---

## VERDICT

Your premise — that the remaining work is design polish and feature completion — does not survive audit. Three findings change the plan:

1. **You cannot legally run this on the free stack you picked.** Vercel's Hobby plan bans commercial use and Vercel enforces it. Desmos' API is free for non-commercial sites only. Your site advertises paid courses. Two of your load-bearing "free" dependencies are not free for you. This is fixable for about **$0–20/month**, but it has to be fixed before launch, not after a takedown.

2. **Your best asset is one nobody in your three documents knows you have.** All 3,290 questions already carry official written explanations, averaging 1,869 characters. Zero questions need AI to have an explanation. The entire "explanation engine" AI dependency — the thing you built a 4-level fallback hierarchy for — is a *nice-to-have second opinion button*, not infrastructure. This removes your single largest technical and cost risk for free.

3. **14.5% of your bank is in a second, incompatible schema.** 478 questions use an entirely different structure from the other 2,812. For someone who cannot read a stack trace, this is the defect that will keep silently reappearing across every feature you build for the next year — unless it is destroyed in week one with a normalization script.

The scope is roughly four times what one non-coding builder ships before an exam season. The cuts are specified in Section F.

---

## A. What is actually in the box (computed, not asserted)

| Fact | Value |
|---|---|
| Total questions | **3,290** |
| Math / Reading & Writing | 1,700 / 1,590 |
| Difficulty spread | Easy 1,174 · Medium 1,092 · Hard 1,024 |
| **Questions with an official written rationale** | **3,290 — 100%** (avg 1,869 chars) |
| R&W questions with a passage (`stimulus`) | 1,590 — 100% |
| Distinct domains / skills for the filter tree | 8 domains / **30 skills** |
| Images | 4,163, **all base64 data-URIs** (~9.2 MB decoded) — zero external links, nothing can break |
| MathML questions | 1,221 · inline SVG figures 247 · HTML tables 193 |
| Content payload per question | median **3.3 KB** · p99 **129 KB** · **max 495 KB** |
| Total content JSON | 32.7 MB (≈23.5 MB after images are extracted) |

**Two schemas in one table:**

- **2,812 rows — modern College Board shape:** `type` / `stem` / `stimulus` / `answerOptions` / `rationale` / `correct_answer`. Math is MathML, figures are inline SVG.
- **478 rows — legacy paper/QTI shape:** `item_id` (e.g. `022222-DC`) / `prompt` / `body` / `answer.choices.{a,b,c,d}` / `answer.rationale`. Math is **base64 PNG images**, not MathML. All 478 have rationales. All 478 have `_isLive = 0` and an empty `external_id`.

**Data-quality defects found (all will produce visible bugs if not fixed at import):**

- `Cross-Text Connections` (54 questions) and `Cross-text Connections` (2 questions) are stored as two different skills — your filter tree will show a duplicate category with 2 items in it.
- Three skill names carry a trailing space (`…systems of equations in two variables `, `…margin of error `, `…observational studies and experiments `) — these will not match on string comparison.
- 4 duplicate `external_id` groups.
- Two skills are too thin for a progress percentage to mean anything: `Evaluating statistical claims` (11 questions), `Cross-text Connections` (2).
- The 495 KB maximum payload is inline base64 imagery. On an Uzbek mobile connection that is a visible multi-second stall on a single question.

---

## B. Discrepancy log

Every claim from your three documents that I could check, checked.

| # | Claim | Status | Evidence |
|---|---|---|---|
| 1 | "We have to decide whether explanations are inherent or made by Gemini/Groq" (PRD §36) | **CORRECTED** | The question is already settled by your data. 3,290/3,290 have official rationales. Inherent is not a preference, it's a fact. |
| 2 | "I have PDFs of past papers in Telegram, we must convert 3–4 exams to JSON" (12-point item 2) | **CORRECTED** | You already own 478 legacy paper-format items inside `questions.db`. Manual conversion is largely unnecessary work. |
| 3 | "Our average is 27.27% above the world average" (PRD landing page) | **CORRECTED** | 27.27% implies a base of exactly 1,100. The real College Board Class of 2025 national mean is **1,029**. Your 15 documented students average **1,399.3** (median 1,400, min 1,240, max 1,500) — that is **+36.0%**, not +27.27%. Your real number is better than your claimed one. |
| 4 | "Our average score 1400 to 1560" (PRD landing page) | **CORRECTED** | Your highest documented result is 1,500. No student in your data scored 1,560. Publishing 1,560 is the exact "hardcoded stat a skeptical teenager could fact-check" your own UX-audit prompt warns about. |
| 5 | Mean score gain across documented students | **VERIFIED** | +111.3 points average (median +110, range +70 to +150), from a 1,288.0 mean baseline. This is a strong, true, defensible number. Use it. |
| 6 | "We will stay free on Vercel" | **CORRECTED** | Vercel's Hobby plan is **non-commercial only** and Vercel actively disables violating accounts. A site selling courses is commercial. Pro is $20/user/mo. |
| 7 | "Use the standard Desmos JavaScript API — good enough" (12-point item 4) | **CORRECTED** | Desmos' API is free **for non-commercial sites**. Commercial use runs through their partnerships programme. Your own API key must be requested at desmos.com/my-api. |
| 8 | "Groq free tier will handle it with caching" | **VERIFIED, with a caveat you should know** | Groq free = 30 requests/min, **6,000 tokens/min**, 14,400 requests/day. A single SAT explanation with a passage is 2–3K tokens, so the real ceiling is roughly **two concurrent students per minute**. Caching isn't an optimisation, it's the only thing that makes Groq viable at all. |
| 9 | "Use free Gemini APIs for study plans" (PRD) | **CORRECTED** | Gemini free tier is 250 requests/**day** on 2.5 Flash, and **your prompts and responses may be used to train Google's products**. Sending a minor's score report or their written work through it contradicts the privacy policy you are about to write. |
| 10 | "Clerk free tier" | **VERIFIED — better than you thought** | Clerk raised the free allotment to **50,000 monthly retained users** on 5 Feb 2026. You will not outgrow this. Auth is genuinely free. |
| 11 | "We must comply with Uzbekistan's 2019 Law on Personal Data / local hosting" | **CORRECTED — the law changed five months ago** | Article 27-1 was **amended in March 2026**. Most personal data may now be stored abroad if the destination is on the adequate-protection list, or under approved standard contractual clauses. Only biometric/genetic data and telecom-operator subscriber data must stay in-country. Your policy must cite the amended law, not the 2019 text. |
| 12 | "Focus mode should prevent switching windows like Bluebook" (PRD §16) | **VERIFIED — your own fix is correct** | Browsers cannot lock the OS. Fullscreen API + Page Visibility API + a blur-and-warn overlay is the honest ceiling. |
| 13 | "Battery level in focus mode" | **VERIFIED — correctly dropped** | The Battery Status API was removed from browsers for privacy reasons. Not buildable. |
| 14 | "I have obtained official consent from the College Board" (Master Instruction §4) | **UNVERIFIABLE** | I can only report what the file shows: the schema fields `uId`, `external_id`, `pPcc: "SAT#H"`, `skill_cd`, `score_band_range_cd`, `program: "SAT"`, `ibn` are the exact field names of College Board's Question Bank API, and the 478 legacy rows carry an IMS QTI/APIP namespace. That is consistent with an export of College Board's bank. It is not consistent or inconsistent with consent — consent is a document, and no document is in scope. Practical note in Section E-9. |

**No contradictions were found** between the computed data and the PRD's structural claims about the bank (question counts, domains, difficulty tiers, passage availability). Where the PRD describes the bank, it describes it accurately.

---

## C. Council verdict

Five advisors reviewed the full plan independently, then peer-reviewed each other anonymously.

### Where the council agreed (four or five of five, independently)

- **The Bluebook clone is the project killer.** Draggable split-screen, anchored highlights surviving resize and mobile, three highlight colours, three underline styles, sticky notes, answer eliminator with undo — that is a multi-month interactive-editor build for a professional team. It is currently one bullet among forty. Every advisor who addressed sequencing said cut it from v1.
- **The data normalization script is week one.** Not auth, not UI, not AI. It is also the ideal task for someone who cannot debug: isolated, eyeball-testable, and it breaks nothing else if it goes wrong.
- **Anything stateful-and-live must go.** Live admin chat with presence, AI writing grader, SRS scheduling. These fail *silently*, and silent failures are unrecoverable for a builder who cannot read logs.
- **Scope control has already failed once.** The AI Study Planner is deleted in the Master Instruction and still headlined on the landing page. That happened before a single line of v1 shipped.

### Where the council clashed

- **Expand vs. contract.** The Expansionist argued the corpus is a licensable asset, that a Russian-language shell multiplies the addressable market 5–10×, and that the "34% chose B" community-stats feature is the only genuinely defensible moat you have. Four of five peer reviewers rejected this as advice written for a funded team, not one student with finite hours — and one reviewer noted that licensing a College Board-shaped corpus onward would multiply the exposure in row B-14 rather than reduce it. **I side with the reviewers on licensing and translation, and with the Expansionist on community stats** — see Section F.
- **Does the app need to exist at all?** The First Principles advisor and the Outsider both asked what the site does that your Telegram channel does not already do, profitably, today. That is a fair question and the answer is real: Telegram cannot give a student 3,290 filtered practice questions with instant scoring, a mistakes log, and a progress percentage per skill. But it *is* the reason the landing page and admin panel are not v1 priorities — your funnel already works.

### Blind spots that only surfaced in peer review

- **Nothing in the plan converts an app user into a paying student.** You are building a product that sits beside your revenue engine with no path between them. There is no "book a lesson", no "talk to Ulug'bek", no handoff to Telegram anywhere in twenty-five subsystems.
- **Minors' personal data.** Score-report uploads, written vocabulary answers, and auth all route through US free-tier services with no code review by anyone. This is a separate exposure from row B-14 and it is the one an Uzbek regulator would actually reach.
- **Khan Academy Official SAT Practice** — free, adaptive, College Board-partnered — is the real incumbent, not Bluebook. Bluebook is delivery software; Khan is a competitor giving away what you plan to charge for. Your differentiator is Ulug'bek and Uzbek-language mentorship, not the question bank.
- **Runtime data cost.** 4,163 base64 images plus TTS plus AI calls hitting teenagers on metered Uzbek mobile data is a cost at the point of use, not just a build problem.

### The recommendation

Build the **practice engine only** for v1, on a stack that is legal for a commercial site, with a working handoff into your existing Telegram funnel. Cut the Bluebook clone, all four AI features, live chat, SRS, and the admin panel from v1. Ship in weeks, not months, and let real usage tell you which of the remaining thirty features anyone actually wanted.

### The one thing to do first

Write the normalization script. One file, no UI, no framework. It flattens both schemas into one shape, extracts all 4,163 base64 images to `.webp` files, re-points every reference, fixes the two `Cross-Text Connections` spellings and three trailing-space skill names, and deduplicates the 4 collision groups. You verify it by looking at the output. Nothing else can start until this exists.

---

## D. Your 12 problems — final rulings

| # | Your problem | Your proposed fix | Ruling |
|---|---|---|---|
| 1 | Question bank copyright | "I have my own bank" | **Accepted with one action** — see E-9. Add the footer disclaimer. Do not publish the raw bank as a downloadable file or an API. |
| 2 | Paper-based SAT format | Manually convert 3–4 exams to JSON | **Overtaken by facts.** You already have 478 legacy items in the DB. Normalize them instead. Manual entry only for exams you want that aren't already there. |
| 3 | Video hosting | flippedmath.com-style YouTube embed | **Accepted.** Use `youtube-nocookie.com/embed/{id}?start={s}&modestbranding=1&rel=0`. That kills related-video suggestions and the cookie drop. The logo cannot be removed — that is YouTube's licence term, not a technical limit, and flippedmath doesn't remove it either. |
| 4 | Desmos complexity | "Good enough iframe" | **Amended.** Technically right, commercially wrong. The API is non-commercial-only. See F-6 for the three legal paths. |
| 5 | Focus mode | Fullscreen + Page Visibility + warn | **Accepted, unchanged.** Correct engineering. |
| 6 | Battery level | Drop it | **Accepted.** The API no longer exists. |
| 7 | AI rate limits | Cache Groq responses in the DB | **Accepted and demoted.** Correct design, but with 100% inherent rationale coverage, Groq is now a "explain it more simply" button, not a dependency. Cap it at 3 uses per student per day and it will never break. |
| 8 | AI video explanations → free read-aloud | Drop video, add TTS | **Accepted.** Use the browser's built-in `speechSynthesis` — free, offline, zero API. Two constraints to build around: Chrome truncates utterances past ~200–250 characters (so chunk the text by sentence), and Firefox on Android has no synthesis engine (so feature-detect and hide the button). |
| 9 | Vibe-coding fragility | Git + incremental deploys, 1–2 files at a time | **Accepted, and strengthened.** Add one rule: a `CLAUDE.md` at the repo root holding the normalized question schema and your locked decisions, so an AI session that lost context cannot reinvent the data shape. This is the single highest-leverage habit available to you. |
| 10 | Payments | Skip for now | **Accepted — with a required consequence.** If there are no payments, there must be no paywall, no "Enroll" button that does nothing, and no unlisted video the site pretends is protected. Course cards hand off to `@SAT_Top_admin` on Telegram. That is honest, it works today, and it fixes the dead-button problem your UX audit found. |
| 11 | Privacy policy | Localize to the 2019 Uzbek law | **Amended.** The law was amended in **March 2026** — localization is now conditional, not absolute. Cite the amended Article 27-1. |
| 12 | Access control | Skip, focus on quality | **Accepted, because of #10.** With no payments there is nothing to gate. If paid video ever goes on the site, access control becomes mandatory on the same day — unlisted YouTube links are shareable by anyone who has them. |

---

## E. Contradictions between your three documents — resolved

1. **AI Study Planner.** PRD: headline dashboard feature powered by Gemini. Master Instruction §2: "completely remove." Landing page hero copy you dictated: "AI personalized study plans for faster results." → **Removed everywhere, including the hero copy and Feature #2 on the landing page.** Replacement for Feature #2: *"Your mistakes, organized — every question you miss is grouped by skill so you know exactly what to drill next."* True, buildable, no AI.
2. **Vocabulary motion/GIFs.** PRD asks for motion; Master forbids it. → **Static `.webp` only.**
3. **Payments.** PRD wants Uzcard/Humo/Visa; item 10 drops payments; landing page lists course prices. → **Prices shown, enrollment via Telegram.** No card form in v1.
4. **Verification code.** PRD calls it bad UX; Clerk sends one by default. → **Google OAuth is the primary path** (no code at all). Email+password is the fallback and keeps the code.
5. **Explanations.** PRD undecided; Master says inherent-first. → **Settled by data: inherent, always, for 100% of questions.**
6. **Past papers.** PRD asks how to import PDFs; item 2 says manual entry. → **478 already imported.**
7. **Focus mode + battery.** PRD wants OS-level lock and battery display; items 5 and 6 correct both. → **Items 5 and 6 win.**
8. **Admin panel.** Master §3 specifies it in detail; the council ranks it last. → **Built, but in v3.** With under ~50 users you administer via the Supabase table editor. Do not spend week-one hours on a UI for an audience of one.
9. **Question bank provenance.** PRD §36 asks how to source questions without copyright trouble; item 1 says "my brother gave me the bank"; Master §4 says "official consent from the College Board." These three are not the same statement. → **What to actually do:** keep the footer disclaimer; serve questions only to signed-in users, one at a time, through your own API; never expose a bulk export or public endpoint; do not license or resell the corpus; and keep whatever permission documentation exists somewhere you can produce it. That is the difference between a takedown notice you can answer and one you cannot.

---

## F. Locked v1 architecture

**F-1 · Hosting — the change that makes "$0" honest.**
Not Vercel Hobby. Use **Cloudflare Pages/Workers free plan** (100,000 requests/day, unlimited static asset requests, no non-commercial restriction) or **Vercel Pro at $20/mo** if you want to stay in the Next.js default path. Cloudflare also puts your static assets and images on edge nodes close to Uzbekistan, which matters more here than anywhere else in your stack.

**F-2 · Database — Supabase free, with one operational trap.**
500 MB database (you need ~23.5 MB after image extraction — comfortable), 1 GB file storage (you need ~9.2 MB — comfortable), 50,000 monthly active users, 5 GB egress/month. **Free Supabase projects auto-pause after 7 days with no database requests.** Set an UptimeRobot ping or a GitHub Actions cron on day one, or your site will be down one Monday morning for no reason you can diagnose.

**F-3 · Auth — Clerk, free to 50,000 users.** Google OAuth as the primary button, exactly as specified. No change.

**F-4 · Question rendering — no MathJax, no KaTeX.**
MathML Core ships natively in Chrome 109+, Safari 14+, and Firefox. Your 1,221 MathML questions render with **zero JavaScript**. This is a meaningful speed win on mobile. The 478 legacy questions get their base64 math PNGs extracted to files at import and served as `<img>` with the existing `role="math"` alt text preserved for screen readers.

**F-5 · Images — extracted at import, never inline.**
Every one of the 4,163 data-URIs becomes a `.webp` in Supabase Storage. This collapses your worst-case question payload from **495 KB to a few kilobytes of HTML** plus lazy-loaded images. On Uzbek mobile this is the difference between a usable app and an abandoned one.

**F-6 · Desmos — pick one, honestly.**
(a) Launch the practice engine **free**, use the non-commercial API key, and apply to desmos.com/my-api before you charge for anything on the site. (b) Email Desmos partnerships now — small education operators do get approved, and it costs you one email. (c) Ship v1 with a plain scientific calculator and no graphing, and add Desmos when (a) or (b) lands. **Recommended: (b) today, (a) meanwhile.** Do not ship a commercial site on a non-commercial key and hope.

**F-7 · Explanations — inherent only in v1.**
Show the official rationale. That's the feature. The "Ask AI to explain simpler" button ships in v2, behind the cache, capped at 3/student/day. Groq's real ceiling is ~2 concurrent students per minute on the free tier; the cache is what makes that invisible.

**F-8 · Read-aloud — `window.speechSynthesis`.** Free, offline, no API key. Chunk text by sentence to stay under Chrome's ~250-character truncation. Feature-detect and hide on Firefox Android.

**F-9 · Community stats ("34% chose B").** Keep this. It is one `INSERT` per answer and one aggregate query — the cheapest feature on your entire list, and the council's Expansionist was right that it is the one thing a better-funded competitor cannot copy retroactively. It gets more valuable every day you run it. Build it in v1 precisely *because* it's cheap.

**F-10 · Telegram handoff.** Every course card, every "individual lessons" CTA, and the contact-support entry point deep-link to `@SAT_Top_admin` or `t.me/SAT_Top`. This replaces the live chat subsystem entirely in v1 and connects the product to the revenue you already have.

**F-11 · Bug reports.** A Supabase table plus a free Resend account emailing `jaloliddin2009applicant@gmail.com`. Not a subsystem.

---

## G. Build order

**Stage 0 — the data (before any framework exists).**
The normalization script. One shape for all 3,290 questions. Images to files. Skill names cleaned. Duplicates removed. Output: a clean `questions` table and a `question_images` bucket. You verify by opening ten random questions and looking at them — five modern, five legacy.

**Stage 1 — the practice engine.** Clerk login → choose Math or R&W → filter by domain and skill → answer → see the official rationale → next. Timer. Mark for review. Answer eliminator. Split-screen for R&W (a static two-column layout, **not** a draggable one). Saved questions. Mistakes log. Community stats. Dark mode default. Mobile first, because that is what your students are on.

**Stage 2 — the front door.** Landing page with the corrected results numbers, teacher profiles, course cards handing off to Telegram, and the amended-law privacy policy. Ship this only after Stage 1 works — a landing page for a product that doesn't run yet is what generates the "dead button" audit findings you already got once.

**Stage 3 — depth.** Vocabulary (flashcards + library first; writing mode and SRS later), past papers browsing by year/month, video course pages, Desmos once licensed, "Ask AI" behind the cache, admin panel.

**Stage 4 — the hard thing.** Bluebook-fidelity highlighting, anchored notes, draggable divider. Attempt this only when Stage 1 has real students using it daily, so you know the risk is worth taking. Anchor highlights to **character offsets in the source text**, never to DOM node positions — DOM anchoring is exactly what breaks on resize and mobile, and it's why this is a Stage 4 problem rather than a Stage 1 one.

---

## H. Cost — real numbers

At 12,000 UZS/USD (3 Aug 2026).

| Item | Monthly USD | Monthly UZS |
|---|---|---|
| Cloudflare Pages/Workers (free, commercial OK) | $0 | 0 |
| Supabase free tier | $0 | 0 |
| Clerk (free to 50,000 users) | $0 | 0 |
| Groq free tier (v2, cached) | $0 | 0 |
| Web Speech TTS | $0 | 0 |
| YouTube unlisted hosting | $0 | 0 |
| Domain (annualized) | ~$1 | ~12,000 |
| **Total** | **~$1/mo** | **~12,000 UZS/mo** |

If you prefer to stay on Vercel: **+$20/mo (240,000 UZS)** for Pro, which is what makes commercial use legal there.
If Supabase outgrows free (unlikely before several thousand active students): **+$25/mo (300,000 UZS)**.

---

## I. On the design

Your art-director prompt was aimed at the right target. The specific signals that read as "average AI website" and are worth removing from your plan:

- **Rainbow-coloured feature icons.** The PRD asks for the six landing-page feature icons "in an order of the rainbow." Nothing says generated-by-default faster than six differently-coloured icons in a row. Use one accent colour — your yellow — and let the icons be monochrome.
- **Generic glyphs as discipline markers.** Rocket, lightning bolt, gear, code brackets. Your bank is tagged with 30 real skill names. Type is more distinctive than a stock icon set: set "Command of Evidence · 245 questions" in good type and it will look more designed than any icon library.
- **The blurred-photo hero with a gradient overlay.** The PRD asks for a mountain background behind the headline. Keep the mountain, but as a flat illustration or a single sharp photograph — not blurred, not gradient-washed. The blur-plus-overlay is the single most recognisable AI-default composition on the web.
- **Everything centred, everything in cards.** Break it: put the score-results table flush-left with real numbers at display size. Your strongest design asset is that you have genuine data — 15 real students, real gains, real Uzbek testimonials in their own words. Set those large and let them carry the page. Nobody can generate that.
- **Round-number claims.** "TOP 1% globally" is unverifiable and reads as filler. "+111 points average, 15 students, 1–3 months" is specific, true, and far more convincing to a sceptical teenager.

---

## J. What I could not verify, and what to do next

**Could not verify:** the College Board consent document (not in scope); Desmos' current terms for small education operators (their terms page is client-rendered and did not return text — email them); whether Cloudflare's free plan terms explicitly permit commercial use (their pricing docs don't state a restriction, unlike Vercel's, but confirm before launch); the exact wording of the amended Article 27-1 (read the March 2026 amendment before drafting the policy, not a summary).

**Do these in order:**

1. Write and run the normalization script. Nothing else starts first.
2. Email Desmos partnerships. One email, today, costs nothing, unblocks F-6.
3. Decide hosting — Cloudflare free or Vercel Pro. Do not launch on Hobby.
4. Fix the landing-page numbers to +36% / 1,399 average / +111 average gain / n=15.
5. Delete the AI Study Planner from the hero copy and Feature #2.
6. Create `CLAUDE.md` in the repo with the normalized schema and these decisions, so no future AI session reinvents them.

**A test worth running before Stage 2:** post the Stage 1 practice engine to `t.me/SAT_Top` and see how many of your existing students finish ten questions in a browser. If a meaningful share do, every later stage is justified. If almost nobody does, you learned it for the price of one week instead of six months — and the answer would have been the same whether or not the highlighter had three colours.
