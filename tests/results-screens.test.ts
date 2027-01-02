import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as way from "../src/components/climb/way";
import * as grade from "../src/lib/mock-review-grade";
import * as scoreEstimate from "../src/lib/score-estimate";
import { makeT } from "../src/lib/i18n/translate";
import type { ScoreEstimate } from "../src/lib/score-estimate";
import type { ExamVariant, FinishedModule } from "../src/lib/mock-session";
import type { SkillToPractice } from "../src/lib/mock-review-grade";

// WHAT A STUDENT IS TOLD ABOUT A FINISHED MOCK.
//
// The results say one score, what it is made of, and which skills to practice
// next. They must never say which kind of Module 2 the student was given: the
// screen once printed "Module 2 (easy)" to somebody who had just sat for two
// hours. And the skills come out of the answer key, so only the student whose
// exam it was may ask for them, and only once it is over.
//
// A client component cannot be imported under the react-server condition this
// runner uses. So each file is transpiled and run WHOLE, with its imports faked
// (as in tests/counts-and-buttons.test.ts), and what it draws is read back.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: normalise line endings before any multi-line pattern.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

type Props = Record<string, unknown>;
type Jsx = { type: unknown; props: Props };
type Drawn = { tag: string; props: Props; inside: Piece[] };
type Piece = Drawn | string;

const jsx = (type: unknown, props: Props): Jsx => ({ type, props });
const Fragment = Symbol("Fragment");
const nothing = () => null;

// Runs one of the app's own files with stand-ins for its imports, and hands back
// what it exports.
function appFile(file: string, fakes: Props): Props {
  const js = ts.transpileModule(read(file), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const imports: Props = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment },
    "next/link": { __esModule: true, default: "a" },
    ...fakes,
  };
  const exported: Props = {};
  const start = vm.runInThisContext(`(function (exports, require) {\n${js}\n})`, { filename: file }) as (
    exported: Props,
    load: (name: string) => unknown
  ) => void;
  start(exported, (name) => {
    assert.ok(name in imports, `${file} imports ${name}, and this test has no stand-in for it`);
    return imports[name];
  });
  return exported;
}

// What a component returns, down to plain tags and text.
function draw(node: unknown): Piece[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(draw);
  const { type, props } = node as Jsx;
  if (typeof type === "function") return draw(type(props));
  if (type === Fragment) return draw(props.children);
  // What is inside is in `inside`, already drawn.
  const { children, ...rest } = props;
  return [{ tag: String(type), props: rest, inside: draw(children) }];
}

const text = (pieces: Piece[]): string => pieces.map((p) => (typeof p === "string" ? p : text(p.inside))).join("");
const tags = (pieces: Piece[], tag?: string): Drawn[] =>
  pieces
    .flatMap((p) => (typeof p === "string" ? [] : [p, ...tags(p.inside)]))
    .filter((t) => tag === undefined || t.tag === tag);
// The same screen with one tag and everything in it taken out.
const without = (pieces: Piece[], tag: string): Piece[] =>
  pieces
    .filter((p) => typeof p === "string" || p.tag !== tag)
    .map((p) => (typeof p === "string" ? p : { ...p, inside: without(p.inside, tag) }));

// The least height a class gives, in pixels: min-h-11, min-h-[4.25rem].
function leastHeight(drawn: Drawn): number {
  const found = /(?:^|\s)min-h-(?:(\d+)|\[([\d.]+)(rem|px)\])/.exec(String(drawn.props.className));
  assert.ok(found, `no height on <${drawn.tag} class="${drawn.props.className}">`);
  if (found[1]) return Number(found[1]) * 4;
  return Number(found[2]) * (found[3] === "rem" ? 16 : 1);
}

// ---------------------------------------------------------------------------

const NEXT = "src/components/mock/PracticeNext.tsx";
// Drawn in English, the default language, so the checks read the owner's words.
const english = { "@/lib/i18n/client": { useT: () => makeT("en") } };
const practiceNext = appFile(NEXT, { ...english, "@/components/app/icons": { ChevronRightIcon: nothing } });
const drawNext = (skills: SkillToPractice[] | null) => draw(jsx(practiceNext.PracticeNext, { skills }));

