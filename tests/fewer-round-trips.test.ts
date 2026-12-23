import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { ACTIVATE_ROUND_WORDS } from "../src/lib/ai-explain-limits";
import { pickLastFinished } from "../src/lib/mock-history";
import { ROLE_LABELS } from "../src/lib/roles";
import { parseStoredEstimate } from "../src/lib/score-estimate";
import { fetchAllRows, idSlices } from "../src/lib/supabase/fetch-all";
import type { CommunityMessage } from "../src/lib/community";
import type { MockListItem } from "../src/lib/mock-session";
import type { PastPaperListRow } from "../src/lib/past-papers";
import type { ScoreEstimate } from "../src/lib/score-estimate";
import type { DifficultyFilter, PracticeCard, WordWithRating } from "../src/lib/vocabulary";

// FOUR LISTS THAT WAITED FOR THE DATABASE TWICE.
//
// The database is in Tokyo and the server in Ohio, so a read that waits for
// another adds about 0.2 seconds to the page. Past Papers, the mocks list, the
// vocabulary lists and the Community room each asked for one part, waited, and
// only then asked for the rest - and in none of them did the second question
// need the first one's answer.
//
// The real functions run here against a small fake database that counts those
// waits. Each must wait ONCE, and must give the answer it always gave: the
// tests about answers were green on the old code too - all but one, the mocks
// list past 1,000 module rows, which was a fault the old read already had.
//
// Lifted out of the source and run, the house pattern (see
// tests/question-cards-open-themselves.test.ts): a "use server" module cannot
// be imported under the react-server condition this runner imposes.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: normalise line endings before any multi-line pattern.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

const ME = "me";
// Everything the other student owns has "theirs" in its id, so one look at what
// left the database finds a read that lost its filter (CLAUDE.md rule 3).
const THEM = "theirs";

type Row = Record<string, unknown>;
type Answer = { data: Row[] | null; error: { code: string; message: string } | null };
const TIMED_OUT = { code: "57014", message: "canceling statement due to statement timeout" };
// PostgREST sends no more rows than this at once, and does not say so.
const MAX_ROWS = 1000;
// A read is a GET, so a list of ids stands in its address, 39 characters each.
// Past this the client gives up on the request, the same way every time.
const MAX_ADDRESS = 16_000;
const TOO_LONG = { code: "", message: "HeadersOverflowError: Headers Overflow Error" };
// The column that says which row of the parent a row belongs to.
const PARENT_ID: Record<string, string> = { mock_sessions: "session_id", vocabulary_words: "word_id" };

