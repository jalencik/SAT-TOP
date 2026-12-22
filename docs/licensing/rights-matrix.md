# Rights matrix

**Compiled 2026-09-06 against the live database and the deployed site.**
Everything below is either measured or quoted. Where the answer is "unknown",
this document says unknown — it does not fill the gap with an assumption.

**This is not legal advice, and nothing in it is a legal opinion.** It is an
engineering record of *what content this product serves, where it came from,
who can reach it, and what is not established*. Its purpose is to make the open
questions visible and to make the containment claims checkable. A lawyer would
need this document; it does not replace one.

---

## 1. The one-paragraph summary

SAT TOP serves 3,287 SAT questions with 3,287 official rationales. Their
structure matches College Board's Question Bank API field-for-field. **No
written permission covering their use, and specifically none covering their
public display, has ever been produced to this repository.** Three mutually
inconsistent origin stories are on record. The product's response is
*containment*: every question is served only to a signed-in student, one at a
time, with no bulk export and no public endpoint. That containment is verified
by `tests/licensing.test.ts` and by the database posture in §5. The unresolved
item is a document only the owner can supply (§7).

---

## 2. Content inventory

Counts are live as of 2026-09-06.

| # | Content | Volume | Origin as evidenced in this repo | Rights position | Who can reach it |
|---|---|---|---|---|---|
| 1 | SAT question stems, stimuli and answer choices | 3,287 | College Board Question Bank (see §3) | **Not established** | Signed-in students only |
| 2 | Official rationales | 3,287 (100% coverage) | Same as #1 | **Not established** | Signed-in students only |
| 3 | Question and rationale figures | 4,163 objects | Same as #1 | **Not established** | Public bucket — see §6 |
| 4 | Past-paper questions | 424 across 6 papers | Same shape as #1 | **Not established** | Signed-in students only |
| 5 | Mock exam assemblies | 735 items across 5 mocks | Selections **from** #1 | Inherits #1 | Signed-in students only |
| 6 | Skill / domain taxonomy | 29 skills, 4 domains | College Board's naming | Short factual labels; used as labels only | **Public** (`/sat-mavzulari`) |
| 7 | Per-skill question counts | 29 numbers | Computed from #1 | Facts about a corpus, not its expression | **Public** |
| 8 | Uzbek topic explanations | 29 entries | **Written for SAT TOP** | Owned | **Public** |
| 9 | SAT sitting dates | 7 rows | College Board publishes them | Facts; not copyrightable as such | **Public** |
| 10 | Teacher bios, scores, photos | 4 | Owned / supplied by the people shown | Owned | **Public** |
| 11 | Course descriptions and pricing | 3 cohorts | Owned | Owned | **Public** |
| 12 | Student score results | display only | Owned, with the students' knowledge | Owned | **Public** |
| 13 | Vocabulary words | 23 | Dictionary-backed lookups | Definitions are third-party — low volume, worth confirming | Signed-in |
| 14 | AI "simplified explanation" | 11 generated | Groq, generated at request time | Generated; **never replaces #2** | Signed-in |
| 15 | All UI copy, Uzbek and English | — | Owned | Owned | Mixed |
| 16 | Community chat messages | 8 | Written by students | Students'; personal data of minors | Signed-in, **service-role reads only** |

---

## 3. What is actually established about the question bank's origin

**Evidence for the Question Bank origin (strong):**

- The import script read a pre-existing `questions/questions.db`
  (`scripts/import-questions.ts`).
- `SAT-TOP-DECISION-DOCUMENT.md:72` identifies the source schema fields —
  `uId`, `external_id`, `pPcc: "SAT#H"`, `skill_cd`, `score_band_range_cd`,
  `program: "SAT"`, `ibn` — as the exact field names of College Board's
  Question Bank API.
- 478 rows carry an IMS QTI/APIP namespace.
- All 1,413 populated Anki decks in the source were named `SAT::QB::…`
  — **QB = Question Bank**.
- `raw.program` is `"SAT"` for every row.

**Evidence for permission (none):**

