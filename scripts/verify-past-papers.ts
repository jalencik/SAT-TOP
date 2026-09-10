// Permanent QA gate for past-paper questions. Run after every past-paper import.
// Checks the live public.past_paper_questions table in Supabase.
// Exits 0 when clean, 1 when any problem is found.
//
// Usage: npm run verify-past-papers
//
// THE RULE THIS FILE LIVES BY, WRITTEN DOWN BECAUSE IT WAS ONCE BROKEN.
//
// On 2026-09-10 this gate reported 117 problems and every single one was a
// false alarm, while the one section that was genuinely broken produced no
// output at all. That is worse than having no gate: the owner cannot read
// code, this script is his "one place to look when it breaks", and a script
// that exits 1 on every run teaches him to stop reading it. It also invites
// exactly the repair CLAUDE.md rule 8 forbids - editing correct question data
// until a broken checker goes quiet.
//
// So: a complaint here must be a defect a student would notice, and correct
// data must produce silence. The two shapes that used to be reported and are
// NOT defects are documented at their checks below, and tests/past-paper-
// import-integrity.test.ts pins both directions so neither can come back.
//
// findProblems() is exported and pure - it takes rows and returns problems,
// touching no network - so those tests can drive the real checks rather than
// a copy of them.

import { createClient } from "@supabase/supabase-js";

export type PastPaperRow = {
  id: string;
  section_id: string;
  position: number;
  stem_html: string | null;
  rationale_html: string | null;
  choices: { label: string; html: string }[] | null;
  correct_answer: string | null;
  // The passage. It was NOT in this type and NOT in the select below, so every
  // check in this file was blind to it - including the base64 check, which
  // scripts/verify-bank.ts had to be widened for exactly the same reason on
  // the digital bank. A Reading passage is the largest field in the table and
  // nothing had ever looked at one.
  stimulus_html: string | null;
};

export type Problem = { id: string; type: string; detail: string };

const DATA_URI_RE = /data:image\/[a-zA-Z0-9+.-]+;base64,/;

// core.autocrlf=true means a value that went through a checked-out file can
// come back carrying \r\n. Two rows that differ only in line endings are the
// same row, so every comparison below is made on the normalised text.
const norm = (s: string | null | undefined): string => (s ?? "").replace(/\r\n/g, "\n");

// IS THERE A QUESTION TO PRINT ABOVE THE CHOICES?
//
// Judged exactly the way the renderer judges it - src/components/practice/
// PaperSectionView.tsx's stemIsPresent - so the gate and the screen can never
// disagree about what a student is looking at. Emptiness is a property of the
// TEXT: "<p></p>" is empty. Markup that IS the content counts even with no
// text of its own.
const stemIsPresent = (html: string): boolean => {
  if (!html) return false;
  if (/<(?:img|math|svg|table)/i.test(html)) return true;
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim().length > 0;
};

// A "NO CHANGE" first option is what makes a stemless question answerable, and
// it is the thing that tells a stemless Writing item apart from a row that
// simply lost its question text.
const hasNoChangeOption = (row: PastPaperRow): boolean =>
  Array.isArray(row.choices) && row.choices.length >= 2 && row.choices.some((c) => /no\s*change/i.test(c.html ?? ""));

// THE SHORTEST REAL PASSAGE IN THE BANK IS 2,958 CHARACTERS.
//
// Measured over all 581 live rows on 2026-09-10: of the 407 non-empty
// stimuli, the smallest genuine one is 2,958 characters and the median is
// 4,386. The only values below that were nine rows carrying the literal
// ten-character string "SAME_AS_P2". 200 is therefore an order of magnitude
// clear of anything real - it is a placeholder detector, not a length policy,
// and it must never be raised to the point where it starts arguing with a
// short but honest passage.
const MIN_STIMULUS_CHARS = 200;

// The identity of a question as a student meets it: what it asks, what it
// offers, and which one is right. Two rows in one section that agree on all
// three are the same question printed twice.
const questionIdentity = (row: PastPaperRow): string =>
  [
    norm(row.stem_html).trim(),
    JSON.stringify((row.choices ?? []).map((c) => [c.label, norm(c.html)])),
    norm(row.correct_answer).trim().toUpperCase(),
  ].join("||");

