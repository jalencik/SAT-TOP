# Your assignment: study oneprep.xyz, then beat it where it matters

## Context

SAT TOP is a Digital SAT practice platform for Uzbek students. **oneprep.xyz is
the closest competitor** and the founder wants this product to be clearly better
- not louder, better.

**Read `CLAUDE.md` first.** You are in an isolated git worktree, branch
`competitive-edge`, cut from `development`. Never commit to `development`; push
only to `origin competitive-edge`. Run `npm install`, then `npm run dev`.
`.env.local` is already here - never commit it or print its contents.

## Part 1 - study the competitor honestly

Visit **oneprep.xyz** and go through it as a student would. Then write
`COMPETITIVE-ANALYSIS.md` in this worktree covering:

- What it does **better** than SAT TOP. Be specific and be honest - the useful
  half of this document is the half that stings. "Their question filtering is
  two taps and ours is five" is worth more than a page of reassurance.
- What it does worse.
- What it has that we do not, and for each: is it worth building, and why.
- What we have that it does not.
- Where its interface is faster or clearer, measured in taps and seconds, not
  adjectives.

Rules for this part: describe only what you actually observe. Do not copy its
text, its design, or its questions - we are not cloning it. Do not sign up with
anyone's real details or pay for anything. If a claim needs an account you do
not have, write "not verified, behind signup" rather than guessing.

## Part 2 - make three things measurably better

Pick the **three** highest-leverage gaps and close them in this worktree.
Prefer depth over breadth: three real improvements beat ten cosmetic ones.

Judge "leverage" by what actually keeps a student practising:
- Fewer taps between opening the app and answering a question.
- Faster first paint on a mid-range Android over slow mobile data.
- Something that makes a student come back tomorrow.

Before building anything new, know what already exists so you improve rather
than duplicate: 3,287 real questions with official explanations, filterable
practice with instant autosave, full adaptive mock exams with a server-owned
timer, Mistakes and Saved lists, spaced-repetition vocabulary, past papers,
video courses, an AI "explain more simply" button, Bluebook-style highlighting
and notes, streaks, and a session summary.

## Part 3 - performance

Measure before and after. On the practice screen and the landing page, record
first-contentful paint and total JavaScript transferred, throttled to Fast 3G
with a 4x CPU slowdown. Report real numbers. If a change does not move a number,
say so rather than claiming a "feel" improvement.

## Rules
- Never invent content: no fake testimonials, teachers, courses or statistics.
- Supabase silently truncates unbounded `.select()` at ~1000 rows - use
  `src/lib/supabase/fetch-all.ts`.
- A `"use server"` file may only export async functions.
- No new npm packages without asking the user first.
- Never weaken an auth check.

## When you think you're done

```
Act as a reviewer who did not write this and wants to reject it.

1. Run typecheck, lint and build. Paste all output.
2. For each of the three improvements: the measurement before, the
   measurement after, and the screenshot or trace proving it.
3. Which claims in COMPETITIVE-ANALYSIS.md did you verify yourself, and
   which are inference? Label every one.
4. What does oneprep still do better after your changes?
```

Push to `origin competitive-edge` and report. Do not merge into `development`
yourself and do not remove this worktree.
