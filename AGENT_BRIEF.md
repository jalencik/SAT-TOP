# Your assignment: Phase 8 (Video Courses) + Phase 6 (Vocabulary UI)

## Context (read this first)

SAT TOP is a Digital SAT practice platform for Uzbek students. Read `CLAUDE.md` in this
folder now.

**You are in an isolated git worktree**, branch `phase6-8-vocab-video`, created from
`development`. Phase 1 (question bank) is done. **Three other Claude Code sessions are
working in parallel** in sibling folders (Phase 2 practice engine, Phase 4 landing, Phase
5 mocks, Phase 7 past-papers) — do not touch sibling folders, never touch `development`
directly, only push to `origin phase6-8-vocab-video`.

**Important dependency note:** Phase 6's "collect a word" button is supposed to live on
the question screen, which Phase 2 is building in parallel right now and hasn't merged
yet. **Do the two things below in this order** so you're never blocked waiting on
another session:

## Part A — Phase 8: Video Courses (do this first, fully independent)

Goal: course pages that play lessons and hand enrollment to Telegram. Budget: 3-4 days.

- New migration: a `courses` table — `id, title, subject('math'|'english'), teacher_name,
  price, video_id, start_time_sec`. Never upload video anywhere — store only the YouTube
  video ID and a start time in seconds.
- Embed privately: `https://www.youtube-nocookie.com/embed/VIDEO_ID?start=900&modestbranding=1&rel=0`
  — this kills related-video suggestions and the cookie drop. The YouTube logo cannot be
  removed (licensing term, not a technical limit) — that's fine, flippedmath.com doesn't
  remove it either.
- One long video per course, many timestamp entry points — don't cut videos into clips.
- `/app/courses` (or wherever you land it — Question Bank/Mocks/Vocabulary nav items are
  being built by other sessions, so add your own "Courses" area) with Math/English tabs.
  Each card: course name, teacher, an **Enroll** button that opens
  `t.me/SAT_Top_admin` with a prefilled message. No payment form, no checkout, no fake
  paywall.
- Done when: course cards list real courses with real prices; videos play with no
  related-video suggestions; timestamp links jump to the right moment; every Enroll
  button opens Telegram; no dead buttons anywhere.

## Part B — Phase 6: Vocabulary (library/flashcards/rating, without the collect button)

Goal: students drill words. Budget: ~1 week. Build everything **except** the "collect
button" that's supposed to sit on the question screen — Phase 2 owns that screen and
hasn't merged yet. Instead, add a simple "Add word" input directly on the vocabulary page
itself for now, so the feature is testable standalone. Leave a clear `// TODO(phase2):
also expose this from the question screen once it merges` comment at the integration
point so whoever wires it up later knows exactly where.

- New migration: `vocabulary_words` (id, user_id, word, definition, example, status) and
  `vocabulary_progress` (word_id, rating, next_review_at). Every read filters by the
  signed-in user's id (CLAUDE.md non-negotiable #3) — this needs Clerk auth, so check
  whether Phase 2's auth has merged into `development` yet; if not, stub with a
  placeholder user id and note it clearly, don't block on it.
- `/app/vocabulary` with two areas: **Activate** (add words) and **Library** (search +
  count of saved words, "Start Practice" at top).
- **Flashcards.** Card shows the word; tapping flips it (animated) to reveal definition +
  example. Speaker icon pronounces it via `window.speechSynthesis` — free, offline, no
  API. Chrome cuts off speech past ~250 characters, so split text into sentences and
  queue them. Firefox on Android has no speech engine — feature-detect and hide the
  button when missing.
- **Rating.** Under each card: Hard / Medium / Easy / Never show again, with
  Previous/Next either side. Hard words come back sooner. "Never show again" removes the
  word permanently.
- **Picture mode.** Same flow with a static `.webp` image instead of the word — no GIFs,
  no video.
- **Writing mode (last, only if time remains).** Student types the definition; a local
  text-similarity check scores it (red <50%, yellow 50-85%, green >85%), then shows the
  real definition. Only call an AI API when the local score is genuinely ambiguous
  (~40-70%) — outside that range the local check is reliable enough. If you don't get to
  this, that's fine — it's explicitly the last piece.

Done when: adding a word works; flashcards flip and pronounce correctly; the speaker
button is hidden where speech isn't supported; ratings persist and "Never show again"
actually removes the word.

## Design tokens (from CLAUDE.md — use these, no raw hex)

```
canvas #0A0C10 / surface #141820 / divider #242A35 / input-border #5C6880
text #F2F4F7 / text-2 #98A2B3 / text-3 #8792A6
blue #3D7BFF / blue-button #2450C7 / yellow #FFC53D / green #3DD68C / red #FF6B6B
```
Fonts: Unbounded (numbers/headings), Onest (everything else). Radius 2px controls, 0
tables. No gradients, no glassmorphism. Every tap target ≥44x44px. Mobile-first at 375px.

## Rules
Change at most 2 files per response (CLAUDE.md non-negotiable #1). Run the validation
loop (`npm run typecheck && npm run lint && npm run build`) after every step, paste real
output, commit after every green loop. When a change touches the database, also run
`npm run verify-bank`.

## When you think you're done — run this self-review before saying so

Paste this to yourself and act on it honestly. Report first, don't fix in the same pass:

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

## When you're done
Push: `git push -u origin phase6-8-vocab-video`. **Do not merge into `development`
yourself, and do not delete or `git worktree remove` this folder yourself** — tell the
user (or the orchestrating session) it's ready, and let that happen from the main repo
folder after review.
