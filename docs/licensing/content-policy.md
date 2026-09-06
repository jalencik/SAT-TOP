# Content policy

**The operating rules.** [rights-matrix.md](rights-matrix.md) holds the
evidence and [copyright-risk-register.md](copyright-risk-register.md) holds the
risks; this file holds what to actually do. It is written to be read by someone
who has not read the other two.

**Not legal advice.** These are engineering rules chosen to keep a known-open
question (R-01) from becoming a bigger problem.

---

## The one rule everything else follows from

> **A question is served to one signed-in student at a time, or it is not
> served at all.**

Facts *about* the corpus — how many questions a skill has, what the skills are
called, what a topic means — are ours to publish and are the whole basis of the
public pages. The questions themselves are not.

---

## Always

- **Serve questions only to signed-in students**, one at a time, through a
  server render.
- **Publish taxonomy, counts and original writing** freely. That is the growth
  path, and it has no dependency on any unresolved question.
- **Show the official rationale.** It exists for 100% of questions. AI is
  additive and clearly labelled; it never replaces the rationale, and it must
  keep working when the AI budget is spent.
- **Keep the DMCA route live** at `/dmca`, with
  **copyrightsattop.uz@gmail.com** on the page — and **monitored**.
- **Keep every new table deny-by-default.** Default privileges are revoked; if
  a new table genuinely needs non-service-role access, grant it in one explicit,
  reviewable line.
- **Keep whatever permission documentation exists somewhere producible.** The
  difference between a takedown notice that can be answered and one that cannot
  is often just that.

---

## Never

- **Never publish question, stimulus, answer-choice or rationale text on any
  page reachable without signing in** — including sitemaps, feeds, share
  previews, OG images, error pages and 404s.
- **Never build a bulk export, download, or public API for the bank.** There are
  zero HTTP route handlers in this codebase and that is a deliberate property,
  not an accident of not having needed one yet.
- **Never license or resell the corpus onward.** It multiplies the exposure
  rather than monetising it.
- **Never invent provenance.** No classifying by resemblance, no reading
  `questions.source` as a rights field, no rights column filled by inference.
  A rights column may only ever be filled from a document.
- **Never claim a licence anywhere in the product.** The DMCA page is a
  *process*, not permission. `tests/licensing.test.ts` enforces this.
- **Never re-add a permissive policy or an `anon` grant** to reach a Realtime
  or "public activity" feature. That trade — student data for liveness — was
  already made once and reversed (R-03). Poll from the server instead; the
  Community room does exactly that now.

---

## Ask the owner first

- Any feature that would make question content reachable without signing in.
- Any new third-party content source (definitions, passages, images).
- Any change to the `question-images` bucket's visibility, in either direction.
- Any use of the corpus outside sattop.uz.

---

## If a takedown notice arrives

1. **Do not delete anything yet, and do not reply on impulse.** Note the date.
2. Read [rights-matrix.md](rights-matrix.md) §5 — the containment posture is
   the substance of the response, and it is measured, not asserted.
3. Give it to the owner immediately. Only the owner can speak to R-01.
4. If specific items are named, they can be removed from `questions` without
   touching anything else — nothing joins to question rows by content.
5. Record what happened in the register.

---

## The checks that enforce this

`tests/licensing.test.ts` runs in `npm test` and fails the build if:

- any module reachable from a non-`/app` page can read `stem_html`,
  `rationale_html`, `stimulus_html` or `choices_html` — checked across the full
  transitive import graph, not just the page files;
- the modules that *do* read question text become reachable from a public page;
- an HTTP route handler appears anywhere;
- `src/proxy.ts` stops gating `/app`;
- `robots.txt` stops disallowing `/app`;
- the DMCA page loses its inbox, or starts claiming a licence;
- any of these three documents goes missing.

If one of those fails, the fix is the code, not the test.

---

## Why this is written down at all

The owner cannot read code. Every rule above is a decision someone could
plausibly reverse in good faith six months from now — to add a Realtime
feature, to rank better in search, to make images load faster. This file exists
so that reversing one is a deliberate act with a stated reason, rather than an
afternoon's convenience.
