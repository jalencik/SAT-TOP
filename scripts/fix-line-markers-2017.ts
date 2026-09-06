import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ONE-OFF DATA REPAIR - eighteen line markers that sat beside the wrong line.
//
// Past-paper passages carry <span class="line-num">N</span> at the word where
// printed line N began, and breakAtLineNumbers (src/lib/mathml.ts) forces a
// rendered line break immediately before each one. So a marker on the wrong
// word does not merely print a wrong number - it breaks the paragraph in the
// wrong place, and a question that says "as used in line 44" then points the
// student at the wrong sentence. That is the defect this repairs.
//
// Every fix was read off the scanned PDF page twice, by two agents working
// from independently rendered images, and accepted only where both agreed.
// Two of the four files here changed because the SECOND reader overturned the
// first: 2017-06-p2 had two more broken markers the first reader talked
// itself out of, and 2017-06-p3's first reader proposed replacements that
// would have duplicated 33 characters of passage text at thirteen sites.
//
// THE INVARIANT, which is the whole reason this is safe to run: a marker may
// MOVE, but not one character of the passage may change. passageText() erases
// every marker and normalises whitespace; if that string differs at all
// between before and after, the file is left untouched and the script exits
// non-zero. CLAUDE.md rule 8 forbids editing question data to suit the
// renderer - this is the opposite case, restoring the data to what the
// printed page actually shows, and the invariant is what keeps it honest.
//
// Safe to re-run: an already-applied fix is reported as such, not failed.

type Fix = { marker: number; current: string; corrected: string };
type FileFixes = { file: string; fixes: Fix[] };

const DATA_DIR = join(process.cwd(), "scripts", "data");
const FIXES_PATH = join(process.cwd(), "scripts", "line-marker-fixes-2017.json");
const MARKER = /<span class="line-num">(\d+)<\/span>/g;

// The passage as a student reads it: markers gone, whitespace normalised.
// Moving a marker moves the space that sits beside it, so the comparison has
// to tolerate that difference and no other.
function passageText(html: string): string {
  return html.replace(MARKER, "").replace(/\s+/g, " ").trim();
}

function markerSequence(html: string): number[] {
  return [...html.matchAll(MARKER)].map((m) => Number(m[1]));
}

function countOf(haystack: string, needle: string): number {
  let n = 0;
  let i = haystack.indexOf(needle);
  while (i !== -1) {
    n += 1;
    i = haystack.indexOf(needle, i + 1);
  }
  return n;
}

// EDIT THE RAW FILE TEXT, NOT A REPARSED OBJECT.
//
// These data files are hand-maintained and each is formatted its own way -
// 2017-06-p1 keeps its small objects on one line. Round-tripping through
// JSON.parse/stringify reflows the whole file, turning a one-marker fix into a
// 235-line diff that nobody can review. So the passage strings are rewritten
// in the raw text, in their JSON-escaped form, and the file's formatting comes
// out untouched. The parsed guards below still run on the result.
function jsonEscape(s: string): string {
  const encoded = JSON.stringify(s);
  return encoded.slice(1, -1);
}

function replaceEverywhere(raw: string, from: string, to: string): string {
  return raw.split(from).join(to);
}

// A PARAGRAPH THE PRINTED PAGE DOES NOT HAVE.
//
// 2017-08-p5 stores a paragraph break before "The second problem" on line 42.
// Page 463 of the source sets that line flush left, at the same margin as the
// four lines above it, while every real paragraph opening on that page ("The
// observations...", "Although...", "One group...") is visibly indented. So it
// continues the paragraph that began "Although the air lubrication hypothesis
// may work for specific slides, two arguments suggest..." - one paragraph
// giving both arguments.
//
// The booklet's own questions settle it: Q47 says "the third paragraph (lines
// 36-53)" and Q50 says "the fourth paragraph (lines 54-66)". With the stray
// break, the stored third paragraph is lines 36-41 and the fourth is 42-53,
// so both stems point the student at the wrong text. Merging restores 6 body
// paragraphs, matching the page.
const PARAGRAPH_MERGES: { file: string; before: string; after: string }[] = [
  {
    file: "2017-08-usa-reading-p5.json",
    before: "around its edges.</p><p>The second problem,",
    after: "around its edges. The second problem,",
  },
];

const CORRECTIONS = JSON.parse(readFileSync(FIXES_PATH, "utf8")) as FileFixes[];

let failed = 0;
let movedTotal = 0;

