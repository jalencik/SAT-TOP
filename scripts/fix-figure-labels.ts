// ONE-OFF DATA REPAIR - past-paper drawings with a label or a line in the wrong place.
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
// Looking closer at those, three graphs had their numbers at the wrong values.
// In January 2017 question 22 they stood one step too far left: a student who
// read the graph correctly was marked wrong. And on a map in May 2017 two
// names were printed black on dark shapes.
//
// In eight more math questions the lines themselves were wrong: they did not go
// through the points they name. Those are drawn anew in scripts/math-graphs.ts,
// together with January 2017 question 22, whose months were not equally wide.
// That file says how, and this script puts its graphs into the questions.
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
//     near the right edge to fit;
//   - the numbers of a graph were set down beside its line without a scale.
// The drawings that were right from the start turn a title around the point it
// stands on, centre it there, and set the numbers against the axis. So do these.
//
// This is not what CLAUDE.md rule 8 forbids. No renderer can know where a label
// belongs: the place itself was written down wrong.
//
// WHAT KEEPS IT HONEST. All 68 questions are worked out and checked before the
// first one is written, and any of these failing stops the run:
//   1. Without the positions of its labels, a question is the same before and
//      after, letter for letter. No bar, line, point or word can have changed.
//      The words matter twice: a student's highlight is stored as a count of
//      characters, and the words inside a drawing are counted too. A redrawn
//      graph has other lines, so for those only the words are compared, and it
//      takes the place of exactly the one wrong drawing it was made for (`was`).
//   2. A number beside an axis only moves sideways. How high it stands is the
//      value it marks. The two graphs where the number itself had to move are
//      the exception, and `numbers` names what proves the right places.
//   3. The result is exactly the drawing the owner approved in a picture, for an
//      answer the one approved under its own letter; `approved` holds the
//      fingerprints. Every copy therefore ends up identical.
//   4. Right before a question is written it is read once more. If somebody has
//      saved another text since, the run stops and leaves that text alone.
//   5. After writing, every question is read back and has to hold the text that
//      was worked out for it. Nothing but that one text is ever sent.
//
// Safe to run again: a drawing that is already right is reported and left alone.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "./load-env";
import { GRAPHS } from "./math-graphs";

const TABLE = "past_paper_questions";
// Where a student's highlights are kept, as counts of characters into a question.
const HIGHLIGHTS = "past_paper_annotations";

// [what is there now, what belongs there, how often it must be found]
type Move = [string | RegExp, string, number];
export type Drawing = {
  section: string;
  questions: number[];
  field: "stem_html" | "stimulus_html" | "choices";
  what: string;
  moves: Move[];
  // Only where the numbers themselves stood at the wrong values: what proves the right ones.
  numbers?: string;
  // Only where the graph was drawn anew. Like `approved`, one drawing, or one for each answer, A to D,
  // or one for each of the drawings that stand one after another in the question text.
  // `newWords`: numbers may be added after the old words (see redraw below).
  redrawn?: { was: string; svg: string; newWords?: true }[];
  approved: string[];
};

const upTo = (last: number) => Array.from({ length: last }, (_, n) => n + 1);