// THE FAKE DATABASE.
//
// A read STARTS when it is awaited and not before, exactly as the real client's
// does. It FINISHES only when the function has nothing left to ask without an
// answer, together with every other read still open: one trip to Tokyo and
// back. So trips[0] is every read that started before any had finished,
// trips[1] every read that waited for one of those, and trips.length is how
// often the function waited.
function database(
  tables: Record<string, Row[]>,
  functions: Record<string, (args: Row) => Row[]> = {},
  broken?: string
) {
  const trips: string[][] = [];
  const handedOver: Row[] = [];
  const timesRead: Record<string, number> = {};
  let open: (() => void)[] = [];

  function start(name: string, rows: Row[], address = 0): Promise<Answer> {
    return new Promise((resolve) => {
      if (open.length === 0) {
        trips.push([]);
        setImmediate(() => {
          const finished = open;
          open = [];
          for (const finish of finished) finish();
        });
      }
      trips[trips.length - 1].push(name);
      open.push(() => {
        if (name === broken) return resolve({ data: null, error: TIMED_OUT });
        if (address > MAX_ADDRESS) return resolve({ data: null, error: TOO_LONG });
        handedOver.push(...rows);
        resolve({ data: rows, error: null });
      });
    });
  }

  function from(table: string) {
    let columns = "";
    let address = 0;
    let page = [0, MAX_ROWS - 1];
    const sorts: { column: string; ascending: boolean }[] = [];
    const filters: ((row: Row) => boolean)[] = [];
    const parentFilters: ((row: Row) => boolean)[] = [];
    // "status" is this table's own column, "vocabulary_words.status" its parent's.
    function keep(column: string, wanted: (value: unknown) => boolean) {
      const [name, parent] = column.split(".").reverse();
      (parent ? parentFilters : filters).push((row) => wanted(row[name]));
    }

    function rows(): Row[] {
      let found = (tables[table] ?? []).filter((row) => filters.every((keep) => keep(row)));

      // "mock_sessions!inner(user_id)": the session a module belongs to. A
      // filter on the parent only empties the EMBED; it is !inner that then
      // drops the row. PostgREST's own rule, and why a lost !inner is a leak.
      const embed = columns.match(/(\w+)(!inner)?\(([^()]+)\)/);
      if (embed) {
        const [, parent, inner, list] = embed;
        const owners = new Map((tables[parent] ?? []).map((p) => [p.id, p]));
        found = found
          .map((row) => {
            const owner = owners.get(row[PARENT_ID[parent]]);
            const kept = owner && parentFilters.every((keeps) => keeps(owner)) ? owner : null;
            const columnsOfIt = list.split(",").map((column) => column.trim());
            return { ...row, [parent]: kept && Object.fromEntries(columnsOfIt.map((column) => [column, kept[column]])) };
          })
          .filter((row) => !inner || row[parent] !== null);
      }

      // Postgres promises no order to a read that asks for none, and none to
      // the rows its order calls equal, so two pages of such a list can come
      // from two different orders.
      timesRead[table] = (timesRead[table] ?? 0) + 1;
      if (timesRead[table] % 2 === 0) found.reverse();
      found.sort((a, b) => {
        for (const { column, ascending } of sorts) {
          const by = String(a[column]).localeCompare(String(b[column]));
          if (by !== 0) return ascending ? by : -by;
        }
        return 0;
      });

      // Only the columns that were asked for come back.
      const asked: string[] = columns.match(/\w+/g) ?? [];
      return found
        .slice(page[0], Math.min(page[1] + 1, page[0] + MAX_ROWS))
        .map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => asked.includes(column))));
    }

    const query = {
      select(list: string) {
        columns = list;
        return query;
      },
      eq(column: string, value: unknown) {
        keep(column, (it) => it === value);
        return query;
      },
      neq(column: string, value: unknown) {
        keep(column, (it) => it !== value);
        return query;
      },
      lte(column: string, value: string) {
        keep(column, (it) => String(it) <= value);
        return query;
      },
      in(column: string, values: unknown[]) {
        address += values.length * 39;
        const wanted = new Set(values);
        keep(column, (it) => wanted.has(it));
        return query;
      },
      order(column: string, options?: { ascending: boolean }) {
        sorts.push({ column, ascending: options?.ascending ?? true });
        return query;
      },
      range(first: number, last: number) {
        page = [first, last];
        return query;
      },
      limit(count: number) {
        page = [0, count - 1];
        return query;
      },
      then(done: (answer: Answer) => unknown, failed?: (reason: unknown) => unknown) {
        return start(table, rows(), address).then(done, failed);
      },
    };
    return query;
  }

  const rpc = (name: string, args: Row = {}) => ({
    then(done: (answer: Answer) => unknown, failed?: (reason: unknown) => unknown) {
      return start(name, functions[name]?.(args) ?? []).then(done, failed);
    },
  });

  return { from, rpc, trips, handedOver };
}
type Database = ReturnType<typeof database>;

// Transpiles a piece of the app's TypeScript and runs it as the body of a
// function taking `params`. `cjs`, not the CommonJS name: the lint rule
// @next/next/no-assign-module-variable refuses that name even in a test.
function lift<T>(body: string, params: string[]): (...args: unknown[]) => T {
  const source = `cjs.exports = function make(${params.join(", ")}) {\n${body}\n};`;
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: "lifted.ts",
  }).outputText;
  const cjs = { exports: undefined as unknown };
  (vm.runInThisContext(`(function (cjs) {\n${js}\n})`) as (c: typeof cjs) => void)(cjs);
  return cjs.exports as (...args: unknown[]) => T;
}

