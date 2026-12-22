# Copyright risk register

**Compiled 2026-09-06.** Companion to [rights-matrix.md](rights-matrix.md),
which holds the evidence. This file holds the risks, what has been done about
each, and what remains.

**Not legal advice.** Severity below is an engineering judgement about
likelihood and blast radius, not a legal opinion. A lawyer may rank these
differently, and item R-01 is the reason to ask one.

---

## How to read the status column

| Status | Meaning |
|---|---|
| **Mitigated** | A control is in place and something automated fails if it regresses |
| **Accepted** | Understood, measured, and deliberately not changed — with a stated trigger for revisiting |
| **Open — owner** | Cannot be closed by engineering. Needs a decision or a document from the owner |

---

## R-01 — The question bank has no established right to be used

**Severity: HIGH · Status: Open — owner (mitigated in effect, unresolved in
principle). A permission request was sent 2026-06-21 and remains unanswered
after eleven weeks; see rights-matrix.md §7a. That improves the good-faith
position and changes nothing about the right.**

3,287 questions and 3,287 rationales carry College Board Question Bank field
names. No permission document has ever been produced. Three inconsistent
origin stories are on record. College Board's published terms forbid posting
Question Bank items online without express written permission and state that
SAT materials are not available for commercial license.

**What has been done.** Everything that can be done without the document:

- Questions are served only to signed-in students, one at a time.
- Zero HTTP route handlers exist — there is no endpoint that could serve the
  bank in bulk, and there never has been.
- `tests/licensing.test.ts` walks the full transitive import graph of every
  public page and fails if any of them can reach question text.
- The database is closed in two independent layers (see R-02).
- SAT TOP's own Terms forbid users from redistributing the questions.
- A DMCA process exists at `/dmca` with a monitored inbox (R-06).
- A written permission request was sent to College Board's `permissions`
  address on 2026-06-21, naming the intended use. It has not been answered.
  Kept because it evidences good faith, which is what separates innocent from
  wilful infringement if this is ever tested — not because it grants anything.

**What has NOT been done, and cannot be.** Establish the right. That requires a
document only the owner can produce — and specifically a GRANT, not a request.
An unanswered request is not a licence, however reasonably it was made, and
treating it as one is the single most likely way this risk turns into an actual
problem.

**What would make this worse — do none of these:**

- A public page, feed, or sitemap entry containing question or rationale text
- A bulk export, download, or API
- Licensing or reselling the corpus onward (this *multiplies* the exposure)
- Publishing the bank to gain search visibility

**Residual risk.** A rights-holder complaint remains possible. The difference
containment makes is between a complaint that can be answered by pointing at a
closed system with a working takedown route, and one that cannot. That
difference is real, and it is the whole return on this design.

---

## R-02 — A single permissive policy could have published the whole bank

**Severity: HIGH · Status: Mitigated**

Found 2026-09-06. Every table had RLS enabled with **zero policies**, which
already meant `anon` read nothing — but `anon` still held the SELECT **grant**
on 38 of 39 tables. In that state one line, `create policy … using (true)`,
publishes a table instantly. That is not hypothetical: it is exactly the line
that was live on `community_messages` (R-03).

**Fixed** by `20260906193000`: `anon` and `authenticated` grants revoked
across the whole `public` schema, plus default privileges revoked so tables
that do not exist yet inherit nothing.

**Verified after:** 39 tables, RLS on all 39, `anon` can read **0**,
`authenticated` can read **0**, `service_role` can read 39, and `questions`
still returns 3,287 rows to the application. Production re-verified working
after the change.

Two independent mistakes are now required where one used to be enough.

**Consequence to expect:** a future table needs an explicit grant if it is ever
meant to be readable by a non-service role. The failure is loud
(`permission denied`), which is the intended trade.

---

## R-03 — Student chat was one environment variable from being public

**Severity: HIGH (privacy, not copyright) · Status: Mitigated**

`community_messages` carried `community_messages_select_all`, cmd SELECT,
roles `{anon,authenticated}`, qual `true`, and sat in the `supabase_realtime`
publication — because Realtime only forwards rows to a subscriber whose role
passes RLS, so live chat *required* that policy. The anon key is a
`NEXT_PUBLIC_` value, inlined into the JavaScript every visitor downloads.

**Correction to the first draft of this finding, kept deliberately:** it was
nearly written up as a confirmed live exploit. It was not one. 626 KB of the
chunks production actually serves were downloaded and searched — no JWT, no
`sb_publishable_` key, no project URL, not even the string `supabase`. The key
was never set in Netlify, so the room was never in fact readable from outside.

It was one environment variable away, which is not a security boundary. Closed
anyway, in two layers (`20260906190000`, `20260906192000`), and the browser
Supabase client removed entirely.

This table holds text written by 13-to-18-year-olds. It is now service-role
reads only.

---

