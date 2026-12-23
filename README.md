# SAT TOP

Digital SAT practice platform for Uzbek students aged 13-18, most of them on
phones on slow mobile connections. The product is the practice engine: a bank
of 3,287 questions, every one with an official written explanation, served
one question at a time with the answer saved to the server the moment it is
given. Around it sit mock exams, past-paper Reading sections, a vocabulary
trainer, video courses, a community chat, a performance page and an admin
panel. The UI never hardcodes the question count or any student statistic;
those numbers are read live from the database.

`CLAUDE.md` is the rulebook this project is built under. Read it before
changing anything. This file is the map.

## Stack

Exactly what `CLAUDE.md` says, nothing added:

- Next.js (App Router) + TypeScript + Tailwind v4. One app, UI and API together.
- Supabase (Postgres + Storage). Clerk for auth, Google OAuth first.
- Groq (AI "explain simpler", `src/lib/groq.ts`) and Resend (bug-report
  email, `src/lib/email.ts`), both called from server code only. Both are
  optional: without a key the feature degrades and the app keeps working.
- Netlify hosting.
- Math renders as native MathML. No MathJax, no KaTeX.
- Fonts: Unbounded (numbers and headings), Onest (everything else), self-hosted
  through `next/font`.

No new npm packages without asking the owner first.

## Run it locally

Node 22 or newer. Netlify builds and runs the site on 24 (`netlify.toml`).

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

`.env.example` lists every environment variable the code reads, what each is
for, and whether it is public or server-only. Real values go in `.env.local`
only, which git ignores. You need at least the Supabase URL, the service-role
key and a Clerk development key pair for the app to start.

## Validation loop

Run all four before calling any change done, and paste the real output:

```bash
npm run typecheck
npm run lint
npm test          # node:test + tsx, tests/**/*.test.ts
npm run build
```

After a change that touches the database, also `npm run verify-bank`.

Two things about this loop that are not obvious:

- On a fresh clone `npm run typecheck` fails until `npm run build` has run
  once, because Next generates the route types it needs during the build.
- `npm run build` is memory-hungry. `next.config.ts` caps it at one pre-render
  worker by default (`SAT_BUILD_WORKERS` raises it); stop the dev server
  before building on a small machine.

Tests cannot import page modules (the runner uses the `react-server`
condition, under which client components fail to load). Page-level facts are
asserted from source text instead; `tests/seo.test.ts` is the pattern.

## How deploys work

- Production is `satop.uz`, deployed by Netlify from `main`. The code takes
  that address from one place, `src/lib/site-url.ts`.
- All work happens on `development`. `main` is fast-forwarded from it when a
  release is ready.
- Every branch gets a Netlify branch deploy at
  `<branch>--sat-top-tvsv.netlify.app`. The owner previews on
  `development--sat-top-tvsv.netlify.app`. Those deploys carry
  `X-Robots-Tag: noindex, nofollow` (set in `next.config.ts`) so they cannot
  compete with `satop.uz` in search.
- `sat-top-tvsv.netlify.app` and `main--sat-top-tvsv.netlify.app` serve the
  production deploy itself and cannot be noindexed without noindexing the real
  site, so `netlify.toml` 301s both to `satop.uz`.
- `sattop.uz` is the old address. `netlify.toml` 301s it to `satop.uz` too, but
  only once it is added to the Netlify project as a domain alias; until then it
  answers 404.
- Environment variables for production live in Netlify's settings, never in a
  file.

## Where things live

| Path | What |
| --- | --- |
| `src/app/` | Routes. Public: `/`, `/courses`, `/sat-mavzulari`, `/sat-imtihon-sanalari`, `/privacy`, `/terms`, `/dmca`, `/sign-in`, `/sign-up`. Private: everything under `/app` (dashboard, question bank, mocks, past papers, vocabulary, community, performance, profile, settings) and `/app/admin`. |
| `src/proxy.ts` | The auth gate. Anonymous requests to `/app` and `/app/*` are redirected to `/sign-in`; nothing else is gated there. |
| `src/lib/` | Server actions (`"use server"` modules) and shared logic. Every read of user data filters by the signed-in user's id. |
| `src/components/` | UI. Mobile at 375px is built first. |
| `src/app/globals.css` | The design tokens (`@theme`). Components use token classes, never raw hex. |
| `next.config.ts` | Security headers, Content-Security-Policy (partly report-only, commented at length), the noindex rule for non-production deploys, the build worker cap. |
| `netlify.toml` | Build settings, static-asset headers, the redirects above. |
| `supabase/migrations/` | Schema history. There is no Supabase CLI link; migrations are applied by hand in the Supabase SQL editor or through the owner's Composio Supabase connection. **Never edit a migration that has already run** - add a new one with a later timestamp. |
| `scripts/` | Import and verification scripts (`verify-bank`, `verify-past-papers`, `generate-mock`, ...). Run with `tsx`; they read `.env.local`. |
| `tests/` | The `node:test` suite that `npm test` runs. |

## The public SEO pages

Two sets of pages are reachable without signing in and are meant to rank:

- `/sat-mavzulari` and `/sat-mavzulari/<slug>` - one page per SAT skill. The
  prose is SAT TOP's own, in Uzbek, from `src/lib/sat-topics-content.ts`; the
  question counts on each page are read live from the database.
- `/sat-imtihon-sanalari` - upcoming exam dates, read from the
  `sat_exam_dates` table.

`robots.txt` and `sitemap.xml` are generated from `src/app/robots.ts` and
`src/app/sitemap.ts`. `/app` is disallowed for crawlers.

## The licensing rule

Question text and official rationales are never published to anonymous
visitors - no public page, no public endpoint, no bulk export. The bank is
served to signed-in students only. The public topic pages exist precisely
because they contain none of that material; the header comment of
`src/lib/sat-topics-content.ts` explains the reasoning and the evidence, and
`SAT-TOP-DECISION-DOCUMENT.md` records the decision. Do not change this
without written permission covering public display of both questions and
rationales.