// One function out of one of the app's files, signed in as ME. The whole file
// goes in with only its imports cut off, so every helper it calls is the real
// one; what it imported is handed in by name.
function load<T>(file: string, name: string, imported: Record<string, unknown> = {}) {
  const source = read(file)
    .replace(/^(?:import\b|export (?:type )?\{)[\s\S]*?;$/gm, "")
    .replace(/^export /gm, "");
  const given = { getCurrentUserId: async () => ME, fetchAllRows, ...imported };
  const make = lift<T>(`${source}\nreturn ${name};`, ["createServerSupabaseClient", ...Object.keys(given)]);
  return (db: Database): T => make(() => db, ...Object.values(given));
}

const listPastPaperSections = load<() => Promise<PastPaperListRow[]>>(
  "src/lib/past-papers.ts",
  "listPastPaperSections"
);
const listMocks = load<() => Promise<MockListItem[]>>("src/lib/mock-session.ts", "listMocks", {
  pickLastFinished,
  parseStoredEstimate,
});
const listWords = load<(search?: string, difficulty?: DifficultyFilter[]) => Promise<WordWithRating[]>>(
  "src/lib/vocabulary.ts",
  "listWords"
);
const getPracticeQueue = load<() => Promise<PracticeCard[]>>("src/lib/vocabulary.ts", "getPracticeQueue", {
  ACTIVATE_ROUND_WORDS,
});
const hydrateMessages = load<(db: Database, rows: Row[], userId: string) => Promise<CommunityMessage[]>>(
  "src/lib/community.ts",
  "hydrateMessages",
  { ROLE_LABELS }
);

function waitedOnce(db: Database) {
  const story = db.trips.map((reads) => reads.join(" + ")).join(", and only then ");
  assert.equal(db.trips.length, 1, `it waited ${db.trips.length} times: ${story}`);
}

function nothingOfTheirsLeft(db: Database) {
  const leaked = db.handedOver.filter((row) => JSON.stringify(row).includes(THEM));
  assert.deepEqual(leaked, [], "another student's rows were read out of the database");
}

const numbered = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i));

describe("Past Papers", () => {
  const section = (id: string, past_paper_id: string, subject: string, source_page_start: number) => ({
    id,
    past_paper_id,
    section: subject === "math" ? "math" : "rw",
    subject,
    source_page_start,
    source_page_end: source_page_start + 5,
    reading_passage_types: subject === "reading" ? ["history"] : null,
  });
  const questions = (section_id: string, count: number) =>
    numbered(count, (i) => ({ id: `${section_id}-${i}`, section_id }));

  const tables = {
    past_papers: [
      { id: "jan", year: 2017, month: 1, region: "USA", title: "January 2017 USA" },
      { id: "oct", year: 2018, month: 10, region: "USA", title: "October 2018 USA" },
      // Read now, and never drawn: a paper with no sections.
      { id: "may", year: 2019, month: 5, region: "INT", title: "May 2019 International" },
    ],
    past_paper_sections: [
      section("jan-math", "jan", "math", 20),
      section("oct-math", "oct", "math", 30),
      section("oct-reading-2", "oct", "reading", 8),
      section("oct-reading-1", "oct", "reading", 2),
    ],
    past_paper_questions: [
      ...questions("oct-math", 58),
      ...questions("oct-reading-1", 10),
      ...questions("oct-reading-2", 11),
      ...questions("no-such-section", 3),
    ],
  };
  // Counted in SQL, one student at a time. A bigint arrives as a string.
  const marks: Record<string, Row[]> = {
    [ME]: [{ section_id: "oct-reading-1", answered: "3", correct: "2" }],
    [THEM]: [
      { section_id: "oct-reading-1", answered: "10", correct: "10" },
      { section_id: "oct-math", answered: "5", correct: "0" },
    ],
  };
  const functions = {
    past_paper_section_results: ({ p_user_id }: Row) => marks[String(p_user_id)] ?? [],
    past_paper_section_takers: () => [
      { section_id: "oct-reading-1", takers: "2" },
      { section_id: "oct-math", takers: "1" },
    ],
  };

  test("it waits for the database once, not twice", async () => {
    const db = database(tables, functions);
    await listPastPaperSections(db)();
    waitedOnce(db);
  });

  test("the cards come out in printed order, with this student's marks and nobody else's", async () => {
    const cards = await listPastPaperSections(database(tables, functions))();
    assert.deepEqual(
      cards.map((c) => [
        c.id,
        c.paper.title,
        `${c.unitIndex} of ${c.unitCount}`,
        `${c.questionCount} questions, ${c.durationMinutes} min`,
        `${c.myCorrect} right of ${c.myAnswered}`,
        c.takerCount,
      ]),
      [
        ["oct-reading-1", "October 2018 USA", "1 of 2", "10 questions, 13 min", "2 right of 3", 2],
        ["oct-reading-2", "October 2018 USA", "2 of 2", "11 questions, 14 min", "0 right of 0", 0],
        ["oct-math", "October 2018 USA", "1 of 1", "58 questions, 80 min", "0 right of 0", 1],
        ["jan-math", "January 2017 USA", "1 of 1", "0 questions, 0 min", "0 right of 0", 0],
      ]
    );
  });

  test("an empty catalogue is an empty list", async () => {
    assert.deepEqual(await listPastPaperSections(database({}))(), []);
  });

  test("a failed papers read is still an error, not a catalogue with no cards", async () => {
    await assert.rejects(listPastPaperSections(database(tables, functions, "past_papers"))(), TIMED_OUT);
  });

  test("a bank past 1,000 questions is still counted in full", async () => {
    const ids = numbered(24, (i) => `section-${String(i).padStart(2, "0")}`);
    const cards = await listPastPaperSections(
      database({
        past_papers: tables.past_papers,
        past_paper_sections: ids.map((id, i) => section(id, "oct", "reading", i)),
        past_paper_questions: ids.flatMap((id) => questions(id, 50)),
      })
    )();
    assert.deepEqual(cards.map((c) => c.questionCount), ids.map(() => 50));
  });
});

