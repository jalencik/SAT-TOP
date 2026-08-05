# Your assignment: Phase 4 — Landing Page

## Context (read this first)

SAT TOP is a Digital SAT practice platform for Uzbek students aged 13-18, mostly on
phones on slow mobile connections. Read `CLAUDE.md` in this folder now.

**You are in an isolated git worktree.** This folder is checked out on branch
`phase4-landing-page`, created from `development`. Phase 1 (question bank, 3,287
questions in Supabase) is done. **Three other Claude Code sessions are working in
parallel** in sibling folders on their own branches (Phase 2 practice engine, Phase 5
mocks data, Phase 6-8 vocabulary/video/past-papers). This is deliberate — do not touch
sibling folders, never touch `development` directly, only push to
`origin phase4-landing-page`.

Your work is almost entirely disjoint from the other three sessions — you're editing
`src/app/page.tsx` and new marketing components, not the `/app` route tree the other
sessions touch. Conflicts should be rare. Still: change at most 2 files per response
(CLAUDE.md non-negotiable #1), run the validation loop after every change, commit often.

## Your goal

A public page that makes a student or parent trust SAT TOP within ten seconds.
Budget: three to five days.

## The numbers — use these exact figures, nothing else

Recomputed from 15 documented students. Do not use any other numbers you might infer
from context — these are the verified ones:
- Average score: **1,399** · Median: 1,400 · Highest: 1,500 · Lowest: 1,240
- Average improvement: **+111 points** (median +110, range +70 to +150)
- Average score before starting: 1,288
- National average, College Board Class of 2025: 1,029
- **Your students score 36% above the national average**

**Do not publish** "27.27% above average" (implies a baseline of 1,100 that doesn't
exist) or "1400-1560" (no student scored 1,560). Always show the sample size — "15
students, average +111 points" is more convincing to a skeptical teenager than any round
number, because it's specific enough to check.

## Sections, in order

1. **Hero.** "Reach your Summit with SAT TOP Community." Mountain logo, large,
   left-aligned (not centered). One sharp background image or none — no blurred photo
   with a gradient overlay. Subheading: real-exam-style mocks, built-in calculator, an
   SAT community. **Do not mention AI study plans** — that feature was cut; promising it
   here while it doesn't exist in the app is the exact trust-break the project's own UX
   audit warns about.
2. **Results.** The 15 students, set large, flush left, with real testimonials in Uzbek.
   This is the strongest asset — nobody else in this market publishes verified outcomes.
   Give it more space than feels natural.
3. **Comparison.** 1,399 vs national 1,029. One clean bar comparison, source and year
   labeled.
4. **Features.** Six items, monochrome icons, one accent color (yellow) — not
   rainbow-colored, that's a template signature. Replace the deleted AI-planner feature
   with: *"Your mistakes, organized — every question you miss is grouped by skill so you
   know exactly what to drill next."*
5. **Teachers.** Photo, real SAT score, students taught, verified results. One button:
   Book a lesson → opens `t.me/SAT_Top_admin` with a prefilled message. No booking
   system, no calendar, no payments.
6. **Courses.** Course cards with real prices. Each Enroll button opens Telegram. Never a
   dead button, never a fake checkout.
7. **Footer.** Privacy policy, terms, College Board disclaimer, Instagram, Telegram.

## The privacy policy

Ask yourself (i.e. write it) with this instruction:
> Write a privacy policy for an Uzbek educational website, referencing the Law on
> Personal Data as AMENDED IN MARCH 2026. The 2019 absolute data localisation
> requirement was relaxed: most personal data may now be stored abroad where the
> destination provides adequate protection or under approved contractual clauses. Only
> biometric and genetic data must remain in-country. State plainly what is collected
> (email, name, practice answers, scores), why, who processes it (Clerk for sign-in,
> Supabase for storage), how long it's kept, and how a user requests deletion. No GDPR
> language, no Delaware law, no US jurisdiction.

Add a footer line: not affiliated with or endorsed by the College Board.

## Design system (from CLAUDE.md, do not deviate)

```
canvas #0A0C10 / surface #141820 / divider #242A35 / input-border #5C6880
text #F2F4F7 / text-2 #98A2B3 / text-3 #8792A6
blue #3D7BFF / blue-button #2450C7 / yellow #FFC53D / green #3DD68C / red #FF6B6B
```
Fonts: Unbounded (numbers/headings), Onest (everything else). Radius: 2px on controls, 0
on tables. No gradients, no glassmorphism. Yellow at most twice per screen.

**The eight things that read as "average AI website"** — avoid all of them: the
indigo-to-violet gradient; Inter at default weights; slate-900/800/400 dark palette;
`rounded-xl` everywhere; centered hero over a blurred photo with overlay; generic glyphs
(rocket, lightning bolt, gear) standing in for meaning; glassmorphism/`backdrop-blur`;
round claims like "TOP 1%". Instead: asymmetric, left-aligned editorial layout, real data
as the ornament.

## Done when
- [ ] Every published statistic matches the verified numbers above exactly
- [ ] No mention of AI study plans anywhere
- [ ] Every button either works or isn't a button (no dead buttons)
- [ ] Teacher and course buttons open Telegram correctly
- [ ] Privacy policy cites the March 2026 amendment
- [ ] The page reads correctly at 375px wide with no overflow
- [ ] `npm run typecheck && npm run lint && npm run build` all pass, output pasted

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
Push: `git push -u origin phase4-landing-page`. **Do not merge into `development`
yourself, and do not delete or `git worktree remove` this folder yourself** — tell the
user (or the orchestrating session) it's ready, and let that happen from the main repo
folder after review.
