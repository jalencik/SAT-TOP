// Make a Writing and Language file's question numbers agree with its passage.
//
// THE PROBLEM THIS SOLVES. A Writing question points at a run of words marked
// in the passage, and the printed test numbers those marks with the paper's own
// question numbers - passage 3 of a sitting is questions 23 to 33. A question
// whose number is not one of those marks is unanswerable: "A) NO CHANGE" refers
// to nothing the student can see on the page. So q.position must BE a number
// marked in the passage, and PaperSectionView prints q.position in the number
// box and in the "23-33" header, which makes the box, the header and the
// passage all agree for free.
//
// TWO FAILURES LOOK ALIKE IN A COUNT AND ARE NOT ALIKE AT ALL.
//
//   A GAP is safe. A reader who cannot read a question is told to drop it
//   rather than transcribe a guess, so a file legitimately holds
//   [35, 37, 38, 39, 41, 42, 43, 44] against marks 34-44. Three questions are
//   missing and every one that survives still points at the right words. There
//   is nothing to fix here and this script must not touch it.
//
//   A RENUMBERING is fatal. A reader who numbered the passage's questions
//   1..N - the convention the Reading files use - produces [1..11] against
//   marks 23-33. Every field looks right, every question is present, and every
//   single one points at the wrong phrase. Only this case gets rewritten.
//
// WHY IT REFUSES RATHER THAN GUESSES. Renumbering by index is sound only when
// the counts match, because then nothing was dropped and the nth question is
// the nth mark. If a file is BOTH renumbered AND short, there is no way to know
// which mark each remaining question belongs to - question 3 could be mark 25
// or mark 26 - and picking one silently attaches a question to the wrong words,
// which is the exact class of error the two-reader process exists to prevent.
// Those files are reported and left alone for a human to resolve against the
// source PDF.
//
// Usage: npx tsx scripts/normalise-writing-positions.ts [--write]
// Without --write it only reports. Exit 1 if any file was refused.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DATA_DIR = "./scripts/data";
const WRITE = process.argv.includes("--write");
const MARKER = /<span class="q-num">\s*(\d+)\s*<\/span>/g;

// A FILE THIS SCRIPT CANNOT WORK OUT, THAT A HUMAN WENT AND ESTABLISHED.
//
// The refusal below is the right default and must stay. But refusing forever
// would throw away ten good questions because one could not be read, so there
// has to be a way to say "this was checked against the source" - and it has to
// be a way that records the CHECK, not just the answer. Hence a separate file
// carrying the reasoning and the evidence beside every mapping it asserts,
// following the same convention as scripts/line-marker-fixes-2017.json.
//
// An override is not trusted on sight. It is re-validated against the passage
// every run: right number of positions, every one actually marked, no
// duplicates. A stale or mistyped override fails loudly instead of quietly
// renumbering a passage to something wrong.
const EVIDENCE_FILE = "./scripts/writing-position-evidence.json";
type Evidence = { file: string; positions: number[] };
const evidence = new Map<string, number[]>();
try {
  for (const e of JSON.parse(readFileSync(EVIDENCE_FILE, "utf-8")) as Evidence[]) {
    evidence.set(e.file, e.positions);
  }
} catch {
  // No evidence file is a normal state - it only exists once a file has needed one.
}

type Question = { position: number; stimulus_html?: string | null; [k: string]: unknown };
type SittingFile = { section: { id: string }; questions: Question[]; [k: string]: unknown };

let renumbered = 0;
let alreadyRight = 0;
const refused: string[] = [];