describe("Mock exams", () => {
  const mocks = ["A", "B", "C"].map((id, i) => ({
    id,
    title: `Mock ${id}`,
    status: "published",
    created_at: `2026-11-0${i + 1}`,
  }));
  // The estimate an attempt was given when its results were first opened.
  const banked = (totalMid: number): ScoreEstimate => ({
    rw: { section: "rw", raw: 27, rawMax: 54, low: 480, high: 560, mid: totalMid - 600, ability: 0 },
    math: { section: "math", raw: 22, rawMax: 44, low: 560, high: 640, mid: 600, ability: 0 },
    totalLow: totalMid - 80,
    totalHigh: totalMid + 80,
    totalMid,
    calibratedItems: 0,
    totalItems: 98,
  });
  const session = (id: string, user_id: string, mock_id: string, status: string, score?: number) => ({
    id,
    user_id,
    mock_id,
    status,
    score_estimate: score === undefined ? null : banked(score),
  });
  // Its modules, submitted one an hour on the same day of December.
  const modules = (session_id: string, day: number, count: number, lastEndedBy = "student") =>
    numbered(count, (i) => ({
      id: `${session_id}-${i + 1}`,
      session_id,
      submitted_at: `2026-12-0${day}T1${i}:00:00Z`,
      ended_by: i === count - 1 ? lastEndedBy : "student",
      raw_score: 12,
    }));

  const tables = {
    mocks: [...mocks, { id: "D", title: "Not published yet", status: "draft", created_at: "2026-11-09" }],
    mock_sessions: [
      // The older of the two has the LARGER id: with the finish times lost, the
      // tie-break would put the wrong exam behind "View last result".
      session("mine-z-older", ME, "A", "submitted", 1190),
      session("mine-a-newer", ME, "A", "expired", 1310),
      session("mine-now", ME, "A", "in_progress"),
      // Two modules, and a number all the same: it is not an exam's.
      session("mine-ejected", ME, "B", "submitted", 700),
      session("theirs-latest", THEM, "A", "submitted", 1600),
      session("theirs-now", THEM, "C", "in_progress"),
    ],
    mock_session_modules: [
      ...modules("mine-z-older", 2, 4),
      ...modules("mine-a-newer", 5, 4, "timeout"),
      ...modules("mine-now", 7, 1),
      { id: "mine-now-2", session_id: "mine-now", submitted_at: null, ended_by: null },
      ...modules("mine-ejected", 3, 2, "violation"),
      ...modules("theirs-latest", 9, 4),
      ...modules("theirs-now", 9, 1),
    ],
  };

  test("it waits for the database once, not twice", async () => {
    const db = database(tables);
    await listMocks(db)();
    waitedOnce(db);
  });

  test("the unfinished attempt has the card, and the last FINISHED one the results link", async () => {
    assert.deepEqual(await listMocks(database(tables))(), [
      {
        id: "A",
        title: "Mock A",
        sessionId: "mine-now",
        sessionStatus: "in_progress",
        endedEarlyByFocus: false,
        lastResultSessionId: "mine-a-newer",
        // The number and the day of THAT attempt, beside the way to it, and the
        // module that waits in the open one.
        lastScore: 1310,
        lastFinishedAt: "2026-12-05T13:00:00Z",
        currentModule: 2,
      },
      {
        id: "B",
        title: "Mock B",
        sessionId: "mine-ejected",
        sessionStatus: "submitted",
        endedEarlyByFocus: true,
        lastResultSessionId: "mine-ejected",
        lastScore: null,
        lastFinishedAt: "2026-12-03T11:00:00Z",
        currentModule: null,
      },
      {
        id: "C",
        title: "Mock C",
        sessionId: null,
        sessionStatus: null,
        endedEarlyByFocus: false,
        lastResultSessionId: null,
        lastScore: null,
        lastFinishedAt: null,
        currentModule: null,
      },
    ]);
  });

  test("an exam left empty shows no last score, zeros that focus mode gave do", async () => {
    // Everything wrong is 400 points, and "Your last score: 400" is what a
    // student read who had opened a mock to look at it.
    const zeros = (session_id: string, day: number, lastEndedBy?: string) =>
      modules(session_id, day, 4, lastEndedBy).map((row) => ({ ...row, raw_score: 0 }));
    const cards = await listMocks(
      database({
        mocks,
        mock_sessions: [session("empty", ME, "A", "submitted", 400), session("voided", ME, "B", "submitted", 400)],
        mock_session_modules: [...zeros("empty", 2), ...zeros("voided", 3, "violation")],
      })
    )();
    assert.deepEqual(cards.map((c) => [c.lastResultSessionId, c.lastScore]), [
      // Its results can still be opened: the questions are worth reading.
      ["empty", null],
      ["voided", 400],
      [null, null],
    ]);
  });

  test("another student's exams never leave the database", async () => {
    // Not visible on the cards: a stray module row belongs to no attempt of
    // mine and is ignored. So this looks at what was read, not at what is drawn.
    const db = database(tables);
    await listMocks(db)();
    assert.ok(db.handedOver.some((row) => row.session_id === "mine-now"), "my own modules were not read");
    nothingOfTheirsLeft(db);
  });

  test("a student who has sat nothing sees every published mock, unstarted", async () => {
    const cards = await listMocks(database({ mocks: tables.mocks }))();
    assert.deepEqual(cards.map((c) => [c.id, c.sessionId, c.lastResultSessionId]), [
      ["A", null, null],
      ["B", null, null],
      ["C", null, null],
    ]);
    assert.deepEqual(await listMocks(database({}))(), []);
  });

  test("a failed modules read is still an error, not a card with the wrong result", async () => {
    await assert.rejects(listMocks(database(tables, {}, "mock_session_modules"))(), { message: TIMED_OUT.message });
  });

  test("past 1,000 module rows the last finished attempt is still the last", async () => {
    // The one answer that changed. The old read was paged with no order, so its
    // second page could miss the newest exam and the card showed an older one.
    // Ids count DOWN, so the id tie-break cannot be right here by luck.
    const ids = numbered(300, (i) => `mine-${999 - i}`);
    const [card] = await listMocks(
      database({
        mocks: mocks.slice(0, 1),
        mock_sessions: ids.map((id) => session(id, ME, "A", "submitted")),
        mock_session_modules: ids.flatMap((session_id, n) =>
          numbered(4, (i) => ({
            id: `${String(n).padStart(3, "0")}-${i}`,
            session_id,
            submitted_at: new Date(Date.UTC(2026, 0, 1 + n, i)).toISOString(),
            ended_by: "student",
          }))
        ),
      })
    )();
    assert.equal(card.lastResultSessionId, ids[299]);
  });
});

