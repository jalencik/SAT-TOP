// Give the first half of an SAT Reading evidence pair its explanation back.
//
// WHAT IS WRONG. Eight questions in the January 2017 Reading files carry an
// explanation that explains nothing:
//
//     "Select C, detailed in the fourth question."
//     "Select A, as detailed in Question 6."
//
// A student who has just got one wrong opens the explanation and is told to go
// and read a different question. On a phone, mid-passage, that is the moment
// they were let down - and it is the exact moment the whole product exists for.
//
// WHY IT HAPPENED, AND WHY THIS IS A REPAIR RATHER THAN AN INVENTION. The SAT
// Reading test asks questions in pairs: one asks what the passage means, and
// the next asks "Which choice provides the best evidence for the answer to the
// previous question?" They cannot be reasoned about separately - the evidence
// IS the argument for the first answer - so the source explains the pair once,
// in a single block printed under the SECOND question. Its own words, from
// 2017-01-usa-reading-p1 position 6:
//
//     "...So question 5 selects A and question 6 selects D."
//
// One block, about both questions. The transcriber split it across two rows and
// left a pointer in the first. Putting that block on both questions restores
// what the source actually says; it does not write anything new. Nothing here
// composes, paraphrases or generates an explanation, and a file it cannot
// verify is left exactly as it is.
//
// WHAT IT REFUSES TO DO. Every one of these is checked before a single byte is
// written, and any failure skips that question rather than guessing:
//
//   - the pointer must sit immediately before its pair. The question at the
//     next position must actually be an evidence question, by its own stem.
//   - the pointer's own claim must be true. "Select C" is only accepted when
//     this question's correct_answer really is C - which independently catches
//     a transcriber who read the answer grid one row out.
//   - the numbers must agree with each other. A pointer that names a number
//     ("under question 15") implies an offset between this passage's positions
//     and the paper's own numbering; every numbered pointer in a file must
//     imply the SAME offset, or the file is left alone.
//   - the explanation being borrowed must be a real one, not another pointer.
//
// Usage: npx tsx scripts/repair-paired-rationales.ts [--write]
// Without --write it only reports.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DATA_DIR = "./scripts/data";
const WRITE = process.argv.includes("--write");

// "Select C, detailed in the fourth question." / "Select A, as detailed in
// Question 6." / "Select B - explained in detail under question 17."
const POINTER = /^\s*(?:select|choose)\s+([A-D])\b[^.]{0,60}?(?:question)/i;
const NUMBERED = /question\s+(\d+)/i;
const ORDINALS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6,
  seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11,
};
const ORDINAL = new RegExp(`\\b(${Object.keys(ORDINALS).join("|")})\\s+question`, "i");

const EVIDENCE_STEM = /which choice provides the best evidence/i;

type Question = {
  position: number;
  stem_html: string;
  correct_answer: string;
  rationale_html: string;
  [k: string]: unknown;
};
type SittingFile = { section: { id: string }; questions: Question[]; [k: string]: unknown };