- There is **no** licence, attribution, permission, or rights column in the
  `questions` table. Its full column list is: `id, section, domain, skill,
  difficulty, question_type, stimulus_html, stem_html, choices, correct_answer,
  rationale_html, source`.
- `source` is **not** provenance. It is a JSON-shape discriminator set by one
  line — `const isLegacy = Boolean(det.item_id)` — and it is never read
  anywhere in `src/`. Do not treat it as a rights field.
- There is no `LICENSE` file anywhere in the repository's git history.
- No permission document has ever been in scope for any session.

**Three inconsistent origin statements are on record:**

1. The PRD (§36) *asks how to source questions without copyright trouble*.
2. "My brother gave me the bank."
3. "I have obtained official consent from the College Board" (Master
   Instruction §4).

These cannot all describe the same thing. `SAT-TOP-DECISION-DOCUMENT.md:72`
and `:225` both mark the claimed consent **UNVERIFIABLE** — not disproved,
*unverified*, because consent is a document and no document has been produced.

**What College Board's own published terms say** (fetched 2026-09-05): the SAT
Suite Program Agreement forbids uploading or posting Question Bank questions
and answers online without express written permission, and the permission
request page states SAT test materials are **not available for commercial
license**. One genuine open question, which nothing fetchable resolves: that
agreement binds schools who sign it, and the Educator Question Bank is served
with no login and no visible acceptance step, so whether it binds a third party
who never signed it is simply not addressed by any public source.

**No Bluebook material is present.** A literal search for `bluebook`,
`blue book`, `practice test`, `official practice` and `digital sat` across all
raw source rows returns **0 rows**. This is Question Bank material, not
Bluebook material. Never classify an item as Bluebook by resemblance.

---

## 4. The distinction this product is built on

Row 6/7 sit on one side of a line and rows 1/2 on the other, deliberately:

> **A count is a fact about a corpus. A question is the expression in it.**

`/sat-mavzulari` publishes "Linear functions — 590 ta savol" and an Uzbek
explanation written for SAT TOP. It publishes no stem, no answer choice and no
rationale. That is why 30 public pages could be built for search visibility
without touching the unresolved rights question — and it is why
`tests/licensing.test.ts` bans the *text columns* rather than the table.

---

## 5. Containment, as measured

Every line here was verified on 2026-09-06, not assumed.

| Control | Measured state |
|---|---|
| HTTP route handlers under `src/app` | **0** — there is no endpoint that could serve the bank in bulk |
| Browser Supabase client | **None.** `src/lib/supabase/browser.ts` is a documented stub returning `null` |
| Supabase key in the shipped JavaScript | **None.** 626 KB of production chunks contain no JWT, no `sb_publishable_` key, no project URL, not even the string `supabase` |
| Database reader | Exactly one: `src/lib/supabase/server.ts`, service-role |
| Public-schema tables | 39, **RLS enabled on all 39** |
| Policies granting `anon` | **0** |
| `anon` / `authenticated` SELECT grants | **0 of 39** (revoked schema-wide, migration `20260906193000`) |
| Default privileges for new tables | Revoked — a future table is deny-by-default |
| Tables in the `supabase_realtime` publication | **0** |
| `/app` tree | Gated in `src/proxy.ts`, `redirectToSignIn` |
| `robots.txt` | Disallows `/app` |
| Public pages reaching question text | **0** — enforced by `tests/licensing.test.ts` over the full transitive import graph |

The last row is the important one: it is not a promise, it is a test that walks
every import from every non-`/app` page and fails if any of them can reach
`stem_html`, `rationale_html`, `stimulus_html` or `choices_html`. It also
asserts the converse — that the practice engine *does* read those columns —
so the rule cannot pass vacuously.

---

## 6. The one place content is reachable without an account

**The `question-images` Storage bucket is public.** 4,163 objects.

Measured exposure, precisely:

- A figure **is** downloadable by anyone holding its exact URL — verified:
  HTTP 200, `image/webp`, no key and no cookies.
