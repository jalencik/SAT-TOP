// ONE-OFF DATA REPAIR - written labels that stood in the wrong place.
//
//   npx tsx scripts/fix-figure-labels.ts            shows what it would change, writes nothing
//   npx tsx scripts/fix-figure-labels.ts --write    corrects the live questions and the data files
//
// WHAT A STUDENT SAW. In seven past-paper drawings, used by 47 questions, a
// label lay on another label or was cut off at the edge. In October 2018 the
// line that says which bar is which colony broke off after the first name, so
// the bars could not be told apart. One more question of that test has a graph
// in each of its four answers, all with the side title on top of a number.
//
// WHY. These drawings were typed by hand out of the printed test, and their
// labels were given the wrong place:
//   - a side title was turned around one point and stood on another
//     (x="-70" y="100" transform="rotate(-90 20 100)"), so it landed on the
//     numbers or outside the drawing;
//   - a side title was given the middle of its axis without
//     text-anchor="middle", so it began there and ran out at the top;
//   - slanted labels under an axis began at their mark instead of ending there;
//   - a legend or a bottom title began where another label already stood, or too
//     near the right edge to fit.
// The drawings that were right from the start turn a title around the point it
// stands on, centre it there, and set the numbers against the axis. So do these.
//
// This is not what CLAUDE.md rule 8 forbids. No renderer can know where a label
// belongs: the place itself was written down wrong.
//
// WHAT KEEPS IT HONEST. All 48 questions are worked out and checked before the
// first one is written, and any of these failing stops the run:
//   1. Without the positions of its labels, a question is the same before and
//      after, letter for letter. No bar, line, point or word can have changed.
//      The words matter twice: a student's highlight is stored as a count of
//      characters, and the words inside a drawing are counted too.
//   2. A number beside an axis only moves sideways. How high it stands is the
//      value it marks.
//   3. The result is exactly the drawing the owner approved in a picture;
//      `approved` holds its fingerprint. Every copy therefore ends up identical.
//   4. After writing, every question is read back and compared whole: nothing
//      but this one drawing may differ from what was there before.
//
// LEFT ALONE. In two of these drawings a number stands beside the wrong spot of
// its axis: January 2017 question 2, and October 2018 question 22. Moving those
// changes what the graph says, so it needs the printed test beside it.
//
// Safe to run again: a drawing that is already right is reported and left alone.
//
// Two of the math sections were never kept in scripts/data on this branch, so
// those four questions exist in the database only.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "./load-env";

const TABLE = "past_paper_questions";

// [what is there now, what belongs there, how often it must be found]
type Move = [string | RegExp, string, number];
export type Drawing = {
  section: string;
  questions: number[];
  field: "stem_html" | "stimulus_html" | "choices";
  what: string;
  moves: Move[];
  approved: string[];
};

const upTo = (last: number) => Array.from({ length: last }, (_, n) => n + 1);