describe("Vocabulary", () => {
  const word = (id: string, user_id: string, text: string, definition: string, day: number, status = "active") => ({
    id,
    user_id,
    word: text,
    definition,
    example: null,
    image_url: null,
    status,
    created_at: `2026-12-0${day}`,
  });
  const tables = {
    vocabulary_words: [
      word("mine-1", ME, "lucid", "clear", 1),
      word("mine-2", ME, "terse", "using few words", 2),
      word("mine-3", ME, "arid", "very dry", 3),
      word("mine-4", ME, "wan", "pale", 4, "archived"),
      word("theirs-1", THEM, "secret", "not mine to see", 5),
    ],
    vocabulary_progress: [
      { word_id: "mine-1", user_id: ME, rating: "hard" },
      // "terse" has no row here at all, and "arid" has one nobody has rated.
      { word_id: "mine-3", user_id: ME, rating: null },
      { word_id: "mine-4", user_id: ME, rating: "easy" },
      { word_id: "theirs-1", user_id: THEM, rating: "medium" },
    ],
  };
  const drawn = (words: WordWithRating[]) => words.map((w) => [w.word, w.rating]);

  test("it waits for the database once, not twice", async () => {
    const db = database(tables);
    await listWords(db)();
    waitedOnce(db);
  });

  test("newest first, each with this student's own rating, and none for a word never rated", async () => {
    const db = database(tables);
    assert.deepEqual(drawn(await listWords(db)()), [
      ["arid", null],
      ["terse", null],
      ["lucid", "hard"],
    ]);
    nothingOfTheirsLeft(db);
  });

  test("the search box and the difficulty chips still narrow the same list", async () => {
    const list = listWords(database(tables));
    assert.deepEqual(drawn(await list("DRY")), [["arid", null]]);
    assert.deepEqual(drawn(await list(undefined, ["hard"])), [["lucid", "hard"]]);
    assert.deepEqual(drawn(await list(undefined, ["unrated"])), [
      ["arid", null],
      ["terse", null],
    ]);
  });

  test("a student with no words gets an empty list", async () => {
    assert.deepEqual(await listWords(database({}))(), []);
  });

  test("a failed read is still an error, not a library of unrated words", async () => {
    for (const table of ["vocabulary_words", "vocabulary_progress"]) {
      await assert.rejects(listWords(database(tables, {}, table))(), { message: TIMED_OUT.message }, table);
    }
  });

  test("past 1,000 ratings none is lost between two pages", async () => {
    // The first 500 words are archived. Their ratings are read now as well,
    // which is what pushes this student past one page.
    const ids = numbered(1500, (i) => `mine-${String(i).padStart(4, "0")}`);
    const words = await listWords(
      database({
        vocabulary_words: ids.map((id, i) => word(id, ME, id, "", 1, i < 500 ? "archived" : "active")),
        vocabulary_progress: ids.map((word_id) => ({ word_id, user_id: ME, rating: "easy" })),
      })
    )();
    assert.equal(words.length, 1000);
    assert.equal(words.filter((w) => w.rating !== "easy").length, 0, "a rated word came back unrated");
  });

  test("past 1,000 words none is missing and none comes twice", async () => {
    // My library and the flashcards ended at the 1,000th word, under a heading
    // that counts them all. Saved on one day, so the tie-break is needed too.
    const ids = numbered(2000, (i) => `mine-${String(i).padStart(4, "0")}`);
    const words = await listWords(database({ vocabulary_words: ids.map((id) => word(id, ME, id, "a meaning", 1)) }))();
    assert.equal(words.length, 2000);
    assert.equal(new Set(words.map((w) => w.id)).size, 2000);
  });
});