## R-04 — Question figures are publicly downloadable by URL

**Severity: LOW–MODERATE · Status: Accepted, with a stated trigger**

The `question-images` bucket is public: 4,163 objects. A figure returns HTTP
200 to anyone holding its exact URL, with no key and no cookies.

**Measured bounds, which are what make this acceptable:**

- Not enumerable — listing returns HTTP 400 `headers must have required
  property 'authorization'`, and `storage.objects` has RLS on with 0 policies,
  so even a valid anon key lists nothing.
- Paths are `<question-uuid>/rationale-N.webp`, so a URL requires the
  question's UUID.
- Question UUIDs appear on **zero** public pages (verified).

So there is no discovery path and no bulk export. The only way to obtain a URL
is to be a signed-in student already entitled to see that question.

**Why it was not changed.** Making the bucket private means generating signed
URLs server-side on every render, for every figure, in practice, mocks and past
papers. Signed URLs expire, which defeats caching — and this product's students
are on phones on slow mobile connections, where a cacheable image is a material
part of whether a question loads at all. Paying that cost to close a hole with
no discovery path is the wrong trade **today**.

**Trigger to revisit — any one of these flips the answer:**

1. A list of image URLs is ever published, leaked, or scraped from a shared
   link at volume.
2. Question UUIDs become visible on any public page.
3. The rights position in R-01 changes for the worse.
4. A rights-holder specifically raises the figures.

---

## R-05 — Provenance could be invented by a well-meaning future change

**Severity: MODERATE · Status: Mitigated (by rule and by record)**

The realistic failure is not malice; it is a future contributor inferring
provenance that was never established — labelling items "Bluebook" because
they resemble something seen online, or reading `questions.source` as a rights
field when it is a JSON-shape discriminator that `src/` never reads.

**The rules, which exist because both were nearly done:**

- Never classify a question by resemblance. A literal search of the source for
  `bluebook`, `blue book`, `practice test`, `official practice` and
  `digital sat` returns **0 rows**. There is no Bluebook material here.
- Never map `source='legacy'` to anything. Those 478 rows are co-extensive
  with `external_id IS NULL` and are 100% Math — excluding them would silently
  remove 28.2% of the Math bank and nothing from Reading & Writing.
- Never add a provenance or rights column populated by inference. A rights
  column may only ever be filled from a document.

---

## R-06 — A rights-holder has no route to complain

**Severity: MODERATE · Status: Mitigated**

A takedown route that does not exist is the difference between a complaint that
can be handled and one that escalates.

`/dmca` is published, and the owner's designated inbox —
**copyrightsattop.uz@gmail.com** — is on it. `tests/licensing.test.ts` asserts
the address is present *and* that the page never claims a licence, because the
page is a **process, not permission**, and reading it as permission is the
mistake it would be easiest to make.

**Owner action, ongoing:** that inbox must actually be monitored. An
unmonitored takedown address is worse than none — it converts a complaint into
an unanswered one.

---

## R-07 — The public pages could drift into publishing question text

**Severity: MODERATE · Status: Mitigated**

The 30 public pages exist precisely because they publish taxonomy, counts and
original Uzbek writing rather than questions. That distinction is one edit from
being lost — most plausibly not by pasting a question in, but by a public page
importing a helper that later grows a text-returning branch.

`tests/licensing.test.ts` checks the transitive import closure, not the page
files, for exactly that reason. It also asserts that the modules which *do*
read question text are unreachable from public pages, so the rule cannot pass
because nothing reads them.

---

## R-08 — Third-party dependencies with their own terms

**Severity: LOW · Status: Open — owner, low urgency**

| Dependency | Position |
|---|---|
| Desmos calculator | Terms not verified for a small education operator; their terms page is client-rendered and returned no text. **Email them.** |
| Vocabulary definitions (23) | Dictionary-backed; low volume, worth confirming |
| Unbounded, Onest fonts | **Clear.** SIL Open Font License; the files and the license text are in `src/app/fonts` — no request to Google, no third-party serving term |
| Groq (AI explanations) | Generated at request time; never replaces an official rationale |

---

## Summary

| Risk | Severity | Status |
|---|---|---|
| R-01 Question bank rights not established | HIGH | **Open — owner** |
| R-02 One policy from publishing any table | HIGH | Mitigated |
| R-03 Student chat near-public | HIGH | Mitigated |
| R-04 Figures downloadable by URL | LOW–MOD | Accepted, trigger stated |
| R-05 Invented provenance | MODERATE | Mitigated |
| R-06 No takedown route | MODERATE | Mitigated (needs monitoring) |
| R-07 Public pages drifting | MODERATE | Mitigated |
| R-08 Third-party terms | LOW | Open — owner, low urgency |

**One risk gates launch decisions, and it is R-01.** It does not block
launching the product as designed — it blocks ever publishing the questions.