export function findProblems(rows: PastPaperRow[]): Problem[] {
  const problems: Problem[] = [];
  const bySection = new Map<string, PastPaperRow[]>();

  for (const row of rows) {
    // AN EMPTY STEM IS USUALLY CORRECT DATA, NOT A DEFECT.
    //
    // 102 of the 581 live rows have no stem at all and all 102 are Writing and
    // Language items. That is faithful to the printed test: the question IS
    // the underlined phrase in the passage, so there is no sentence to print
    // above the choices - the number, then the four options, and nothing
    // between them. All 102 carry four labelled choices whose A is
    // "NO CHANGE", and all 102 have their own number marked in their passage
    // as <span class="q-num">N</span>. PaperSectionView.tsx already renders
    // them correctly. Reporting them was this gate's single largest lie.
    //
    // What IS a defect is a stemless row with nothing to anchor it: no
    // question text and no "NO CHANGE" to point at the passage. A grid-in with
    // no stem asks the student nothing at all.
    if (!stemIsPresent(norm(row.stem_html)) && !hasNoChangeOption(row)) {
      problems.push({
        id: row.id,
        type: "empty_stem_html",
        detail: "no question text, and no NO CHANGE option to anchor it to the passage - nothing is being asked",
      });
    }
    if (!row.rationale_html || !row.rationale_html.trim()) {
      problems.push({ id: row.id, type: "empty_rationale_html", detail: "rationale_html is empty" });
    }
    if (!row.correct_answer || !row.correct_answer.trim()) {
      problems.push({ id: row.id, type: "empty_correct_answer", detail: "correct_answer is empty" });
    }
    if (row.choices && row.choices.length < 2) {
      problems.push({ id: row.id, type: "insufficient_choices", detail: `has ${row.choices.length} choices` });
    }

    // A PASSAGE THAT IS NOT A PASSAGE.
    //
    // The defect this gate was blind to for its whole life. Nine rows of
    // 2017-05-usa-reading-p2 carried stimulus_html = "SAME_AS_P2", a ten-
    // character import placeholder. It appears nowhere in this repo, so
    // nothing in the app resolves it: src/lib/past-papers.ts hands it to
    // AnnotatableHtml and the student reads the literal string where the
    // passage should be, under a heading promising a passage, above nine
    // questions asking what a word means in line 20.
    //
    // Checked on EVERY row rather than one per section on purpose. The line-
    // number block below used to take a single stimulus per section with
    // .find(), which in this exact section picked the real 4,042-character
    // passage and never looked at the second one.
    const stimulus = norm(row.stimulus_html);
    if (stimulus.trim().length > 0 && (!stimulus.includes("<") || stimulus.length < MIN_STIMULUS_CHARS)) {
      problems.push({
        id: row.id,
        type: "placeholder_stimulus",
        detail:
          `stimulus_html is ${stimulus.length} characters and ${stimulus.includes("<") ? "far shorter than any real passage" : "carries no markup at all"} ` +
          `- it reads ${JSON.stringify(stimulus.slice(0, 60))}, which is printed to the student verbatim`,
      });
    }

    const fields = [
      row.stem_html,
      row.rationale_html,
      row.stimulus_html,
      ...(row.choices?.map((c) => c.html) ?? []),
    ];
    for (const f of fields) {
      if (f && DATA_URI_RE.test(f)) {
        problems.push({ id: row.id, type: "base64_image_in_db", detail: "found a base64 data URI - must be a Storage URL instead" });
      }
    }

    const list = bySection.get(row.section_id) ?? [];
    list.push(row);
    bySection.set(row.section_id, list);
  }

  // LINE NUMBERS, which nothing had ever checked.
  //
  // A Reading question cites "line 67", and the student finds it by reading
  // between the markers for 65 and 70. If a marker is missing the bracket
  // silently doubles to ten lines; if the gutter header "Line" was transcribed
  // as a marker, the word "Line" is rendered in the number column. Both had
  // happened: an audit against the official PDF on 2026-09-06 found 5 missing
  // markers and 52 stray "Line" markers across 9 of the 23 passages, and
  // nothing in this repo could have caught either.
  //
  // WHAT THIS CANNOT CHECK, stated plainly so nobody mistakes a clean run for
  // a guarantee: whether a marker sits on the RIGHT WORD. That needs the
  // official PDF and a text layer, and 129 markers (the June and August 2017
  // sittings) are scanned images with no text layer at all. The same audit
  // found 19 markers on the wrong line; those were corrected by hand and this
  // check would not have found them. It catches structure, not placement.
  for (const [sectionId, sectionRows] of bySection) {
    // EVERY distinct passage in the section, not the first one that matches.
    // A section is meant to carry exactly one, but the day it carries two is
    // precisely the day this needs to look at both.
    const passages = [...new Set(sectionRows.map((r) => norm(r.stimulus_html)).filter((s) => s.includes("line-num")))];
    for (const passage of passages) {
      const markers = [...passage.matchAll(/<span class="line-num">([^<]*)<\/span>/g)].map((m) => m[1]);
      const stray = markers.filter((v) => !/^\d+$/.test(v));
      if (stray.length > 0) {
        problems.push({
          id: sectionId,
          type: "non_numeric_line_number",
          detail: `line-num markers that are not numbers: ${[...new Set(stray)].join(", ")}`,
        });
      }
      const numbers = markers.filter((v) => /^\d+$/.test(v)).map(Number);
      if (numbers.length > 0) {
        if (numbers[0] !== 5) {
          problems.push({
            id: sectionId,
            type: "line_numbers_start_wrong",
            detail: `first marker is ${numbers[0]}, expected 5`,
          });
        }
        for (let i = 1; i < numbers.length; i++) {
          if (numbers[i] - numbers[i - 1] !== 5) {
            problems.push({
              id: sectionId,
              type: "line_numbers_not_contiguous",
              detail: `jumps from ${numbers[i - 1]} to ${numbers[i]} - a marker is missing or duplicated`,
            });
            break;
          }
        }
      }
    }

    const ordered = [...sectionRows].sort((a, b) => a.position - b.position);

    // POSITIONS: THE ONLY THING THAT IS ACTUALLY WRONG IS A COLLISION.
    //
    // This used to demand that every section run 1..N. It does not, for two
    // separate and legitimate reasons, and demanding it produced 15 messages
    // of which 12 read "expected position 1, found gap/duplicate" and said
    // nothing at all.
    //
    //   A SECTION NEED NOT START AT 1. Writing and Language carries the
    //   PAPER's numbering, 1-44 across four passage sections, so p2 starts at
    //   12, p3 at 23 and p4 at 34. That number is printed in the question's
    //   box and has to match the mark in the passage, so it is not free to be
    //   renumbered. (Reading restarts at 1 per passage, which is why this is
    //   checked per section and never across a paper.)
    //
    //   A GAP IS SAFE. scripts/normalise-writing-positions.ts states the
    //   policy in its own words: "A reader who cannot read a question is told
    //   to drop it rather than transcribe a guess". The questions that survive
    //   still point at the right underlined words. There is nothing to fix,
    //   and 19 such gaps exist on purpose across the Writing bank.
    //
    // A DUPLICATE is different in kind: two rows fighting over one number
    // means one of them is not the question the paper printed there.
    const seenPosition = new Map<number, PastPaperRow>();
    for (const row of ordered) {
      const clash = seenPosition.get(row.position);
      if (clash) {
        problems.push({
          id: row.id,
          type: "duplicate_position",
          detail: `position ${row.position} is already held by ${clash.id} in the same section`,
        });
      } else {
        seenPosition.set(row.position, row);
      }
    }

    // THE SAME QUESTION PRINTED TWICE.
    //
    // The other half of the 2017-05-usa-reading-p2 artefact: positions 11-20
    // repeated positions 1-10 word for word - same stem, same four choices,
    // same key, same rationale. A student answered eleven questions and then
    // met question 1 again as question 11. Nothing else in the 581-row table
    // does this, so the check is quiet everywhere it should be.
    //
    // Scoped to one section deliberately. The same question legitimately
    // appears in more than one place across a bank, and a cross-section check
    // would start arguing about that.
    const seenIdentity = new Map<string, PastPaperRow>();
    for (const row of ordered) {
      // A stemless, choiceless row has no identity worth comparing; it is
      // already reported by the empty-stem check above.
      if (!stemIsPresent(norm(row.stem_html)) && !row.choices) continue;
      const identity = questionIdentity(row);
      const first = seenIdentity.get(identity);
      if (first) {
        problems.push({
          id: row.id,
          type: "duplicate_question",
          detail: `word-for-word repeat of position ${first.position} (${first.id}) - same stem, same choices, same answer`,
        });
      } else {
        seenIdentity.set(identity, row);
      }
    }
  }

  return problems;
}