describe("Activate", () => {
  // Its cards came from two reads, one after the other, and the second carried
  // the id of every saved word in its address. From about 400 words the page
  // did not open any more, and no "Try again" could change that.
  const LONG_AGO = "2026-01-";
  const day = (i: number) => String(i).padStart(2, "0");
  const word = (id: string, user_id: string, definition: string, status = "active") => ({
    id,
    user_id,
    word: `the word ${id}`,
    definition,
    example: null,
    image_url: null,
    status,
  });
  const due = (word_id: string, user_id: string, next_review_at: string, rating: string | null = null) => ({
    word_id,
    user_id,
    next_review_at,
    rating,
  });

  test("it opens with 2,000 saved words, after one trip to the database", async () => {
    // The newest id has waited longest, so the order cannot be right by luck.
    const ids = numbered(2000, (i) => `mine-${String(i).padStart(4, "0")}`);
    const db = database({
      vocabulary_words: ids.map((id) => word(id, ME, "a meaning")),
      vocabulary_progress: ids.map((id, i) =>
        due(id, ME, new Date(Date.UTC(2026, 0, 1) + (2000 - i) * 60_000).toISOString())
      ),
    });
    const cards = await getPracticeQueue(db)();
    assert.deepEqual(cards.map((c) => c.id), ids.slice(-20).reverse());
    waitedOnce(db);
  });

  test("a card is the word, its meaning, its rating and the time it came due", async () => {
    const db = database({
      vocabulary_words: [{ ...word("mine", ME, "clear"), example: "A lucid talk." }],
      vocabulary_progress: [due("mine", ME, `${LONG_AGO}02T00:00:00Z`, "hard")],
    });
    assert.deepEqual(await getPracticeQueue(db)(), [
      {
        id: "mine",
        word: "the word mine",
        definition: "clear",
        example: "A lucid talk.",
        imageUrl: null,
        rating: "hard",
        nextReviewAt: `${LONG_AGO}02T00:00:00Z`,
      },
    ]);
  });

  test("words that cannot be a card take no place among the twenty", async () => {
    // Twenty of each, all of them waiting longer than the three real cards. A
    // word with no meaning is never rated, so it would stand there for good.
    const crowd = (kind: string, user_id: string, definition: string, status?: string) =>
      numbered(20, (i) => word(`${user_id}-${kind}-${i}`, user_id, definition, status));
    const waiting = [
      ...crowd("no-meaning", ME, ""),
      ...crowd("archived", ME, "a meaning", "archived"),
      ...crowd("word", THEM, "a meaning"),
    ];
    const real = ["mine-1", "mine-2", "mine-3"];
    const db = database({
      vocabulary_words: [...waiting, ...[...real, "mine-later"].map((id) => word(id, ME, "a meaning"))],
      vocabulary_progress: [
        ...waiting.map((w) => due(w.id, w.user_id, `${LONG_AGO}01T00:00:00Z`)),
        ...real.map((id, i) => due(id, ME, `${LONG_AGO}${day(10 + i)}T00:00:00Z`, "easy")),
        due("mine-later", ME, new Date(Date.now() + 60_000).toISOString(), "hard"),
      ],
    });
    assert.deepEqual((await getPracticeQueue(db)()).map((c) => c.id), real);
    nothingOfTheirsLeft(db);
  });

  test("with nothing saved there is nothing to practice", async () => {
    assert.deepEqual(await getPracticeQueue(database({}))(), []);
  });

  test("a failed read is still an error, not 'Nothing due right now'", async () => {
    const tables = {
      vocabulary_words: [word("mine", ME, "clear")],
      vocabulary_progress: [due("mine", ME, `${LONG_AGO}02T00:00:00Z`)],
    };
    await assert.rejects(getPracticeQueue(database(tables, {}, "vocabulary_progress"))(), {
      message: TIMED_OUT.message,
    });
  });
});