export const DRAWINGS: Drawing[] = [
  {
    section: "2017-01-usa-math",
    questions: [2],
    field: "stem_html",
    what: "the numbers stand beside their axis, the side title beside the numbers",
    moves: [
      [/<text x="10" y="(60|100|166)" font-size="10">/g, '<text x="34" y="$1" font-size="10" text-anchor="end">', 3],
      [
        '<text x="-70" y="100" font-size="10" transform="rotate(-90 20 100)">',
        '<text x="16" y="95" font-size="10" text-anchor="middle" transform="rotate(-90 16 95)">',
        1,
      ],
    ],
    approved: ["64348d303a0a"],
  },
  {
    section: "2017-10-usa-math",
    questions: [25, 26],
    field: "stem_html",
    what: "the numbers stand beside their axis, both titles clear of the numbers",
    moves: [
      [/<text x="10" y="([\d.]+)" font-size="9">/g, '<text x="54" y="$1" font-size="9" text-anchor="end">', 12],
      [
        '<text x="4" y="110" font-size="9" transform="rotate(-90 14 110)">',
        '<text x="22" y="110" font-size="9" text-anchor="middle" transform="rotate(-90 22 110)">',
        1,
      ],
      ['<text x="90" y="232" font-size="9">', '<text x="90" y="237" font-size="9">', 1],
    ],
    approved: ["2cbf59a1cb9f"],
  },
  {
    section: "2018-10-usa-math",
    questions: [33],
    field: "stem_html",
    what: "the line that names the three bars is whole, the bottom title has its own row",
    moves: [
      ['<text x="220" y="30" font-size="9">', '<text x="60" y="20" font-size="9">', 1],
      ['<text x="130" y="198" font-size="9">', '<text x="130" y="211" font-size="9">', 1],
    ],
    approved: ["d61656ffca08"],
  },
  {
    section: "2018-10-usa-math",
    questions: [22],
    field: "choices",
    what: "in all four answers the side title stands beside the number, not on it",
    moves: [
      [
        '<text x="10" y="60" font-size="9">',
        '<text x="18" y="70" font-size="9" text-anchor="middle" transform="rotate(-90 18 70)">',
        1,
      ],
    ],
    approved: ["3c81899bf04c", "a3d701637ee5", "b1ed2855ff07", "5a2fa24eaeaa"],
  },
  {
    section: "2017-01-usa-reading-p2",
    questions: upTo(11),
    field: "stimulus_html",
    what: "the legend starts below the names of the bars",
    moves: [
      ['viewBox="0 0 400 300"', 'viewBox="0 0 400 314"', 1],
      // Each line and its square go 14 down. The lowest first, or a line would
      // land on the place of the next one and be found there twice.
      ...[306, 292, 278, 264].map((y): Move => [`<text x="80" y="${y - 14}"`, `<text x="80" y="${y}"`, 1]),
      ...[297, 283, 269, 255].map((y): Move => [`<rect x="60" y="${y - 14}"`, `<rect x="60" y="${y}"`, 1]),
    ],
    approved: ["055378420995"],
  },
  {
    section: "2017-01-usa-reading-p3",
    questions: upTo(10),
    field: "stimulus_html",
    what: "both side titles are centred on their axis",
    moves: [[/<text x="10" y="(95|295)" font-size="9" transform/g, '<text x="10" y="$1" font-size="9" text-anchor="middle" transform', 2]],
    approved: ["3c00e0946322"],
  },
  {
    section: "2017-05-usa-reading-p5",
    questions: upTo(11),
    field: "stimulus_html",
    what: "the side title is inside the drawing, beside the numbers",
    moves: [
      [
        '<text x="-125" y="15" font-size="10" transform="rotate(-90 20 100)">',
        '<text x="12" y="115" font-size="10" text-anchor="middle" transform="rotate(-90 12 115)">',
        1,
      ],
    ],
    approved: ["f1f87d736c4d"],
  },
  {
    section: "2017-08-usa-reading-p3",
    questions: upTo(11),
    field: "stimulus_html",
    what: "the side title is centred on its axis, the slanted labels end at their mark",
    moves: [
      ['<text x="10" y="150" font-size="10" transform', '<text x="10" y="150" font-size="10" text-anchor="middle" transform', 1],
      [/<text x="0" y="0" font-size="9" transform/g, '<text x="0" y="0" font-size="9" text-anchor="end" transform', 8],
    ],
    approved: ["4279a9133ba8"],
  },
];

const SVG = /<svg[\s\S]*?<\/svg>/g;
const LABEL = /<text\b([^>]*)>([^<]*)<\/text>/g;
const POSITION = / (x|y|text-anchor|transform)="([^"]*)"/g;

export const fingerprint = (svg: string) => createHash("sha256").update(svg).digest("hex").slice(0, 12);