function supabaseClient() {
  // Loaded here rather than at module scope so importing this file for its
  // checks - which is what the tests do - reads no secrets and opens no
  // connection.
  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  }
  return createClient(url, key);
}

async function fetchAllRows(): Promise<PastPaperRow[]> {
  const supabase = supabaseClient();
  const rows: PastPaperRow[] = [];
  const PAGE = 1000;
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from("past_paper_questions")
      .select("id, section_id, position, stem_html, rationale_html, choices, correct_answer, stimulus_html")
      .range(from, from + PAGE - 1)
      .order("id");
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...(data as PastPaperRow[]));
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return rows;
}

function extractImageUrls(row: PastPaperRow): string[] {
  const urls = new Set<string>();
  const fields = [row.stem_html, row.rationale_html, ...(row.choices?.map((c) => c.html) ?? [])];
  const re = /https?:\/\/[^\s"'<>]+\.(?:webp|png|jpe?g|gif|svg)/gi;
  for (const f of fields) {
    if (!f) continue;
    for (const m of f.matchAll(re)) urls.add(m[0]);
  }
  return [...urls];
}

async function checkImageUrlOnce(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD" });
    if (res.status === 404) return false;
    if (res.ok) return true;
    const res2 = await fetch(url, { method: "GET" });
    return res2.status !== 404;
  } catch {
    return false;
  }
}

