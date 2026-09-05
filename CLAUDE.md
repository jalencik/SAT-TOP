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

canvas #0A0C10 / surface #141820 / divider #242A35 / input-border #5C6880
text #F2F4F7 / text-2 #98A2B3 / text-3 #8792A6
blue #3D7BFF / blue-button #2450C7 / yellow #FFC53D / green #3DD68C / red #FF6B6B

Fonts: Unbounded (numbers and headings), Onest (everything else).
Radius: 2px on controls, 0 on tables and the exam surface.
No gradients. No glassmorphism. Yellow appears at most twice per screen.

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