// A question with the places of its labels, and the drawing's edges, taken out.
// The small squares of the one legend that moves belong to its words.
const withoutPlaces = (html: string) =>
  html
    .replace(/<text\b[^>]*>/g, (tag) => tag.replace(POSITION, ""))
    .replace(/<rect x="60" y="\d+"(?= width="14" height="10")/g, "<rect")
    .replace(/<svg viewBox="[^"]*"/g, "<svg");

const labels = (html: string) =>
  [...html.matchAll(LABEL)].map(([, tag, words]) => ({
    words,
    place: Object.fromEntries([...tag.matchAll(POSITION)].map(([, name, value]) => [name, value])),
  }));

const count = (html: string, what: string | RegExp) =>
  typeof what === "string" ? html.split(what).length - 1 : (html.match(what) ?? []).length;

// The question with this drawing's labels in their right places.
export function moveLabels(html: string, { section, moves }: Drawing): string {
  let next = html;
  for (const [now, right, times] of moves) {
    if (count(next, now) !== times) throw new Error(`${section}: found ${count(next, now)} labels to move, not ${times}: ${now}`);
    next = next.replaceAll(now, right);
  }
  if (withoutPlaces(html) !== withoutPlaces(next)) throw new Error(`${section}: more than the place of a label would change`);
  const after = labels(next);
  labels(html).forEach(({ words, place }, n) => {
    if (/^[\d.,%]+$/.test(words) && place.y !== after[n].place.y) throw new Error(`${section}: the number ${words} would mark another value`);
  });
  return next;
}

// The same, and the result has to be the approved drawing. Text that already
// holds that drawing comes back as it is.
export function corrected(html: string, drawing: Drawing): string {
  const found = html.match(SVG) ?? [];
  if (found.length !== 1) throw new Error(`${drawing.section}: found ${found.length} drawings in one question, not 1`);
  if (drawing.approved.includes(fingerprint(found[0]))) return html;
  const next = moveLabels(html, drawing);
  const result = fingerprint(next.match(SVG)![0]);
  if (!drawing.approved.includes(result)) throw new Error(`${drawing.section}: the result (${result}) is not the drawing that was approved`);
  return next;
}

type Row = { id: string; position: number; stem_html: string; stimulus_html: string | null; choices: { label: string; html: string }[] | null };
type Texts = Pick<Row, "stem_html" | "stimulus_html" | "choices">;

// The texts that hold a drawing: the question, its passage, or each of its answers.
const textsOf = (row: Texts, { field }: Drawing): string[] => (field === "choices" ? row.choices! : [{ html: row[field]! }]).map(({ html }) => html);
const correctedField = (row: Texts, drawing: Drawing): Partial<Texts> =>
  drawing.field === "choices"
    ? { choices: row.choices!.map((choice) => ({ ...choice, html: corrected(choice.html, drawing) })) }
    : { [drawing.field]: corrected(row[drawing.field]!, drawing) };
export const isRight = (row: Texts, drawing: Drawing) => textsOf(row, drawing).every((html) => corrected(html, drawing) === html);

const idOf = (section: string, question: number) => `${section}-${String(question).padStart(3, "0")}`;
const dataFile = (section: string) => path.join("scripts", "data", `${section}.json`);
// Text the way it stands inside a .json file. The files are changed as text, not
// taken apart and written anew, so nothing else in them moves.
const inJson = (text: string) => JSON.stringify(text).slice(1, -1);

function correctedFile(drawing: Drawing): { text: string; copies: number } | null {
  const file = dataFile(drawing.section);
  if (!existsSync(file)) return null;
  let text = readFileSync(file, "utf8");
  const mine = () => (JSON.parse(text) as { questions: Row[] }).questions.filter((q) => drawing.questions.includes(q.position));
  const old = mine().flatMap((q) => textsOf(q, drawing)).filter((html) => corrected(html, drawing) !== html).map((html) => html.match(SVG)![0]);
  for (const svg of old) text = text.replace(inJson(svg), () => inJson(corrected(svg, drawing)));
  if (!mine().every((q) => isRight(q, drawing))) throw new Error(`${file}: a copy did not take the correction`);
  return { text, copies: old.length };
}