for (const { file, fixes } of CORRECTIONS) {
  const path = join(DATA_DIR, file);
  const raw = readFileSync(path, "utf8");
  const doc = JSON.parse(raw) as {
    questions: { stimulus_html: string }[];
  };

  // Every question in a reading set carries its own copy of the same passage.
  // Fixing questions[0] alone would leave the other ten wrong - which is the
  // mistake the second reader caught in the proposed corrections, and the
  // reason this writes the repaired passage back to all of them.
  const distinct = new Set(doc.questions.map((q) => q.stimulus_html));
  if (distinct.size !== 1) {
    console.error(`FAIL ${file}: expected 1 distinct passage, found ${distinct.size}`);
    failed += 1;
    continue;
  }

  const before = doc.questions[0].stimulus_html;
  let html = before;
  let moved = 0;
  let already = 0;
  let bad = false;

  for (const fix of fixes) {
    if (countOf(html, fix.current) === 0 && countOf(html, fix.corrected) > 0) {
      already += 1;
      continue;
    }
    const hits = countOf(html, fix.current);
    if (hits !== 1) {
      console.error(`FAIL ${file} marker ${fix.marker}: context matched ${hits} times, expected 1`);
      bad = true;
      break;
    }
    if (passageText(fix.current) !== passageText(fix.corrected)) {
      console.error(`FAIL ${file} marker ${fix.marker}: replacement would change passage text`);
      bad = true;
      break;
    }
    if (markerSequence(fix.corrected).join() !== String(fix.marker)) {
      console.error(`FAIL ${file} marker ${fix.marker}: replacement must carry exactly that one marker`);
      bad = true;
      break;
    }
    html = html.replace(fix.current, fix.corrected);
    moved += 1;
  }

  if (bad) {
    failed += 1;
    continue;
  }

  const seqBefore = markerSequence(before);
  const seqAfter = markerSequence(html);

  if (passageText(before) !== passageText(html)) {
    console.error(`FAIL ${file}: passage text changed`);
    failed += 1;
    continue;
  }
  if (seqBefore.join() !== seqAfter.join()) {
    console.error(`FAIL ${file}: marker set changed (${seqBefore.join()} -> ${seqAfter.join()})`);
    failed += 1;
    continue;
  }
  if (!seqAfter.every((n, i) => i === 0 || n > seqAfter[i - 1])) {
    console.error(`FAIL ${file}: markers are no longer in ascending order`);
    failed += 1;
    continue;
  }

  if (moved > 0) {
    // One raw substitution per file: the whole old passage for the whole new
    // one, which lands on every question's copy at once.
    const nextRaw = replaceEverywhere(raw, jsonEscape(before), jsonEscape(html));
    const copies = countOf(raw, jsonEscape(before));
    if (copies !== doc.questions.length) {
      console.error(`FAIL ${file}: passage appears ${copies} times in the raw file, expected ${doc.questions.length}`);
      failed += 1;
      continue;
    }
    const reparsed = JSON.parse(nextRaw) as { questions: { stimulus_html: string }[] };
    if (reparsed.questions.some((q) => q.stimulus_html !== html)) {
      console.error(`FAIL ${file}: a question copy did not take the corrected passage`);
      failed += 1;
      continue;
    }
    writeFileSync(path, nextRaw, "utf8");
  }
  console.log(
    `OK   ${file}: ${moved} moved, ${already} already correct, ${doc.questions.length} copies written, passage text unchanged`,
  );
  movedTotal += moved;
}

for (const { file, before, after } of PARAGRAPH_MERGES) {
  const path = join(DATA_DIR, file);
  const raw = readFileSync(path, "utf8");
  const doc = JSON.parse(raw) as {
    questions: { stimulus_html: string }[];
  };
  const html = doc.questions[0].stimulus_html;

  if (countOf(html, after) > 0 && countOf(html, before) === 0) {
    console.log(`OK   ${file}: paragraph already merged`);
    continue;
  }
  if (countOf(html, before) !== 1) {
    console.error(`FAIL ${file}: paragraph break matched ${countOf(html, before)} times, expected 1`);
    failed += 1;
    continue;
  }

  const merged = html.replace(before, after);
  // Same guarantee as the marker moves: tags may change, words may not.
  const words = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (words(html) !== words(merged)) {
    console.error(`FAIL ${file}: merging the paragraph changed the passage text`);
    failed += 1;
    continue;
  }
  const paras = (s: string) => (s.match(/<p>/g) ?? []).length;
  if (paras(merged) !== paras(html) - 1) {
    console.error(`FAIL ${file}: expected exactly one paragraph fewer`);
    failed += 1;
    continue;
  }

  const nextRaw = replaceEverywhere(raw, jsonEscape(before), jsonEscape(after));
  const reparsed = JSON.parse(nextRaw) as { questions: { stimulus_html: string }[] };
  if (reparsed.questions.some((q) => q.stimulus_html !== merged)) {
    console.error(`FAIL ${file}: a question copy did not take the merged paragraph`);
    failed += 1;
    continue;
  }
  writeFileSync(path, nextRaw, "utf8");
  console.log(
    `OK   ${file}: 1 spurious paragraph break removed, ${paras(merged)} paragraphs, ${doc.questions.length} copies written, passage text unchanged`,
  );
}

console.log(`\n${movedTotal} markers moved across ${CORRECTIONS.length} passages`);
if (failed > 0) {
  console.error(`${failed} file(s) FAILED - nothing was written for those`);
  process.exit(1);
}
