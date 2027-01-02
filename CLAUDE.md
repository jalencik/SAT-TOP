# SAT TOP

Digital SAT practice platform for Uzbek students aged 13-18, most on phones
on slow mobile connections. Built on 3,287 questions that already have
official written explanations. The practice engine is the product.

The owner cannot read code or debug. Optimise every decision for
"one place to look when it breaks".

## Stack - do not change or add to this

- Next.js (App Router) + TypeScript + Tailwind. ONE app, UI and API together.
- Supabase (Postgres + Storage). Clerk for auth, Google OAuth first.
- Also live, server-side only: Groq (AI explain, src/lib/groq.ts) and Resend (bug-report email, src/lib/email.ts).
- Netlify hosting. Deploy from `main`; work on `development`.
- Math renders as native MathML. No MathJax, no KaTeX.
- No new npm packages without asking me first and saying why.

## Non-negotiables

1. Change at most 2 files per response. If more are needed, list them and stop.
2. Never edit files under /supabase/migrations that already ran. Add a new one.
3. Every DB read of user data filters by the signed-in user's id. No exceptions.
4. No secret keys in any file under /src. Server-only keys stay in env vars.
5. All student answers save to the server the moment they are given, never on unmount.
6. Every interactive element is at least 44x44 CSS pixels.
7. Mobile layout at 375px wide is built first, desktop second.
8. If a question renders wrong, fix the renderer - never edit question data to suit it.

## Data rules

- All questions live in ONE normalised shape. There is no "legacy format" in the app.
- Question images are files in Supabase Storage referenced by URL. Never base64 in the DB.
- Official rationales already exist for 100% of questions. Show them. AI never replaces them.

## Design tokens - use these, never raw hex in components

The design is "The climb" (chosen by the owner in December 2026, recoloured to
the owner's January 2027 design): a student is on the way up a mountain at
dusk, and the flag on the summit is their target score. The picture is drawn in
code by src/components/climb/ClimbScene.tsx (four stages: Base camp, The climb,
Final ridge, Summit push); the 30 "Daily practice" cards and the practice-test
covers are DayCard.tsx. The skies inside those drawings are gradients on
purpose: they are the owner's artwork. The rest of the UI stays flat.

Every colour is a token in src/app/globals.css, with one value for the dark
theme and one for the light one. The dark ones (plum and muted orange):

canvas #150E1F / surface #21172F / lift #2D2040 / divider #3E2E55 / input-border #8E7BA6
text #FFF6EC / text-2 #D9CBDC / text-3 #BBA9C5
blue (the accent, now orange) #F0A56F / blue-button #DF8749 / yellow #F6D47A / green #4ADE98 / red #FF8C8C

The same in both themes: bar #0F0A17 (the menu) / sun #DF8749 (the one main
button and the flag) / sky #F6DCC3 / math #79A8FF / rw #FF9176

Fonts: Unbounded (numbers and headings), Onest (everything else). Both are files
in src/app/fonts.
Radius: 6px on chips, 12px on controls, 14px on cards and answers, 0 on tables.
Cards have no border. The books in Materials keep the look of the printed pages.
No gradients outside the climb drawings. No glassmorphism. The orange main
button appears at most twice per screen.

## Validation loop - run before you say a task is done

After finishing any change, run these and paste the real output:

    npm run typecheck
    npm run lint
    npm test
    npm run build

Then state a verdict for each: PASS, FAIL, or NOT RUN.

- If any check FAILS: fix it and run all three again. Do not report success.
- If a check cannot be run: say BLOCKED and say why. Never guess the result.
- Never write "tests pass", "builds fine" or "done" without pasted output above it.
- If 3 fix attempts fail, stop and tell me what you tried. Do not keep going.

When the change touches the database, ALSO run `npm run verify-bank`.
When the change touches a screen, ALSO describe what it looks like at 375px wide.

## Never

- Never delete or rewrite a file you were not asked to touch.
- Never add analytics, tracking, or third-party scripts.
- Never hardcode student statistics or scores in the UI.
- Never claim something works because it "should" work.