// "x 220 > 60, y 30 > 20" for every label that moves.
function movesOf(before: string, after: string): string[] {
  const next = labels(after);
  return labels(before).flatMap(({ words, place }, n) => {
    const names = [...new Set([...Object.keys(place), ...Object.keys(next[n].place)])];
    const changes = names.filter((name) => place[name] !== next[n].place[name]);
    return changes.length ? [`"${words}": ${changes.map((name) => `${name} ${place[name] ?? "-"} > ${next[n].place[name] ?? "-"}`).join(", ")}`] : [];
  });
}

async function main() {
  loadEnv();
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const all = DRAWINGS.flatMap((drawing) => drawing.questions.map((question) => ({ drawing, id: idOf(drawing.section, question) })));
  const readAll = async () => {
    const { data, error } = await db.from(TABLE).select("*").in("id", all.map(({ id }) => id));
    if (error) throw new Error(error.message);
    if (data.length !== all.length) throw new Error(`read ${data.length} questions, not ${all.length}`);
    return new Map((data as Row[]).map((row) => [row.id, row]));
  };

  const before = await readAll();
  const right = new Map(all.map(({ drawing, id }) => [id, { ...before.get(id)!, ...correctedField(before.get(id)!, drawing) }]));
  const files = new Map(DRAWINGS.map((drawing) => [drawing, correctedFile(drawing)]));
  const wrong = all.filter(({ drawing, id }) => !isRight(before.get(id)!, drawing));

  for (const drawing of DRAWINGS) {
    const { section, questions, what } = drawing;
    const mine = wrong.filter((question) => question.drawing === drawing);
    const file = files.get(drawing);
    console.log(`\n${section}, ${questions.length === 1 ? "question" : "questions"} ${questions.length > 3 ? `1-${questions.length}` : questions.join(" and ")}\n  ${what}`);
    if (mine.length) {
      const [old, next] = [before, right].map((rows) => textsOf(rows.get(mine[0].id)!, drawing));
      for (const line of new Set(old.flatMap((html, n) => movesOf(html, next[n])))) console.log(`     ${line}`);
    }
    console.log(`  live questions: ${mine.length ? `${mine.length} to correct` : "already right"} | data file: ${!file ? "none on this branch" : file.copies ? `${file.copies} to correct` : "already right"}`);
  }

  const inFiles = [...files.values()].reduce((sum, file) => sum + (file?.copies ?? 0), 0);
  if (wrong.length + inFiles === 0) return console.log("\nEverything is already right. Nothing to write.");
  console.log(`\n${wrong.length} live questions and ${inFiles} copies in the data files to correct.`);
  if (!process.argv.includes("--write")) return console.log("NOTHING WAS WRITTEN. Add --write to do it.");

  for (const { drawing, id } of wrong) {
    const { error } = await db.from(TABLE).update({ [drawing.field]: right.get(id)![drawing.field] }).eq("id", id);
    if (error) throw new Error(`${id}: ${error.message}. Run it again: what is already right is left alone.`);
  }
  for (const [{ section }, file] of files) if (file?.copies) writeFileSync(dataFile(section), file.text);

  const after = await readAll();
  for (const { id } of all) {
    if (JSON.stringify(after.get(id)) !== JSON.stringify(right.get(id))) throw new Error(`${id}: what came back is not what was written`);
  }
  console.log(`WRITTEN, and read back: ${all.length} questions hold the approved drawings, and nothing else in them changed.`);
}

// Run only when this file IS the command, not when a test imports it.
if ((process.argv[1] ?? "").replace(/\\/g, "/").endsWith("scripts/fix-figure-labels.ts")) {
  main().catch((error) => {
    console.error(`\nSTOPPED: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