- It **cannot be enumerated.** `POST /storage/v1/object/list/question-images`
  returns HTTP 400 `headers must have required property 'authorization'`, and
  `storage.objects` has RLS on with **0 policies**, so even a valid anon key
  would list nothing.
- Object paths are `<question-uuid>/rationale-N.webp`. Reaching one requires
  the question's UUID.
- **Question UUIDs appear on zero public pages** — verified across `/`,
  `/sat-mavzulari` and a topic page: 0 UUIDs in the HTML.

So this is capability-URL exposure: no discovery path, no bulk export, and a
URL can only be obtained by a signed-in student who is already entitled to see
the question. **Assessed as accepted risk, not as an open hole** — see the
register, R-04, including the reason it was not "fixed" and the trigger that
would change that answer.

---

## 7. What is unresolved, and who can resolve it

| # | Question | Who can answer | Status |
|---|---|---|---|
| 1 | Does a written permission covering **public display** of the questions *and* rationales exist? | **Owner only** | **Open.** A request was sent and never answered — see §7a. Blocks any public question page, permanently, until a GRANT is produced |
| 2 | If consent exists, what exactly does it cover — use, display, or redistribution? | Owner + the document | Open |
| 3 | Do Desmos' current terms permit this use? (`DesmosCalculator.tsx`) | Desmos — their terms page is client-rendered; email them | Open, low urgency |
| 4 | Are the 23 vocabulary definitions cleared for display? | Owner | Open, low volume |

### 7a. A permission request was sent, and has not been answered

**Established 2026-09-06 from a screenshot of the sent message.**

On **Sunday 21 June 2026, 14:52**, the owner emailed College Board's
`permissions` address from `jaloliddin2009applicant@gmail.com`, subject
*"Permission to extend College Board organization's reach and to integrate
resources to our non-profit platform"*. The operative sentence:

> "I will kindly ask the college board to give me permission to use its
> resources, specifically related to SAT, on my platform and channel"

**What this establishes, and it is worth something:**

- A dated, written, specific request exists, naming the intended use.
- It shows good faith, and that the owner understood permission was needed
  rather than assuming it. In a dispute this is the difference between
  innocent and wilful infringement, and that distinction drives the damages
  range. It is real, and it is worth keeping.
- It gives a named contact and a thread to follow up on.

**What it does NOT establish:**

- **Permission.** No response is on record. Eleven weeks passed between the
  request and this entry. Silence is not consent in copyright: an unanswered
  request grants nothing, and a rights-holder is under no obligation to reply.
- It does not narrow what would be permitted even if granted. The request asks
  for "resources, specifically related to SAT" — which does not distinguish
  the free published materials (practice tests, Khan Academy links, official
  guidance) from Question Bank items and their rationales, which is precisely
  the distinction that matters here.

**So the containment posture does not change.** Questions and rationales stay
behind sign-in, one at a time, with no bulk route. That was already the correct
posture for an unanswered request, and it remains the correct posture until a
grant exists.

**What would change it:** a reply from College Board granting the use. If one
arrives — or if one already exists in that thread and simply has not been
produced here — it belongs in this document verbatim, and item 1 above should
be re-decided against its actual wording rather than its gist.

---

**Item 1 is the only one that gates anything.** Everything else in this product
ships without it — which is the whole point of the containment design.

Fonts are clear: Unbounded and Onest are files of this project (`src/app/fonts`),
both under the SIL Open Font License, whose text lies beside them. There is no
request to Google, at build time or later, and no third-party font-serving term
in play.

---

## 8. Standing instruction

**Do not build or ship any publicly-reachable page, feed, export, API or
sitemap entry containing question, stimulus, answer-choice or rationale text
until item 1 above is resolved in writing.**

Selecting a plan, a growth strategy, or an SEO approach does not resolve it.
The owner said so himself when he asked for this work: *"Do NOT assume that."*

If more search visibility is wanted before then, extend the pattern in §4:
more taxonomy pages, more original Uzbek explanation, more worked examples
written for SAT TOP. That path has no ceiling worth worrying about and no
dependency on item 1.