export const DRAWINGS: Drawing[] = [
  {
    section: "2017-01-usa-math",
    questions: [2],
    field: "stem_html",
    what: "the numbers stand beside their axis, where the line has their values, and the side title beside them",
    // Each pattern also fits the drawing as this script left it the first time,
    // when only the side title and the row of the numbers were put right.
    moves: [
      ...[[60, 32], [100, 92], [166, 173]].map(([now, right]): Move => [
        new RegExp(`<text x="(10|34)" y="${now}" font-size="10"( text-anchor="end")?>`, "g"),
        `<text x="34" y="${right}" font-size="10" text-anchor="end">`,
        1,
      ]),
      ...[[55, 72], [95, 97]].map(([now, right]): Move => [`<text x="${now}" y="185" font-size="10">`, `<text x="${right}" y="185" font-size="10" text-anchor="middle">`, 1]),
      [
        /<text x="(-70" y="100" font-size="10" transform="rotate\(-90 20 100\)|16" y="95" font-size="10" text-anchor="middle" transform="rotate\(-90 16 95\))">/g,
        '<text x="16" y="95" font-size="10" text-anchor="middle" transform="rotate(-90 16 95)">',
        1,
      ],
    ],
    numbers: "the line passes through (2, 4), as the question says, and through (3.5, 7), as in the same question of the Question Bank",
    approved: ["fc2baf68797a"],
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
    what: "in all four answers the side title stands beside the 5, the 5 beside the height it marks, and the 100 where the line of answer A bends",
    moves: [
      [
        /<text x="(10" y="60" font-size="9|18" y="70" font-size="9" text-anchor="middle" transform="rotate\(-90 18 70\))">/g,
        '<text x="18" y="70" font-size="9" text-anchor="middle" transform="rotate(-90 18 70)">',
        1,
      ],
      ['<text x="30" y="60" font-size="9">', '<text x="30" y="63" font-size="9">', 1],
      ['<text x="150" y="126" font-size="9">', '<text x="120" y="145" font-size="9" text-anchor="middle">', 1],
    ],
    numbers: "the official explanation: the cost is 5 for 0 ≤ x ≤ 100, and rises after that",
    approved: ["fdb7b4de9db1", "062acca8c793", "725f4b7126f3", "09e557f8fcde"],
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
    section: "2017-05-usa-reading-p4",
    questions: upTo(11),
    field: "stimulus_html",
    what: "two names on the map stand above their dark shapes, not on them, and a third is clear of its neighbour",
    moves: [
      ['<text x="30" y="200" font-size="14">', '<text x="80" y="188" font-size="14" text-anchor="middle">', 1],
      ['<text x="335" y="245" font-size="14">', '<text x="330" y="198" font-size="14" text-anchor="middle">', 1],
      ['<text x="245" y="225" font-size="14">', '<text x="245" y="220" font-size="14">', 1],
    ],
    approved: ["79281251d4d8"],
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
  ...[...new Set(GRAPHS.map(({ id }) => id))].map((id): Drawing => {
    const mine = GRAPHS.filter((graph) => graph.id === id);
    return {
      section: id.slice(0, -4),
      questions: [Number(id.slice(-3))],
      field: mine[0].answer && !mine[0].inStem ? "choices" : "stem_html",
      what: `drawn anew: ${mine[0].official}`,
      moves: [],
      redrawn: mine,
      approved: mine.map(({ approved }) => approved),
    };
  }),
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
export function moveLabels(html: string, { section, moves, numbers }: Drawing): string {
  let next = html;
  for (const [now, right, times] of moves) {
    if (count(next, now) !== times) throw new Error(`${section}: found ${count(next, now)} labels to move, not ${times}: ${now}`);
    next = next.replaceAll(now, right);
  }
  if (withoutPlaces(html) !== withoutPlaces(next)) throw new Error(`${section}: more than the place of a label would change`);
  const after = labels(next);
  labels(html).forEach(({ words, place }, n) => {
    if (!numbers && /^[\d.,%]+$/.test(words) && place.y !== after[n].place.y) throw new Error(`${section}: the number ${words} would mark another value`);
  });
  return next;
}

// The question with its wrong graph replaced by the one that was drawn for it.
//
// NEW WORDS. Some drawings had no numbers at all, so a student could not read
// them. A drawing marked `newWords` may bring numbers, but only AFTER its old
// words, which stay as they were and in their order: then nothing before them
// moves. Everything after the drawing does move, so main() writes such a
// question only while no student has a highlight in it.
function redraw(html: string, old: string, { section, questions, redrawn }: Drawing, answer: number): string {
  const { was, svg, newWords } = redrawn![answer];
  if (fingerprint(old) !== was) throw new Error(`${section}, question ${questions[0]}: this is not the drawing that was drawn anew`);
  const [before, after] = [old, svg].map((drawing) => labels(drawing).map((label) => label.words));
  const same = JSON.stringify(before) === JSON.stringify(after);
  const added = after.length > before.length && before.every((words, n) => after[n] === words);
  if (!same && !(newWords && added)) throw new Error(`${section}, question ${questions[0]}: the words inside the drawing would change`);
  return html.replace(old, () => svg);
}

// A question text that holds several drawings drawn anew, one after another (the
// four graphs of January 2017, question 39): each takes the place of its own.
function correctedMany(html: string, drawing: Drawing): string {
  const found = html.match(SVG) ?? [];
  if (found.length !== drawing.approved.length) throw new Error(`${drawing.section}: found ${found.length} drawings in one question, not ${drawing.approved.length}`);
  let next = html;
  found.forEach((old, n) => {
    if (fingerprint(old) !== drawing.approved[n]) next = redraw(next, old, drawing, n);
  });
  const results = next.match(SVG)!.map(fingerprint);
  if (results.join() !== drawing.approved.join()) throw new Error(`${drawing.section}: the results (${results.join(", ")}) are not the drawings that were approved`);
  return next;
}

// The same, and the result has to be the approved drawing: for an answer, the
// one with its own letter. Text that already holds it comes back as it is.
export function corrected(html: string, drawing: Drawing, answer = 0): string {
  if (drawing.field !== "choices" && drawing.approved.length > 1) return correctedMany(html, drawing);
  const found = html.match(SVG) ?? [];
  if (found.length !== 1) throw new Error(`${drawing.section}: found ${found.length} drawings in one question, not 1`);
  const approved = drawing.approved[answer];
  if (fingerprint(found[0]) === approved) return html;
  const next = drawing.redrawn ? redraw(html, found[0], drawing, answer) : moveLabels(html, drawing);
  const result = fingerprint(next.match(SVG)![0]);
  if (result !== approved) throw new Error(`${drawing.section}: the result (${result}) is not the drawing that was approved`);
  return next;
}

type Row = { id: string; position: number; stem_html: string; stimulus_html: string | null; choices: { label: string; html: string }[] | null };
type Texts = Pick<Row, "stem_html" | "stimulus_html" | "choices">;

// The texts that hold a drawing: the question, its passage, or its answers A to D.
function textsOf(row: Texts, { section, field }: Drawing): string[] {
  if (field !== "choices") return [row[field]!];
  if (row.choices!.map(({ label }) => label).join("") !== "ABCD") throw new Error(`${section}: the answers are not A, B, C and D`);
  return row.choices!.map(({ html }) => html);
}
const correctedTexts = (row: Texts, drawing: Drawing) => textsOf(row, drawing).map((html, n) => corrected(html, drawing, n));
const correctedField = (row: Texts, drawing: Drawing): Partial<Texts> => {
  const next = correctedTexts(row, drawing);
  return drawing.field === "choices" ? { choices: row.choices!.map((choice, n) => ({ ...choice, html: next[n] })) } : { [drawing.field]: next[0] };
};
export const isRight = (row: Texts, drawing: Drawing) => {
  const next = correctedTexts(row, drawing);
  return textsOf(row, drawing).every((html, n) => html === next[n]);
};

const idOf = (section: string, question: number) => `${section}-${String(question).padStart(3, "0")}`;
const dataFile = (section: string) => path.join("scripts", "data", `${section}.json`);
// Never kept in scripts/data on this branch: eleven questions that exist in the
// database only. Any other file that is missing stops the run.
const DATABASE_ONLY = ["2017-10-usa-math", "2018-10-usa-math"];
// Text the way it stands inside a .json file. The files are changed as text, not
// taken apart and written anew, so nothing else in them moves.
const inJson = (text: string) => JSON.stringify(text).slice(1, -1);

function correctedFile(drawing: Drawing): { text: string; copies: number } | null {
  const file = dataFile(drawing.section);
  if (!existsSync(file)) {
    if (DATABASE_ONLY.includes(drawing.section)) return null;
    throw new Error(`${file} is missing`);
  }
  let text = readFileSync(file, "utf8");
  const mine = () => (JSON.parse(text) as { questions: Row[] }).questions.filter((q) => drawing.questions.includes(q.position));
  // Drawing by drawing, because one question text can hold several.
  const wrong = mine().flatMap((q) => {
    const next = correctedTexts(q, drawing);
    return textsOf(q, drawing).flatMap((html, n) => {
      const [old, fresh] = [html, next[n]].map((t) => t.match(SVG)!);
      return old.flatMap((svg, k) => (svg === fresh[k] ? [] : [[inJson(svg), inJson(fresh[k])]]));
    });
  });
  for (const [now, right] of wrong) text = text.replace(now, () => right);
  if (!mine().every((q) => isRight(q, drawing))) throw new Error(`${file}: a copy did not take the correction`);
  return { text, copies: wrong.length };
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
  const read = async (ids: string[]) => {
    const { data, error } = await db.from(TABLE).select("*").in("id", ids);
    if (error) throw new Error(error.message);
    if (data.length !== ids.length) throw new Error(`read ${data.length} questions, not ${ids.length}`);
    return new Map((data as Row[]).map((row) => [row.id, row]));
  };
  const everyId = all.map(({ id }) => id);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  // A drawing with new words moves every character after it, and a highlight is
  // stored as a count of characters. So such a question is written only while
  // nobody has a highlight in it, counted again right before it is written.
  const bringsWords = (drawing: Drawing) => (drawing.redrawn ?? []).some(({ newWords }) => newWords);
  const highlights = async (id: string) => {
    const { count, error } = await db.from(HIGHLIGHTS).select("id", { count: "exact", head: true }).eq("question_id", id);
    if (error) throw new Error(`${id}: the highlights could not be counted: ${error.message}`);
    return count ?? 0;
  };

  const before = await read(everyId);
  const right = new Map(all.map(({ drawing, id }) => [id, { ...before.get(id)!, ...correctedField(before.get(id)!, drawing) }]));
  const files = new Map(DRAWINGS.map((drawing) => [drawing, correctedFile(drawing)]));
  const wrong = all.filter(({ drawing, id }) => !isRight(before.get(id)!, drawing));

  for (const drawing of DRAWINGS) {
    const { section, questions, what, numbers, redrawn } = drawing;
    const mine = wrong.filter((question) => question.drawing === drawing);
    const file = files.get(drawing);
    console.log(`\n${section}, ${questions.length === 1 ? "question" : "questions"} ${questions.length > 3 ? `1-${questions.length}` : questions.join(" and ")}\n  ${what}${numbers ? `\n  why the numbers belong there: ${numbers}` : ""}`);
    if (mine.length && !redrawn) {
      const [old, next] = [before, right].map((rows) => textsOf(rows.get(mine[0].id)!, drawing));
      for (const line of new Set(old.flatMap((html, n) => movesOf(html, next[n])))) console.log(`     ${line}`);
    }
    console.log(`  live questions: ${mine.length ? `${mine.length} to correct` : "already right"} | data file: ${!file ? "none on this branch" : file.copies ? `${file.copies} to correct` : "already right"}`);
    if (bringsWords(drawing)) for (const { id } of mine) console.log(`  new numbers in the drawing; highlights in ${id} now: ${await highlights(id)} (it is written only at 0)`);
  }

  const inFiles = [...files.values()].reduce((sum, file) => sum + (file?.copies ?? 0), 0);
  if (wrong.length + inFiles === 0) return console.log("\nEverything is already right. Nothing to write.");
  console.log(`\n${wrong.length} live questions and ${inFiles} copies in the data files to correct.`);
  if (!process.argv.includes("--write")) return console.log("NOTHING WAS WRITTEN. Add --write to do it.");

  let written = 0;
  const leftAlone: string[] = [];
  try {
    // The files first, because git can bring those back. Worked out again one by
    // one: three of the drawings stand in the same file.
    for (const drawing of DRAWINGS) {
      const file = correctedFile(drawing);
      if (file?.copies) writeFileSync(dataFile(drawing.section), file.text);
    }
    for (const { drawing, id } of wrong) {
      const { field } = drawing;
      if (bringsWords(drawing)) {
        const found = await highlights(id);
        if (found > 0) {
          console.log(`  LEFT ALONE: ${id} has ${found} highlight${found === 1 ? "" : "s"} now, and new words would move them.`);
          leftAlone.push(id);
          continue;
        }
      }
      const now = (await read([id])).get(id)!;
      if (!same(now[field], before.get(id)![field])) throw new Error(`somebody has just saved another text for ${id}, and it was left alone`);
      const { error } = await db.from(TABLE).update({ [field]: right.get(id)![field] }).eq("id", id);
      if (error) throw new Error(`${id}: ${error.message}`);
      written++;
    }
    const after = await read(everyId);
    for (const { drawing: { field }, id } of all) {
      if (leftAlone.includes(id)) continue;
      if (!same(after.get(id)![field], right.get(id)![field])) throw new Error(`${id}: what came back is not what was written`);
    }
  } catch (error) {
    const why = error instanceof Error ? error.message : error;
    throw new Error(`${why}. ${written} of ${wrong.length} live questions are written. Run it again: what is already right is left alone.`);
  }
  console.log(`WRITTEN, and read back: ${all.length - leftAlone.length} questions hold the approved drawings.`);
  if (leftAlone.length) console.log(`NOT WRITTEN, because students have highlights there: ${leftAlone.join(", ")}. Their data file already holds the new drawing.`);
}

// Run only when this file IS the command, not when a test imports it.
if ((process.argv[1] ?? "").replace(/\\/g, "/").endsWith("scripts/fix-figure-labels.ts")) {
  main().catch((error) => {
    console.error(`\nSTOPPED: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
