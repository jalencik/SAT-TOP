# Your assignment: the SAT TOP landing page, and the admin screens that edit it

## Context (read this first)

SAT TOP is a Digital SAT practice platform for Uzbek students aged 13–18, mostly on
phones, on Uzbek mobile data. **Read `CLAUDE.md` now.** Then open
**`LANDING-PAGE-SPEC.pdf`** in this folder — it is the founder's own 100-page
specification, and the landing page section is the part you must follow. It is the
authority on structure. You may improve the craft; do not invent a different page.

**You are in an isolated git worktree**, branch `landing-page`, cut from `development`
at `23cf2c8`. Other sessions are working in sibling folders. **Do not touch sibling
folders, never commit to `development`, only push to `origin landing-page`.**

Run `npm install` first. `.env.local` is already here — never commit it, never print its
contents, never paste a key into a file under `src/`.

## The bar

The founder's words: it must not look like AI slop. It should feel professional and
comforting, and it should be good enough that a student who would skip 99% of landing
pages stops and reads this one.

That means the failure mode to avoid is not "ugly" — it is **generic**. A page that
could belong to any SaaS company has failed even if every element is neatly aligned.

## What already exists — use it, do not invent replacements

Real, verified assets are already in the repo:

- **Three real teacher photos**: `public/teachers/ulugbek-nishonov.png`,
  `jahongir-boltayev.png`, `omadbek-abdumannobov.png`
- **Existing sections** in `src/components/landing/`: `Hero`, `Results`, `Comparison`,
  `Features`, `Teachers`, `Courses`, `Footer`, assembled by `src/app/page.tsx`
- **Verified statistics**: 15 students, average score 1,399, average improvement
  +111 points. These were checked against the source testimonials — the 15 testimonial
  scores average to exactly 1,399. **Do not round, inflate, or restate these numbers.**
  If you present a statistic, it must trace to the spec or the database.

## Hard rules on content

1. **Never invent a testimonial, a name, a score, or a student outcome.** Fabricated
   social proof is the one failure here that could actually harm the business.
2. If the spec does not give you copy for something, write copy that claims only what
   is true, or leave the section out and say so in your report.
3. Prices change. Do not hardcode promotional pricing into components — it belongs in
   the database (see below).

## Anti-slop checklist — every one of these is a defect

- Three feature cards with generic icons and one-word headings ("Fast", "Smart",
  "Reliable")
- Copy that could describe any product: "Unlock your potential", "Take your prep to
  the next level", "Everything you need to succeed"
- A gradient blob background with no meaning
- Emoji used as iconography in a section heading
- Stock-photo-shaped placeholder blocks where the real teacher photos should be
- Centred hero, centred subtitle, centred button, centred everything, with no visual
  hierarchy beyond font size
- Claiming a number the data does not support
- Animation that moves things for the sake of movement rather than to direct attention

## What good looks like here

- The value is specific and local: real Uzbek students, a real average score, real
  teachers with faces and names. Lead with the concrete, not the abstract.
- Typography does the work. The app already loads Unbounded (headings) and Onest (body)
  and defines its palette in `src/app/globals.css` — use the existing design tokens
  (`bg-canvas`, `text-text-2`, `border-divider`, …), never raw hex.
- The page now has a **light and dark theme** (`data-theme` on `<html>`, toggled in
  Settings). The landing page must be correct and attractive in **both**. Check both
  before you call anything done.
- Mobile first. Most visitors arrive on a mid-range Android phone. 44×44px minimum tap
  targets. Test at 390px wide before you test at 1440px.
- Every image needs explicit width/height or aspect ratio so the page does not jump
  while loading on slow mobile data.

## Second deliverable: make the content admin-editable

The founder must be able to change this page without a developer. Today the teacher
profiles, testimonials, and course pricing are hardcoded. Move them into the database
and build the admin screens that edit them.

- Add a migration creating storage for landing content (a `site_content` table keyed by
  section holding JSON is fine, or dedicated tables — your call, but justify it).
  **Never edit a migration that has already run; always add a new one.**
- Seed it from the real values currently in the code and the spec, so the live page does
  not change appearance when you switch it over to the database.
- Build the admin editing screens under `src/app/app/admin/`. There is already a working
  pattern to copy: `src/app/app/admin/accounts/page.tsx` with
  `src/components/admin/AccountRow.tsx`, and server actions in `src/lib/admin.ts` that
  **re-check the admin role inside every action** — do the same. A server action is a
  public endpoint; the layout guard is not sufficient on its own.
- Editing must cover: teacher profiles (name, role, photo, blurb) and testimonials
  (name, score, quote).

**Scope change - courses are NOT yours.** An earlier version of this brief included
course pricing here. It has been removed: the `courses` table (title, subject,
teacher_name, price, currency, video_id, start_time_sec) and its `course_chapters` are
owned by the main session, which is building the admin CRUD for them at
`/app/admin/courses`. Two editors over one table is how contradictory migrations and
merge conflicts happen.

You may **read** from `courses` via the existing `getCourses()` in `src/lib/courses.ts`
if the landing page needs to display an "Available courses" section - that is expected
and fine. Do not write to it, do not add an editor for it, and do not add migrations
that alter it.

## Traps that have already bitten this codebase

- **Supabase silently truncates unbounded `.select()` at ~1000 rows.** Use
  `src/lib/supabase/fetch-all.ts` for anything that could exceed that. This shipped a
  real bug once already.
- **A `"use server"` file may only export async functions.** Exporting a constant from
  one fails the production build but passes typecheck and lint — see
  `src/lib/support-topics.ts` for the workaround.
- **`npm run dev` caches its module graph.** After adding a new file, a running dev
  server can report "Module not found" for a file that exists. Restart it before you
  believe the error.

## Verify by using it, not by reading it

Green checks prove very little here — four real bugs shipped through clean
typecheck/lint/build in this project and were only caught in a browser. Before you say
you are done:

- [ ] `npm run typecheck && npm run lint && npm run build` all clean
- [ ] The page loads with zero console errors
- [ ] It looks right in **light and dark**, at **390px and 1440px**
- [ ] Every statistic on the page traces to the spec or the database
- [ ] An admin can change a teacher's name, a testimonial, and a price through the UI,
      and the change is visible on the public page afterwards
- [ ] A non-admin cannot reach or invoke any of the editing actions

## When you think you're done — run this self-review before saying so

```
This work is finished. Act as a reviewer who did not write it and is looking
for reasons to reject it.

1. Run typecheck, lint and build. Paste all output.
2. Screenshot the full page in dark and light, at 390px and at 1440px.
3. List every number and every claim on the page, and for each one name the
   file, table, or spec page it comes from. Anything you cannot source is a
   defect - say so.
4. Go through the anti-slop checklist item by item and answer honestly.
5. Prove a signed-out visitor and a signed-in non-admin cannot invoke the
   content-editing server actions.
6. Name the two weakest parts of what you built and why.

Report problems rather than papering over them.
```

## When you're done
Push: `git push -u origin landing-page`. **Do not merge into `development` yourself and
do not remove this worktree** — report that it is ready and let that happen from the
main repo folder after review.