async function checkImageUrl(url: string): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await checkImageUrlOnce(url)) return true;
    if (attempt < 2) await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
  }
  return false;
}

async function pMap<T, R>(items: T[], fn: (item: T) => Promise<R>, concurrency: number): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

async function main() {
  console.log("Fetching all rows from public.past_paper_questions...");
  const rows = await fetchAllRows();
  console.log(`Fetched ${rows.length} rows.`);

  const problems = findProblems(rows);

  const allImageUrls = new Set<string>();
  for (const row of rows) for (const url of extractImageUrls(row)) allImageUrls.add(url);

  console.log(`Checking ${allImageUrls.size} distinct image URLs for 404s...`);
  const urlList = [...allImageUrls];
  const urlOk = await pMap(urlList, checkImageUrl, 20);
  const badUrls = new Set(urlList.filter((_, i) => !urlOk[i]));

  if (badUrls.size > 0) {
    for (const row of rows) {
      for (const url of extractImageUrls(row)) {
        if (badUrls.has(url)) {
          problems.push({ id: row.id, type: "broken_image_url", detail: url });
        }
      }
    }
  }

  const counts = new Map<string, number>();
  for (const p of problems) counts.set(p.type, (counts.get(p.type) ?? 0) + 1);

  console.log("\n=== VERIFY-PAST-PAPERS REPORT ===");
  if (problems.length === 0) {
    console.log("No problems found. Past-paper bank is clean.");
    await settleAndExit(0);
  }

  console.log(`Total problems: ${problems.length}`);
  for (const [type, count] of counts) console.log(`  ${type}: ${count}`);
  console.log("\nDetail:");
  for (const p of problems) console.log(`  [${p.type}] ${p.id}: ${p.detail}`);

  await settleAndExit(1);
}

// a bare process.exit() right after a lone fetch() call can race Node's
// libuv handle teardown on Windows and abort with "UV_HANDLE_CLOSING" -
// giving the event loop one tick to settle avoids it.
async function settleAndExit(code: number): Promise<never> {
  await new Promise((r) => setTimeout(r, 100));
  process.exit(code);
}

// Run only when this file IS the command. Imported - by the tests that drive
// findProblems - it must define its checks and do nothing else.
if ((process.argv[1] ?? "").replace(/\\/g, "/").endsWith("scripts/verify-past-papers.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