describe("the Community room", () => {
  const message = (id: string, author_id: string, body: string | null, deleted_at: string | null = null) => ({
    id,
    author_id,
    body,
    created_at: "2026-12-22T09:00:00Z",
    deleted_at,
  });
  const room = [
    message("mine-1", ME, "Salom"),
    message("theirs-1", THEM, "Hi"),
    message("mentor-1", "mentor", null, "2026-12-22T09:05:00Z"),
    message("mine-2", ME, "Anyone here?"),
  ];
  const tables = {
    profiles: [
      { id: ME, name: "Aziza", role: "student" },
      { id: THEM, name: null, role: "student" },
      { id: "mentor", name: "Bek", role: "math_mentor" },
    ],
  };
  // Who has read what: three people read mine-1 and two read theirs-1.
  const reads: Record<string, string> = { "mine-1": "3", "theirs-1": "2" };
  const functions = {
    community_message_read_counts: ({ p_message_ids }: Row) =>
      (p_message_ids as string[]).flatMap((id) => (reads[id] ? [{ message_id: id, n: reads[id] }] : [])),
  };
  const drawn = (messages: CommunityMessage[]) =>
    messages.map((m) => [m.id, m.authorName, m.authorRoleLabel, m.body, m.readCount]);

  test("the names and the read counts are asked for together", async () => {
    const db = database(tables, functions);
    await hydrateMessages(db)(db, room, ME);
    waitedOnce(db);
  });

  test("names, staff labels and 'Read by', the last on this student's own messages only", async () => {
    const db = database(tables, functions);
    assert.deepEqual(drawn(await hydrateMessages(db)(db, room, ME)), [
      ["mine-1", "Aziza", null, "Salom", 3],
      ["theirs-1", "SAT TOP user", null, "Hi", 0],
      ["mentor-1", "Bek", "Math Mentor", null, 0],
      ["mine-2", "Aziza", null, "Anyone here?", 0],
    ]);
    const counted = db.handedOver.filter((row) => "message_id" in row).map((row) => row.message_id);
    assert.deepEqual(counted, ["mine-1"], "a count was asked for on somebody else's message");
  });

  test("a failed count costs the counts, not the room", async () => {
    const db = database(tables, functions, "community_message_read_counts");
    assert.deepEqual(drawn(await hydrateMessages(db)(db, room, ME)), [
      ["mine-1", "Aziza", null, "Salom", 0],
      ["theirs-1", "SAT TOP user", null, "Hi", 0],
      ["mentor-1", "Bek", "Math Mentor", null, 0],
      ["mine-2", "Aziza", null, "Anyone here?", 0],
    ]);
  });

  test("a failed names read costs the names, not the room or the counts", async () => {
    const db = database(tables, functions, "profiles");
    assert.deepEqual(drawn(await hydrateMessages(db)(db, room, ME)), [
      ["mine-1", "SAT TOP user", null, "Salom", 3],
      ["theirs-1", "SAT TOP user", null, "Hi", 0],
      ["mentor-1", "SAT TOP user", null, null, 0],
      ["mine-2", "SAT TOP user", null, "Anyone here?", 0],
    ]);
  });

  test("nothing is asked for that nobody needs", async () => {
    const empty = database(tables, functions);
    assert.deepEqual(await hydrateMessages(empty)(empty, [], ME), []);
    assert.deepEqual(empty.trips, [], "an empty room still asked the database something");

    const silent = database(tables, functions);
    await hydrateMessages(silent)(silent, [message("theirs-1", THEM, "Hi")], ME);
    assert.deepEqual(silent.trips, [["profiles"]], "a count was asked for with no message of mine to count");
  });
});

// P12 + D8: Mistakes and Saved left out every question past 1,000, because a
// database function's rows are capped at 1,000 without an error.
describe("the card read is asked in slices no answer can overflow", () => {
  test("ids are cut into slices of at most 1,000, nothing lost and nothing twice", () => {
    const ids = Array.from({ length: 2345 }, (_, i) => `q${i}`);
    const slices = idSlices(ids);
    assert.deepEqual(slices.map((s) => s.length), [1000, 1000, 345]);
    assert.deepEqual(slices.flat(), ids);
    assert.deepEqual(idSlices([]), []);
  });

  test("the Mistakes and Saved card read goes through it", () => {
    const src = readFileSync(path.join(__dirname, "..", "src/lib/practice-session.ts"), "utf8");
    assert.match(src, /idSlices\(ids\)\.map\(\(slice\) =>\s*supabase\.rpc\("attempt_question_cards"/);
  });
});