const plain = (html: string): string =>
  html.replace(/<[^>]*>/g, " ").replace(/&#?[a-z0-9]+;/gi, " ").replace(/\s+/g, " ").trim();

let repaired = 0;
const skipped: string[] = [];
let repairedInThisFile = 0;

for (const file of readdirSync(DATA_DIR).filter((f) => /-reading-p\d+\.json$/.test(f)).sort()) {
  const full = path.join(DATA_DIR, file);
  const input = JSON.parse(readFileSync(full, "utf-8")) as SittingFile;
  if (!Array.isArray(input.questions)) continue;

  const byPosition = new Map(input.questions.map((q) => [q.position, q]));
  const pointers = input.questions.filter((q) => POINTER.test(plain(q.rationale_html)));
  if (pointers.length === 0) continue;
  repairedInThisFile = 0;

  // THE OFFSET CHECK. A pointer that names "question 15" on the question at
  // position 4 says this passage's position 5 is the paper's question 15, so
  // the passage starts at the paper's question 11. Every numbered pointer in
  // one file has to imply that same start, because a passage has one place in
  // the paper. If two disagree, one of them was misread and none of them can
  // be trusted.
  const implied = new Set<number>();
  for (const q of pointers) {
    const n = NUMBERED.exec(plain(q.rationale_html));
    if (n) implied.add(Number(n[1]) - (q.position + 1));
  }
  if (implied.size > 1) {
    skipped.push(
      `${input.section.id}: its pointers disagree about where this passage sits in the paper ` +
        `(implied offsets ${[...implied].join(", ")}) - one of them was misread, so none were used`
    );
    continue;
  }
  const offset = implied.size === 1 ? [...implied][0] : null;

  for (const q of pointers) {
    const where = `${input.section.id}-${String(q.position).padStart(3, "0")}`;
    const text = plain(q.rationale_html);
    const claimedLetter = POINTER.exec(text)?.[1]?.toUpperCase();

    // The pointer's own claim, checked against this question's answer.
    if (claimedLetter !== (q.correct_answer ?? "").trim().toUpperCase()) {
      skipped.push(
        `${where}: the pointer says "select ${claimedLetter}" but the answer on this question is ` +
          `"${q.correct_answer}" - they disagree, so nothing was changed`
      );
      continue;
    }

    const pair = byPosition.get(q.position + 1);
    if (!pair) {
      skipped.push(`${where}: nothing follows it, so there is no pair to borrow from`);
      continue;
    }
    if (!EVIDENCE_STEM.test(plain(pair.stem_html))) {
      skipped.push(
        `${where}: the next question is not an evidence question, so this is not the pair pattern ` +
          `this script is allowed to repair`
      );
      continue;
    }
    if (POINTER.test(plain(pair.rationale_html)) || plain(pair.rationale_html).length < 60) {
      skipped.push(`${where}: the next question has no real explanation to borrow either`);
      continue;
    }

    // The number in the pointer, when it gave one, must land on the pair.
    const numbered = NUMBERED.exec(text);
    const ordinal = ORDINAL.exec(text);
    // An ordinal ("the fourth question") does not say whether it counts from
    // the start of the passage or the start of the paper. That is only
    // harmless where the two coincide, so it is trusted at offset 0 and
    // treated as unverifiable anywhere else rather than resolved by choosing
    // whichever reading happens to fit.
    const named = numbered
      ? Number(numbered[1]) - (offset ?? 0)
      : ordinal && (offset ?? 0) === 0
        ? ORDINALS[ordinal[1].toLowerCase()]
        : null;
    if (named !== null && named !== pair.position) {
      skipped.push(
        `${where}: the pointer names a question that resolves to position ${named}, but its pair ` +
          `is at position ${pair.position} - nothing was changed`
      );
      continue;
    }

    q.rationale_html =
      `<p>This question and the next one are an evidence pair, and the source explains them ` +
      `together. Its explanation, printed under the next question, reads:</p>` +
      pair.rationale_html;
    repaired += 1;
    repairedInThisFile += 1;
    console.log(`repaired ${where}: borrowed the explanation printed under position ${pair.position}`);
  }

  // Gated on THIS file's count, not the running total. Keyed on the total, the
  // first file with a repair makes every later file look repaired too, and
  // each one gets rewritten through JSON.stringify - reformatting data files
  // nothing touched, and burying the four real changes in a diff of forty.
  if (WRITE && repairedInThisFile > 0) {
    writeFileSync(full, JSON.stringify(input, null, 2) + "\n", "utf-8");
  }
}

console.log(`\n${repaired} question(s) repaired${WRITE ? "" : " (DRY RUN - pass --write to apply)"}.`);
if (skipped.length > 0) {
  console.log(`\n${skipped.length} left alone:`);
  for (const s of skipped) console.log(`  ${s}`);
}
