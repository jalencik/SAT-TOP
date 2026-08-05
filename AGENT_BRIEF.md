# Your assignment: full audit pass over everything currently live

## Context (read this first)

SAT TOP is a Digital SAT practice platform for Uzbek students. Read `CLAUDE.md` now.

**You are in an isolated git worktree**, branch `audit-pass-1`, created from
`development` at commit `90fcc0d`. This includes the question bank, landing page,
vocabulary, video courses, and one past-paper sitting. **Other sessions are working in
parallel** in sibling folders (Phase 2 practice engine, another Phase 7 continuation) —
do not touch sibling folders, never touch `development` directly, only push to
`origin audit-pass-1`.

## Why this exists

A prior review pass (not by you) already found and fixed two real bugs that automated
checks (typecheck/lint/build/verify-bank) all missed: seeded rows with visible
"PLACEHOLDER" text shipping as if real, and a malformed URL crashing with a 500 instead
of a normal 404. Both were only caught by actually clicking through the app in a
browser. Your job is to do that systematically, using the master plan's own audit
prompt, across everything currently in `development` — before Phase 2 adds a lot more
surface area to review later.

## Do this

Start the dev server (`npm run dev`) and go through **every page currently live**:
`/`, `/privacy`, `/terms`, `/courses`, `/courses/[id]` (for any real course, and for a
garbage id to check error handling), `/vocabulary`, `/vocabulary/practice`.

For each page, run this audit (from the master plan's Reference tab) mentally as you
click through, then compile ONE combined report at the end:

```
Audit this from the perspective of a 13-18 year old opening it for the
first time on a phone, with no idea what this product is. Be blunt and
specific - name files and components, not impressions.

1. DEAD ELEMENTS. Click every button, icon and nav item. For each, does
   it do something, or is it dead? List every dead one.
2. LOST INPUT. Does anything lose typed input on refresh, back, or tab
   switch? Report as critical.
3. ORIENTATION. As a brand-new user with no history, does the screen make
   it obvious what to do next, or does it show someone else's data?
4. FALSE PROMISES. Does anything after sign-in contradict what the landing
   page promised? Any hardcoded stat a sceptical teenager could fact-check?
5. TAP TARGETS. List every clickable element under 44x44px.
6. CONTRAST. Compute actual ratios for every text/background pair in dark
   mode. Flag anything under 4.5:1 for body text or 3:1 for large text.
   Give the exact ratio, not "looks low".
7. TEMPLATE FILLER. Find every stock photo, blurred background, gradient,
   or generic icon used as decoration rather than meaning.
8. HIERARCHY. Find any screen where the most important action is visually
   weaker than something secondary.
9. 375px. Check for text overflow, collisions, or anything pushed off-screen.
10. HARDCODED VALUES. Find components using raw hex or pixel values instead
    of the design tokens.

Output ONE list, worst first, mixing everything by how much it would
bother a real teenager - not grouped by category.
```

Also specifically check, since these are exactly the class of bug the prior pass found:
- Any seeded/demo data anywhere that isn't clearly and honestly labeled as a real empty
  state (search the codebase and the database for words like "placeholder", "test",
  "dummy", "TODO", "lorem")
- Every dynamic route (`/courses/[id]`) with a garbage/malformed id — should 404
  cleanly, never 500
- Every external link (Telegram, Instagram) — does it actually go where it claims to?

## Rules
- **Do not fix anything yet unless it's a genuinely one-line, obviously-safe bug**
  (like the two examples above). For anything bigger or uncertain, report it — don't
  guess at a fix. This mirrors the master plan's own instruction: "Do not fix anything
  yet. Just report. I will choose what to fix."
- If you do fix something small, note exactly what and why in your report, and still
  run the full validation loop after.

## When you're done
Compile the single combined report (worst first) as your final message, run
`npm run typecheck && npm run lint && npm run build` and paste the output, then push:
`git push -u origin audit-pass-1`. **Do not merge into `development` yourself, and do
not delete or `git worktree remove` this folder yourself** — tell the user (or the
orchestrating session) the report is ready.
