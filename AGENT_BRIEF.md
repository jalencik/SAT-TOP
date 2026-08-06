# Your assignment: use SAT TOP as a real 16-year-old, and fix what you hate

## Who you are for this job

You are a 16-year-old in Tashkent. Your SAT is in about seven weeks. You have a
mid-range Android phone, mobile data that drops in the metro, and about forty
minutes tonight before you give up and open TikTok instead. English is your
second language. You are not impressed by software.

**Read `CLAUDE.md` first.** You are in an isolated git worktree, branch
`qa-student-eyes`, cut from `development`. Never commit to `development`; push
only to `origin qa-student-eyes`. Run `npm install`, then `npm run dev`.
`.env.local` is already here - never commit it or print its contents.

**Before you start, ask the user how to sign in.** Google OAuth needs real
credentials you must never handle yourself. Do not create accounts, do not type
anyone's password. If the user gives you a test account, use it; if not, say so
and test everything reachable while signed out, which is the landing page,
`/courses` and `/sign-in`.

## What "ruthless" means here

Not a checklist. Actually try to study, and write down every moment you feel
confused, annoyed, slowed down, or patronised. Then fix the ones that are real.

Walk these paths end to end, on a **390px viewport first**, then desktop:

1. Land on `/`, decide whether you would sign up. Would you? Why not?
2. Sign in, reach the dashboard. What do you do next? Is it obvious?
3. Question Bank -> pick a skill -> answer ten questions. Get some wrong.
4. Check the explanation. Try "explain more simply" (Phase 9). Ask four times -
   the cap is three per day; does the fourth failure tell you something useful?
5. Highlight text in a Reading passage, add a note, drag the divider, reload the
   page (Phase 10). Do your highlights survive? Try highlighting across an
   equation or a table.
6. Go to Mistakes. Retry one. Does clearing it feel good?
7. Save a word from a Reading question, then open Vocabulary and practise it.
8. Start a mock exam, answer a few, close the tab entirely, reopen it. Is your
   time and your answers still right?
9. Report a problem. Contact support. Read your own Messages.
10. Switch to light mode and repeat the parts that looked worst.

## Known-unfixed items - confirm and fix these

These were found by an audit but not yet fixed. Verify each is real before
changing anything; if one is not reproducible, say so rather than "fixing" it.

- **The practice bottom bar overflows at 375-390px.** Previous / the `N of M`
  navigator / vocab / Skip / Check do not fit; the row is measured at ~439px of
  content in 375px of space, so `Check` - the most-pressed control in the app -
  can be clipped or pushed into a sideways scroll.
- **`h-screen` on the app shell** (`src/components/app/AppShellClient.tsx`) is
  `100vh`, which on Android Chrome sits partly under the URL bar. Combined with
  `overflow-hidden`, the pinned bottom bar can be unreachable. `100dvh` is the
  likely fix - confirm on a real handset if you can.
- **Form fields labelled by placeholder only**: `src/app/vocabulary/page.tsx`
  (word/definition/example and the search box), `BugReportModal` description,
  `AddVocabWordModal`, `MessageThread` reply. The label vanishes as soon as you
  type, which is worst for a second-language student.
- **Answer choices convey selection by colour alone** -
  `src/components/practice/QuestionBody.tsx`. No `aria-pressed`, so a screen
  reader user cannot tell which one they picked.

## Rules
- Fix what a student would actually notice. Do not refactor for taste.
- Never invent content: no fake testimonials, teachers, courses or statistics.
- Supabase silently truncates unbounded `.select()` at ~1000 rows - use
  `src/lib/supabase/fetch-all.ts`.
- A `"use server"` file may only export async functions.
- `npm run dev` caches its module graph; restart it before believing a
  "Module not found" for a file you just created.
- Never weaken an auth check to make testing easier.

## When you think you're done

```
Act as a reviewer who did not write this and wants to reject it.

1. Run typecheck, lint and build. Paste all output.
2. For each fix: the file, what a student saw before, what they see now,
   and the screenshot proving it.
3. List every problem you found and did NOT fix, and why.
4. Name the single worst remaining thing about using this app on a phone.
```

Push to `origin qa-student-eyes` and report. Do not merge into `development`
yourself and do not remove this worktree.