// Three real skill names have a comma in them, and a link that joins names with
// commas sends such a student to an empty set. The last one is made up, out of
// everything an address gives a meaning of its own.
const SKILLS: SkillToPractice[] = [
  { section: "math", skill: "Lines, angles, and triangles", missed: 3, total: 4 },
  { section: "rw", skill: "Form, Structure, and Sense", missed: 2, total: 5 },
  { section: "math", skill: "50% & more? #1 + x=y/z", missed: 1, total: 1 },
];

describe("Practice these next", () => {
  test("every link opens a set on that skill and no other, whatever is in its name", () => {
    const links = tags(drawNext(SKILLS), "a");
    assert.equal(links.length, SKILLS.length);
    links.forEach((link, i) => {
      const href = String(link.props.href);
      assert.doesNotMatch(href, /[\s"<>]/, `${href} is not a clean address`);
      const url = new URL(href, "https://satop.uz");
      assert.equal(url.pathname, `/app/question-bank/${SKILLS[i].section}/practice`);
      assert.equal(url.hash, "", "a # in the name cut the address short");
      assert.deepEqual(url.searchParams.getAll("skills"), [SKILLS[i].skill]);
      assert.deepEqual([...url.searchParams.keys()].sort(), ["len", "skills"]);
    });
  });

  test("the set is as long as the screen says, and a length the practice page accepts", () => {
    const page = stripComments(read("src/app/app/question-bank/[section]/practice/page.tsx"));
    const sizes = /SESSION_SIZES = \[([\d, ]+)\]/.exec(page);
    assert.ok(sizes, "cannot read the lengths the practice page accepts");
    // One `skills=` for each skill is what the page reads, too.
    assert.match(page, /parseMulti\(sp\.skills\)/);
    const screen = drawNext(SKILLS);
    const len = new URL(String(tags(screen, "a")[0].props.href), "https://satop.uz").searchParams.get("len");
    assert.ok(sizes[1].split(",").map(Number).includes(Number(len)), `the practice page has no set of ${len}`);
    assert.match(text(screen), new RegExp(`a set of ${len}\\b`));
  });

  test("a link says the skill and what it cost, and is at least 44px high", () => {
    const [first] = tags(drawNext(SKILLS), "a");
    assert.match(text([first]), /^Lines, angles, and triangles/);
    assert.match(text([first]), /3 of 4 missed/);
    for (const link of tags(drawNext(SKILLS), "a")) assert.ok(leastHeight(link) >= 44, "under 44px");
  });

  test("on their way: three empty rows as high as the real ones, marked as busy", () => {
    const waiting = drawNext(null);
    const rows = tags(waiting, "li");
    assert.equal(rows.length, 3);
    assert.equal(text(rows), "", "a row that is still empty says something");
    assert.equal(tags(waiting, "a").length, 0, "there is something to press before there is anything to open");
    const [section] = tags(waiting, "section");
    assert.equal(section.props["aria-busy"], true, "a screen reader is not told that the list is on its way");

    const ready = drawNext(SKILLS);
    assert.equal(tags(ready, "section")[0].props["aria-busy"], false, "the list stays busy after it has arrived");
    assert.equal(leastHeight(rows[0]), leastHeight(tags(ready, "a")[0]), "the page jumps when the skills arrive");
    // The section has a name in both, so what is busy can be told.
    for (const screen of [waiting, ready]) {
      const [box] = tags(screen, "section");
      const title = tags(screen, "h2").find((h) => h.props.id === box.props["aria-labelledby"]);
      assert.ok(title && text([title]) !== "", "the section has lost its name");
    }
  });

  test("nothing to practice draws nothing at all", () => {
    assert.deepEqual(drawNext([]), []);
  });
});

// ---------------------------------------------------------------------------

const RESULTS = "src/components/mock/ExamResults.tsx";
const SESSION = "0f6e2c1a-0000-4000-8000-000000000001";

const sat = (seq: number, variant: ExamVariant = "base", endedBy: FinishedModule["endedBy"] = "student") =>
  ({
    seq,
    section: seq <= 2 ? "rw" : "math",
    moduleNo: seq % 2 === 1 ? 1 : 2,
    variant,
    rawScore: 10 + seq,
    questionCount: seq <= 2 ? 27 : 22,
    endedBy,
  }) satisfies FinishedModule;

const ESTIMATE: ScoreEstimate = {
  rw: { section: "rw", raw: 23, rawMax: 54, low: 510, high: 550, mid: 530, ability: 0 },
  math: { section: "math", raw: 27, rawMax: 44, low: 570, high: 610, mid: 590, ability: 0 },
  totalLow: 1080,
  totalHigh: 1160,
  totalMid: 1120,
  calibratedItems: 12,
  totalItems: 98,
};

// The results as they are first drawn, and again once the skills have answered.
async function results(
  finished: FinishedModule[],
  estimate: ScoreEstimate | null,
  getSkillsToPractice: (sessionId: string) => Promise<SkillToPractice[]> = async () => SKILLS
) {
  let skills: unknown;
  const effects: (() => unknown)[] = [];
  const { ExamResults } = appFile(RESULTS, {
    react: {
      useState: (first: unknown) => [skills === undefined ? first : skills, (next: unknown) => (skills = next)],
      useEffect: (effect: () => unknown) => effects.push(effect),
    },
    "@/lib/mock-skills": { getSkillsToPractice },
    "@/lib/score-estimate": scoreEstimate,
    "@/components/mock/PracticeNext": practiceNext,
    "@/components/practice/exam-icons": { ChevronDownIcon: nothing },
    "@/components/app/icons": { ChevronRightIcon: nothing },
    "@/components/pro/ProLock": { ProBadge: nothing },
    ...english,
  });
  const screen = () => draw(jsx(ExamResults, { sessionId: SESSION, finished, estimate }));
  const first = screen();
  effects.splice(0).forEach((effect) => effect());
  await new Promise((done) => setImmediate(done));
  return { first, then: screen() };
}

const FOUR = [sat(1), sat(2, "easy"), sat(3), sat(4, "hard")];

describe("the results of a mock", () => {
  test("no student is told which Module 2 was theirs", async () => {
    const { first } = await results(FOUR, ESTIMATE);
    assert.doesNotMatch(text(first), /\b(easy|hard|base|variant)\b/i);
    // Not by a word, a color or a label for screen readers either: the other
    // kind of Module 2 draws the very same screen.
    const swapped = await results([sat(1), sat(2, "hard"), sat(3), sat(4, "easy")], ESTIMATE);
    assert.equal(JSON.stringify(swapped.first), JSON.stringify(first));
  });

  test("nor by any other screen of a mock", () => {
    for (const file of [
      RESULTS,
      NEXT,
      "src/components/mock/ExamScreen.tsx",
      "src/components/mock/ReviewQuestionTables.tsx",
      "src/app/app/mocks/page.tsx",
      "src/app/app/mocks/[sessionId]/review/(table)/page.tsx",
      "src/app/app/mocks/[sessionId]/review/[n]/page.tsx",
      "src/app/app/performance/page.tsx",
    ]) {
      const src = stripComments(read(file));
      assert.doesNotMatch(src, /\.variant\b/, `${file} reads which kind of module it was`);
      if (file.includes("mock")) assert.doesNotMatch(src, /\b(easy|hard)\b/i, `${file} says easy or hard`);
    }
  });

  test("each section has one number, and its range waits in the closed line at the end", async () => {
    const { first } = await results(FOUR, ESTIMATE);
    const open = text(without(first, "details"));
    for (const { mid, low, high } of [ESTIMATE.rw, ESTIMATE.math]) {
      assert.equal(open.split(String(mid)).length, 2, `${mid} is not there exactly once`);
      for (const edge of [low, high]) assert.ok(!open.includes(String(edge)), `${edge} stands beside the score`);
    }
    const [details] = tags(first, "details");
    assert.ok(!details.props.open, "the explanation is open before anybody asked");
    for (const edge of [510, 550, 570, 610]) assert.match(text([details]), new RegExp(`\\b${edge}\\b`));
    assert.ok(leastHeight(tags([details], "summary")[0]) >= 44, "the line that opens it is under 44px");
  });

  test("without an estimate the sections say the counts, and nothing explains a score", async () => {
    const { first } = await results([sat(1), sat(2, "easy")], null);
    assert.match(text(first), /23 of 54/);
    assert.equal(tags(first, "details").length, 0);
    assert.doesNotMatch(text(first), /estimate|the scores/i);
  });

  test("the sentence about Module 2 is there only when a Module 2 was reached", async () => {
    const rule = /Module 2 follows from how Module 1 went/;
    assert.match(text((await results(FOUR, ESTIMATE)).first), rule);
    assert.match(text((await results([sat(1), sat(2)], null)).first), rule);
    // An attempt that ended in its first module: Module 2 is not named at all.
    assert.doesNotMatch(text((await results([sat(1, "base", "violation")], null)).first), /Module 2/);
  });

  test("a module that scored zero says why", async () => {
    const { first } = await results([sat(1), sat(2), sat(3, "base", "violation"), sat(4, "base", "timeout")], null);
    const row = (name: string) => text(tags(first, "li").filter((li) => text([li]).startsWith(name)));
    assert.match(row("Math, Module 1"), /focus mode, scores 0/);
    assert.match(row("Math, Module 2"), /Time ran out/);
    assert.doesNotMatch(row("Reading & Writing, Module 1"), /focus|time/i);
  });

  test("the skills are asked for by this attempt, and take the place of the empty rows", async () => {
    const asked: string[] = [];
    const { first, then } = await results(FOUR, ESTIMATE, async (sessionId) => {
      asked.push(sessionId);
      return SKILLS;
    });
    assert.deepEqual(asked, [SESSION]);
    // The report link is there from the start; no skill link is yet.
    const skillLinks = (pieces: Piece[]) =>
      tags(pieces, "a").filter((a) => String(a.props.href).includes("/question-bank/"));
    assert.equal(skillLinks(first).length, 0);
    assert.equal(skillLinks(then).length, SKILLS.length);
    assert.match(text(then), /Lines, angles, and triangles/);
    assert.ok(tags(first, "a").some((a) => a.props.href === `/app/mocks/${SESSION}/report`));
  });

  test("when they cannot be read, the section goes away and the results stay", async () => {
    const { then } = await results(FOUR, ESTIMATE, async () => {
      throw new Error("offline");
    });
    assert.doesNotMatch(text(then), /Practice these next/);
    assert.match(text(then), /Your modules/);
  });
});

// ---------------------------------------------------------------------------

describe("the score on the mountain", () => {
  const picture = { __esModule: true, default: { src: "/m.webp", width: 1, height: 1 } };
  const { ResultHeader } = appFile("src/components/climb/ResultHeader.tsx", {
    "@/components/climb/Mountain": appFile("src/components/climb/Mountain.tsx", {
      "./mountain-phone.webp": picture,
      "./mountain-wide.webp": picture,
      "./way": way,
    }),
  });

  // What the exam screen hands to it: the code between value={ and its brace.
  const screen = stripComments(read("src/components/mock/ExamScreen.tsx"));
  const header = screen.slice(screen.indexOf("<ResultHeader"), screen.indexOf("</ResultHeader>"));
  function given(name: string): (estimate: ScoreEstimate | null) => string {
    const at = header.indexOf(`${name}={`);
    assert.notEqual(at, -1, `the exam screen gives the header no ${name}`);
    const from = at + name.length + 2;
    let depth = 1;
    let to = from;
    for (; depth > 0; to++) {
      if (header[to] === "{") depth++;
      else if (header[to] === "}") depth--;
    }
    // t is the screen's own translator, here in English.
    const run = new Function("estimate", "correct", "asked", "t", `return (${header.slice(from, to - 1)});`);
    return (estimate) => run(estimate, 50, 98, makeT("en"));
  }

  test("it is one number, and its range is the small line under it", () => {
    const [value, note] = [given("value")(ESTIMATE), given("note")(ESTIMATE)];
    assert.equal(value, "1120");
    assert.equal(note, "Estimated score, between 1080 and 1160");

    const drawn = draw(jsx(ResultHeader, { title: "Exam complete", value, note, climb: { height: 0.6, flag: "1600" } }));
    const said = (words: string) => {
      const found = tags(drawn, "p").filter((p) => text([p]) === words);
      assert.equal(found.length, 1, `"${words}" is not one line of its own`);
      return String(found[0].props.className);
    };
    assert.match(said(value), /\bfont-heading\b/);
    assert.match(said(note), /\btext-base\b/);
    assert.equal(text(tags(drawn, "h1")), "Exam complete");
  });

  test("without an estimate it is the count, and is not called a score", () => {
    assert.equal(given("value")(null), "50 of 98");
    assert.doesNotMatch(given("note")(null), /score/i);
  });

  test("the mountain is a picture and says nothing to a screen reader", () => {
    const drawn = draw(jsx(ResultHeader, { title: "Exam complete", climb: { height: 1, flag: "1600" } }));
    const picture = tags(drawn, "div").find((div) => tags(div.inside, "svg").length > 0);
    assert.equal(picture?.props["aria-hidden"], "true");
    for (const img of tags(drawn, "img")) assert.equal(img.props.alt, "");
  });
});

// ---------------------------------------------------------------------------

// A database of plain rows that can filter and nothing else, so what comes back
// is only what the reads asked for.
type Row = Record<string, unknown>;
interface Query extends PromiseLike<{ data: unknown; error: null }> {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  in(column: string, values: unknown[]): Query;
  order(column: string): Query;
  range(from: number, to: number): Query;
  maybeSingle(): Query;
}
function database(tables: Record<string, Row[]>) {
  const reads: { table: string; where: Row }[] = [];
  const from = (table: string): Query => {
    const where: Row = {};
    reads.push({ table, where });
    let rows = tables[table];
    let single = false;
    const query: Query = {
      select: () => query,
      eq(column, value) {
        where[column] = value;
        rows = rows.filter((row) => row[column] === value);
        return query;
      },
      in(column, values) {
        rows = rows.filter((row) => values.includes(row[column]));
        return query;
      },
      order: () => query,
      range: () => query,
      maybeSingle() {
        single = true;
        return query;
      },
      then: (ok, bad) =>
        Promise.resolve({ data: single ? (rows[0] ?? null) : rows, error: null } as const).then(ok, bad),
    };
    return query;
  };
  return { reads, client: { from } };
}

describe("the skills to practice come from the student's own finished exam, or not at all", () => {
  // One module of three questions: one right, one wrong, one left blank.
  const tables = {
    mock_sessions: [{ id: SESSION, user_id: "student" }],
    mock_session_modules: [
      { session_id: SESSION, seq: 1, mock_module_id: "m1", submitted_at: "2026-12-01T10:00:00Z", raw_score: 1, ended_by: "student" },
    ],
    mock_modules: [{ id: "m1", section: "math", module_no: 1, question_count: 3 }],
    mock_questions: ["a", "b", "c"].map((question_id, i) => ({ mock_module_id: "m1", position: i + 1, question_id })),
    mock_answers: [
      { session_id: SESSION, question_id: "a", choice: "A", marked_for_review: false },
      { session_id: SESSION, question_id: "b", choice: "B", marked_for_review: false },
    ],
    questions: ["a", "b", "c"].map((id) => ({
      id,
      question_type: "mcq",
      correct_answer: "A",
      domain: "Algebra",
      skill: id === "c" ? "Linear functions" : "Linear inequalities",
      difficulty: "M",
    })),
  };

  async function ask(sessionId: string, who: string, phase = "complete", status = "submitted") {
    const db = database(tables);
    const states: string[] = [];
    const review = appFile("src/lib/mock-review.ts", {
      "server-only": {},
      "@/lib/supabase/server": { createServerSupabaseClient: () => db.client },
      "@/lib/current-user": { getCurrentUserId: async () => who },
      "@/lib/supabase/fetch-all": {
        fetchAllRows: async (page: (from: number, to: number) => Query) => (await page(0, 999)).data,
      },
      "@/lib/mathml": { renderableHtml: (html: unknown) => html },
      "@/lib/mock-session": {
        getExamState: async (id: string) => {
          states.push(id);
          return { phase, status, mockTitle: "Mock 1", scoreEstimate: null, finished: [] };
        },
      },
      "@/lib/exam-containment": { liveExamQuestionIds: async () => new Set() },
      "@/lib/mock-review-grade": grade,
      "@/lib/book-own-id": { isBookOwnId: () => false },
      "@/lib/mock-questions": { readOwnMockKeys: async () => [], readOwnReviewQuestion: async () => assert.fail() },
    });
    const noted: { userId: string; questions: string[] }[] = [];
    const { getSkillsToPractice } = appFile("src/lib/mock-skills.ts", {
      "@/lib/mock-review": review,
      "@/lib/mock-review-grade": grade,
      "@/lib/current-user": { getCurrentUserId: async () => who },
      // The notebook (Pro) is handed the rows of the same review.
      "@/lib/notebook": {
        addMockMistakes: async (userId: string, rows: { questionId: string }[]) => {
          noted.push({ userId, questions: rows.map((r) => r.questionId) });
        },
      },
    }) as { getSkillsToPractice: (id: string) => Promise<SkillToPractice[]> };
    return { skills: await getSkillsToPractice(sessionId), reads: db.reads, states, noted };
  }
  const tablesRead = (reads: { table: string }[]) => reads.map((r) => r.table);

  test("the student whose exam it was gets the skills it cost, the blank one too", async () => {
    const { skills, reads } = await ask(SESSION, "student");
    assert.deepEqual(skills, [
      { section: "math", skill: "Linear functions", missed: 1, total: 1 },
      { section: "math", skill: "Linear inequalities", missed: 1, total: 2 },
    ]);
    assert.deepEqual(reads[0], { table: "mock_sessions", where: { id: SESSION, user_id: "student" } });
  });

  test("the notebook gets this exam's rows, for this student, and nobody else's", async () => {
    const mine = await ask(SESSION, "student");
    assert.equal(mine.noted.length, 1);
    assert.equal(mine.noted[0].userId, "student");
    assert.ok(mine.noted[0].questions.length > 0);
    assert.deepEqual((await ask(SESSION, "somebody else")).noted, []);
  });

  test("anybody else gets an empty list, and nothing past the attempt itself is read", async () => {
    const { skills, reads, states } = await ask(SESSION, "somebody else");
    assert.deepEqual(skills, []);
    assert.deepEqual(tablesRead(reads), ["mock_sessions"]);
    assert.deepEqual(states, []);
  });

  test("an exam that is still going on gives an empty list, and its answer key is not read", async () => {
    for (const [phase, status] of [
      ["live", "in_progress"],
      ["awaiting_start", "in_progress"],
      ["complete", "in_progress"],
    ]) {
      const { skills, reads, states } = await ask(SESSION, "student", phase, status);
      assert.deepEqual(skills, []);
      assert.deepEqual(states, [SESSION]);
      assert.deepEqual(tablesRead(reads), ["mock_sessions"], `${phase}: read before the exam was over`);
    }
  });

  test("something that is not an attempt's id reaches no database", async () => {
    const { skills, reads } = await ask("../admin", "student");
    assert.deepEqual(skills, []);
    assert.deepEqual(reads, []);
  });

  test("the public endpoint gives skills and counts, and has no other door", () => {
    // Every exported function of a "use server" file can be called by anybody.
    const src = stripComments(read("src/lib/mock-skills.ts"));
    assert.match(src, /^"use server";/);
    assert.deepEqual(src.match(/^export .*?(?=\()/gm), ["export async function getSkillsToPractice"]);
    assert.doesNotMatch(src, /\.from\(|correct_answer|createServerSupabaseClient/, "it reads around the checks");
  });
});