for (const file of readdirSync(DATA_DIR).filter((f) => /-writing-p\d+\.json$/.test(f)).sort()) {
  const full = path.join(DATA_DIR, file);
  const input = JSON.parse(readFileSync(full, "utf-8")) as SittingFile;
  if (!Array.isArray(input.questions) || input.questions.length === 0) continue;

  // The renderer shows ONE passage for the whole set, so the marks come from
  // the first question's copy of it. verify-paper-data.ts separately proves all
  // the copies are identical; if they are not, that check fails and nothing
  // here can be trusted anyway.
  const passage = input.questions[0]?.stimulus_html ?? "";
  const marks = [...passage.matchAll(MARKER)].map((m) => Number(m[1]));
  const marked = new Set(marks);
  const positions = input.questions.map((q) => q.position);

  if (marks.length === 0) {
    refused.push(`${file}: the passage carries no numbered marks at all`);
    continue;
  }
  if (marked.size !== marks.length) {
    refused.push(`${file}: the passage marks a number twice [${marks.join(", ")}]`);
    continue;
  }

  // ALREADY CORRECT: every question points at a mark that exists. Gaps are
  // expected and are not an error.
  const strays = positions.filter((p) => !marked.has(p));
  if (strays.length === 0) {
    alreadyRight += 1;
    const gaps = marks.filter((m) => !positions.includes(m));
    const note = gaps.length > 0 ? `  (${gaps.length} question(s) not transcribed: ${gaps.join(", ")})` : "";
    console.log(`ok       ${file}: ${positions.length} question(s), marks ${marks[0]}-${marks[marks.length - 1]}${note}`);
    continue;
  }

  // ESTABLISHED AGAINST THE SOURCE: a mapping this script could not derive,
  // that somebody went and read out of the PDF. Re-checked here every run
  // rather than taken on trust - the evidence file is hand-written, so it is
  // exactly the kind of thing that goes stale after a re-extraction.
  const claimed = evidence.get(file);
  if (claimed) {
    const wrongCount = claimed.length !== positions.length;
    const unmarked = claimed.filter((p) => !marked.has(p));
    const duplicated = claimed.length !== new Set(claimed).size;
    if (wrongCount || unmarked.length > 0 || duplicated) {
      refused.push(
        `${file}: the recorded mapping in ${EVIDENCE_FILE} no longer fits this file - ` +
          [
            wrongCount ? `it lists ${claimed.length} position(s) for ${positions.length} question(s)` : "",
            unmarked.length > 0 ? `position(s) ${unmarked.join(", ")} are marked nowhere in the passage` : "",
            duplicated ? "it lists the same position twice" : "",
          ]
            .filter(Boolean)
            .join("; ") +
          `. Re-establish it against the source PDF; nothing was changed.`
      );
      continue;
    }
    input.questions.forEach((q, i) => {
      q.position = claimed[i];
    });
    renumbered += 1;
    const gaps = marks.filter((m) => !claimed.includes(m));
    console.log(
      `evidence ${file}: 1-${positions.length} -> ${claimed.join(", ")} ` +
        `(established against the source PDF; ${gaps.length} question(s) not transcribed: ${gaps.join(", ")})`
    );
    if (WRITE) writeFileSync(full, JSON.stringify(input, null, 2) + "\n", "utf-8");
    continue;
  }

  // RENUMBERED: safe to fix only when nothing was dropped, which is exactly
  // what equal counts prove.
  const isRelative = positions.every((p, i) => p === i + 1);
  if (isRelative && positions.length === marks.length) {
    input.questions.forEach((q, i) => {
      q.position = marks[i];
    });
    renumbered += 1;
    console.log(
      `renumber ${file}: 1-${positions.length} -> ${marks[0]}-${marks[marks.length - 1]} (counts match, so the nth question is the nth mark)`
    );
    if (WRITE) writeFileSync(full, JSON.stringify(input, null, 2) + "\n", "utf-8");
    continue;
  }

  refused.push(
    `${file}: ${positions.length} question(s) numbered [${positions.join(", ")}] but the passage marks ` +
      `[${marks.join(", ")}]. ${isRelative
        ? "Numbered within the passage AND short by " +
          (marks.length - positions.length) +
          " - there is no way to tell which mark each question belongs to."
        : "Position(s) " + strays.join(", ") + " are marked nowhere in the passage."} ` +
      `Resolve against the source PDF; nothing was changed.`
  );
}

console.log(
  `\n${alreadyRight} file(s) already correct, ${renumbered} renumbered${WRITE ? "" : " (DRY RUN - pass --write to apply)"}.`
);
if (refused.length > 0) {
  console.log(`\n${refused.length} file(s) REFUSED - these need a human and the source PDF:`);
  for (const r of refused) console.log(`  ${r}`);
  process.exit(1);
}
