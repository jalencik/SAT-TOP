import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import {
  assertNotInLiveExam,
  isLiveExamLock,
  liveExamQuestionIds,
  liveMockIds,
  questionsOnMocks,
} from "../src/lib/exam-containment";

// A STUDENT WHO IS SITTING A MOCK CAN STILL PRACTISE.
//
// Questions on a mock a student is sitting are held back in practice, because
// practice sends the answer with the question. That part was right. What the
// student saw was not: practice drew those questions into a set anyway, and
// opening one threw an error. Next hides a thrown message in production, so
// the screen said "This question did not load - usually the connection", the
// Errors page filled with "An error occurred in the Server Components render",
// and Try again failed the same way for up to 24 hours. 25 of the 44 errors
// open on 2026-12-22 were this one.
//
// So now: a set is drawn without them, a question that is held back says so in
// plain words, and only a real failure is an error.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const practice = stripComments(read("src/lib/practice-session.ts"));
const screen = stripComments(read("src/components/practice/QuestionScreen.tsx"));
const pages = {
  // One helper for every practice page. "export" comes off so it can be run here.
  "shared helper": stripComments(read("src/lib/opening-question.ts")).replace("export async", "async"),
};

// The index just past the bracket that closes the one opened at `open`.
function closeOf(src: string, open: number): number {
  const pairs: Record<string, string> = { "{": "}", "(": ")", "[": "]" };
  const stack: string[] = [];
  for (let i = open; i < src.length; i += 1) {
    if (src[i] in pairs) stack.push(pairs[src[i]]);
    else if ("})]".includes(src[i])) {
      assert.equal(stack.pop(), src[i], `unbalanced ${src[i]} at ${i}`);
      if (stack.length === 0) return i + 1;
    }
  }
  throw new Error("no closing bracket");
}

// One function, cut at its matching closing brace. The body's own brace ends
// its line, so one inside a parameter or a return type is not mistaken for it.
function fn(src: string, name: string): string {
  const at = src.search(new RegExp(`(async )?function ${name}\\(`));
  assert.notEqual(at, -1, `${name} is not in the file any more`);
  return src.slice(at, closeOf(src, src.indexOf("{\n", at)));
}

// Runs a piece of the app's TypeScript as the body of make(...params). `cjs`,
// not the CommonJS name, which the linter refuses even in a test.
function lift<T>(body: string, params: string[]): (...args: unknown[]) => T {
  const js = ts.transpileModule(`cjs.exports = function make(${params.join(", ")}) {\n${body}\n};`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: "lifted.ts",
  }).outputText;
  const cjs = { exports: undefined as unknown };
  (vm.runInThisContext(`(function (cjs) {\n${js}\n})`) as (c: typeof cjs) => void)(cjs);
  return cjs.exports as (...args: unknown[]) => T;
}

// ---------------------------------------------------------------------------
// A small stand-in for the database, holding the rules that matter here. A
// filter on an embedded table drops the parent row only when the embed is
// !inner; without that word the real thing hands back every row there is.
type Row = Record<string, unknown>;
type Failure = { code?: string; message: string };
const PARENTS: Record<string, { embed: string; by: string }> = {
  mock_session_modules: { embed: "mock_sessions", by: "session_id" },
  mock_questions: { embed: "mock_modules", by: "mock_module_id" },
};

function database(tables: Record<string, Row[]>, failing: Record<string, Failure> = {}) {
  const trips: string[] = [];
  const valueAt = (row: Row, column: string): unknown =>
    column.split(".").reduce<unknown>((value, key) => (value as Row | null | undefined)?.[key], row);
  const client = {
    from(table: string) {
      let columns = "";
      const keep: Array<(row: Row) => boolean> = [];
      const where = (column: string, matches: (value: unknown) => boolean) => {
        const embed = column.includes(".") ? column.split(".")[0] : null;
        if (embed && !columns.includes(embed)) throw new Error(`${table}: filtered on ${embed}, which is not selected`);
        if (!embed || columns.includes(`${embed}!inner(`)) keep.push((row) => matches(valueAt(row, column)));
        return query;
      };
      const query = {
        select(list: string) {
          columns = list;
          return query;
        },
        eq: (column: string, value: unknown) => where(column, (v) => v === value),
        in: (column: string, values: unknown[]) => where(column, (v) => values.includes(v)),
        then(done: (reply: { data: Row[] | null; error: Failure | null }) => unknown, failed?: (e: unknown) => unknown) {
          trips.push(table);
          const parent = PARENTS[table];
          const rows = (tables[table] ?? []).map((row) =>
            parent
              ? { ...row, [parent.embed]: (tables[parent.embed] ?? []).find((p) => p.id === row[parent.by]) ?? null }
              : row
          );
          const reply = failing[table]
            ? { data: null, error: failing[table] }
            : { data: rows.filter((row) => keep.every((k) => k(row))), error: null };
          return Promise.resolve(reply).then(done, failed);
        },
      };
      return query;
    },
  };
  return { client: client as unknown as Parameters<typeof liveExamQuestionIds>[0], trips };
}

const HOUR = 60 * 60 * 1000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

// me is sitting mock-1 (its first module's clock is running). other is sitting
// mock-2. Each mock has two modules of three questions.
function sitting(change: { status?: string; started?: string | null; submitted?: string | null; expires?: string | null } = {}) {
  const { status = "in_progress", started = ago(10 * 60_000), submitted = null, expires = ago(-20 * 60_000) } = change;
  return {
    mock_sessions: [
      { id: "s-me", user_id: "me", mock_id: "mock-1", status },
      { id: "s-other", user_id: "other", mock_id: "mock-2", status: "in_progress" },
    ],
    mock_session_modules: [
      { session_id: "s-me", started_at: started, submitted_at: submitted, expires_at: expires },
      { session_id: "s-me", started_at: null, submitted_at: null, expires_at: null },
      { session_id: "s-other", started_at: ago(60_000), submitted_at: null, expires_at: ago(-HOUR) },
    ],
    mock_modules: [
      { id: "m-1a", mock_id: "mock-1" },
      { id: "m-1b", mock_id: "mock-1" },
      { id: "m-2a", mock_id: "mock-2" },
    ],
    mock_questions: ["m-1a", "m-1b", "m-2a"].flatMap((id) =>
      [1, 2, 3].map((n) => ({ question_id: `${id}-q${n}`, mock_module_id: id }))
    ),
  };
}

describe("which questions a mock holds back", () => {
  test("every module of the mock being sat, and nothing else", async () => {
    const { client } = database(sitting());
    const held = await liveExamQuestionIds(client, "me", ["m-1a-q1", "m-1b-q3", "m-2a-q1", "bank-only"]);
    assert.deepEqual([...held].sort(), ["m-1a-q1", "m-1b-q3"]);
  });

  test("another student's mock holds nothing back from me", async () => {
    const { client } = database(sitting({ status: "completed" }));
    assert.deepEqual(await liveMockIds(client, "me"), []);
    assert.deepEqual(await liveMockIds(client, "other"), ["mock-2"]);
    assert.equal((await liveExamQuestionIds(client, "me", ["m-1a-q1", "m-2a-q1"])).size, 0);
  });

  test("a mock opened but never started, or left a day ago, holds nothing back", async () => {
    const cases = {
      "never started": { started: null, expires: null },
      "left two days ago": { started: ago(48 * HOUR), expires: ago(47 * HOUR) },
      "finished a module two days ago": { started: ago(48 * HOUR), submitted: ago(47 * HOUR), expires: ago(47 * HOUR) },
    };
    for (const [name, change] of Object.entries(cases)) {
      const { client } = database(sitting(change));
      assert.equal((await liveExamQuestionIds(client, "me", ["m-1a-q1"])).size, 0, name);
    }
    // Between two modules, the same evening: still sitting it.
    const between = database(sitting({ started: ago(3 * HOUR), submitted: ago(2 * HOUR), expires: ago(2 * HOUR) }));
    assert.equal((await liveExamQuestionIds(between.client, "me", ["m-1a-q1"])).size, 1);
  });

  test("the check costs one trip, and a second only when a mock is really on", async () => {
    // It runs every time a question opens and every time one is answered.
    const idle = database(sitting({ status: "completed" }));
    await liveExamQuestionIds(idle.client, "me", ["m-1a-q1"]);
    assert.equal(idle.trips.length, 1, `nothing is live, and it still went ${idle.trips.join(", ")}`);
    const live = database(sitting());
    await liveExamQuestionIds(live.client, "me", ["m-1a-q1"]);
    assert.equal(live.trips.length, 2, live.trips.join(", "));
    const none = database(sitting());
    assert.equal((await questionsOnMocks(none.client, [], ["m-1a-q1"])).size, 0);
    assert.equal(none.trips.length, 0, "no mock is live, so there is nothing to ask");
  });

  test("a check that fails refuses. It never lets the question through", async () => {
    for (const table of ["mock_session_modules", "mock_questions"]) {
      const { client } = database(sitting(), { [table]: { message: "canceling statement due to statement timeout" } });
      await assert.rejects(
        async () => assertNotInLiveExam(client, "me", "bank-only"),
        (error: Failure) => /statement timeout/.test(error.message) && !isLiveExamLock(error),
        table
      );
    }
  });

  test("the refusal can be told from every other error", async () => {
    const { client } = database(sitting());
    const refusal = await assertNotInLiveExam(client, "me", "m-1b-q2").then(() => null, (error: unknown) => error);
    assert.ok(refusal instanceof Error, "a question on the mock being sat was handed over");
    assert.equal(isLiveExamLock(refusal), true);
    await assertNotInLiveExam(client, "me", "bank-only");
    for (const other of [new Error("fetch failed"), new Error(`${refusal.message} (and more)`), refusal.message, { message: refusal.message }, null, undefined])
      assert.equal(isLiveExamLock(other), false);
  });
});

// ---------------------------------------------------------------------------

type Pool = { ids: string[]; poolSize: number; reusingAnswered: boolean };
type Draw = { p_size: number; p_exclude_answered: boolean };

// The two real functions behind Start, with the database's own draw replaced
// by one that hands back the first p_size of a fixed order.
function drawing(pools: { unseen: string[]; all: string[] }, held: string[], opts: { live?: string[] } = {}) {
  const log: string[] = [];
  const live = opts.live ?? (held.length > 0 ? ["mock-1"] : []);
  const rpc = async (_name: string, args: Draw) => {
    log.push("draw sent");
    await Promise.resolve();
    const pool = args.p_exclude_answered ? pools.unseen : pools.all;
    return { data: pool.slice(0, args.p_size).map((id) => ({ question_id: id, pool_size: pool.length })), error: null };
  };
  const make = lift<(section: string, filters: object, size: number) => Promise<Pool>>(
    `${practice.match(/const MOCK_SPARES = [^;]+;/)?.[0] ?? ""}\n${fn(practice, "drawPool")}\n${fn(practice, "resolveFilteredPool")}\nreturn resolveFilteredPool;`,
    ["createServerSupabaseClient", "getCurrentUserId", "liveMockIds", "questionsOnMocks"]
  );
  const resolve = make(
    () => ({ rpc }),
    async () => "me",
    async () => {
      log.push("lock asked");
      return live;
    },
    async (_client: unknown, mocks: string[], ids: string[]) => {
      // The real one asks the database nothing when no mock is live (above).
      if (mocks.length > 0) log.push("held asked");
      return new Set(ids.filter((id) => held.includes(id)));
    }
  );
  return { resolve, log };
}

const range = (n: number, prefix = "q") => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

describe("a practice set is drawn without the questions a mock holds back", () => {
  test("they are left out, and the set is still the length the student chose", async () => {
    const all = range(200);
    const held = ["q1", "q4", "q9", "q25", "q26"];
    for (const size of [10, 25, 50]) {
      const { resolve } = drawing({ unseen: all, all }, held);
      const pool = await resolve("math", {}, size);
      assert.equal(pool.ids.length, size, `a set of ${size} came out as ${pool.ids.length}`);
      assert.deepEqual(pool.ids.filter((id) => held.includes(id)), []);
      assert.equal(pool.poolSize, 200, "the number of matching questions changed");
      assert.equal(pool.reusingAnswered, false);
    }
  });

  test("with no mock on, the draw is what it always was", async () => {
    const all = range(200);
    const { resolve, log } = drawing({ unseen: all, all }, []);
    assert.deepEqual(await resolve("rw", {}, 25), { ids: range(25), poolSize: 200, reusingAnswered: false });
    // Together, so asking about the mock adds no waiting to Start.
    assert.deepEqual([...log].sort(), ["draw sent", "lock asked"], "Start waits for more than one round of the database");
  });

  test("a topic with fewer questions than the set gives the ones that are left", async () => {
    const few = range(8);
    const { resolve } = drawing({ unseen: few, all: few }, ["q2", "q3"]);
    assert.deepEqual((await resolve("math", { skills: ["Circles"] }, 25)).ids, ["q1", "q4", "q5", "q6", "q7", "q8"]);
  });

  test("when a mock holds back everything unseen, the set goes over answered questions, never the held ones", async () => {
    const { resolve } = drawing({ unseen: ["q1", "q2"], all: range(12) }, ["q1", "q2"]);
    const pool = await resolve("math", {}, 10);
    assert.equal(pool.reusingAnswered, true);
    assert.deepEqual(pool.ids, range(12).slice(2));
  });

  test("when a mock holds back everything there is, nothing matches, rather than an empty set", async () => {
    const { resolve } = drawing({ unseen: ["q1"], all: ["q1", "q2"] }, ["q1", "q2"]);
    assert.deepEqual(await resolve("math", {}, 10), { ids: [], poolSize: 0, reusingAnswered: false });
    const chosen = drawing({ unseen: ["q1"], all: ["q1"] }, ["q1"]);
    assert.equal((await chosen.resolve("math", { status: ["marked"] }, 10)).poolSize, 0);
  });
});

// ---------------------------------------------------------------------------

describe("opening a question that is held back", () => {
  const LOCK = new Error("held back");
  type Bundle = (id: string) => Promise<unknown>;
  const bundle = (core: () => Promise<unknown>, notes: () => Promise<unknown>) =>
    lift<Bundle>(`${fn(practice, "getQuestionBundle")}\nreturn getQuestionBundle;`, [
      "getQuestionWithAttempt",
      "getAnnotations",
      "isLiveExamLock",
      "isBookOwnId",
    ])(core, notes, (error: unknown) => error === LOCK, (id: string) => id.startsWith("book:"));

  test("the student is told it is locked, and is sent nothing about it", async () => {
    const open = bundle(() => Promise.reject(LOCK), async () => [{ id: "note" }]);
    assert.deepEqual(await open("q"), { locked: true });
  });

  test("any other failure is still a failure, as it was thrown", async () => {
    const broken = { code: "57014", message: "canceling statement due to statement timeout" };
    const open = bundle(() => Promise.reject(broken), async () => []);
    await assert.rejects(open("q"), (error: unknown) => error === broken);
  });

  test("a question that is not held back arrives whole, even when its notes do not", async () => {
    const core = { question: { id: "q" }, attempt: { selectedChoice: null } };
    assert.deepEqual(await bundle(async () => core, async () => ["n"])("q"), { ...core, annotations: ["n"] });
    assert.deepEqual(await bundle(async () => core, () => Promise.reject(new Error("no")))("q"), { ...core, annotations: [] });
  });

  test("a book's own question has no notes, so none are asked for", async () => {
    const core = { question: { id: "book:hardbook:1:1" }, attempt: { selectedChoice: null } };
    const open = bundle(async () => core, () => Promise.reject(new Error("asked for notes")));
    assert.deepEqual(await open("book:hardbook:1:1"), { ...core, annotations: [] });
  });

  for (const [name, page] of Object.entries(pages)) {
    test(`${name}: the page leaves it to the screen, and logs no error`, async () => {
      const logged: unknown[] = [];
      const log = (...args: unknown[]) => logged.push(args);
      const from = page.indexOf("const OPENING_QUESTION_WAIT_MS");
      const at = page.indexOf("async function readOpeningQuestion(");
      const helper = page.slice(from, closeOf(page, page.indexOf("{\n", at)));
      const open = lift<Bundle>(`${helper}\nreturn readOpeningQuestion;`, ["getQuestionBundle", "console"])(
        async () => ({ locked: true }),
        { error: log, warn: log, info: log, log, debug: log }
      );
      assert.equal(await open("q"), null, "a locked reply was handed to the screen as if it were a question");
      assert.deepEqual(logged, []);
    });
  }
});

describe("reopening a set", () => {
  type Reply = { data: Row | null; error: Failure | null };
  type Reopen = (id: string, section: string) => Promise<{ id: string; currentIndex: number; poolSize: number | null } | null>;
  const row: Row = { id: "run", question_ids: ["a", "b"], current_index: 1, eliminated: {}, started_at: null, paused_ms: 0, filters: {}, session_length: "25" };

  function reopen(...replies: Reply[]) {
    const asked: string[] = [];
    const filters: string[] = [];
    const query = {
      select(columns: string) {
        asked.push(columns);
        return query;
      },
      eq(column: string, value: string) {
        filters.push(`${column}=${value}`);
        return query;
      },
      maybeSingle: async () => replies.shift() as Reply,
    };
    const run = lift<Reopen>(`${fn(practice, "getResumableSession")}\nreturn getResumableSession;`, [
      "getCurrentUserId", "createServerSupabaseClient", "elapsedSecondsSince", "isTimingMode", "DEFAULT_TIMING_MODE",
    ])(async () => "me", () => ({ from: () => query }), () => 0, () => false, "untimed");
    return { run, asked, filters };
  }

  test("a read that failed is a failure, not 'this set is finished'", async () => {
    // The page answers null by sending the student away with "you finished this
    // set" - which is what a database timeout used to tell them.
    for (const error of [{ code: "57014", message: "statement timeout" }, { message: "Gateway Timeout" }]) {
      await assert.rejects(reopen({ data: null, error }).run("run", "math"), (thrown: unknown) => thrown === error);
    }
  });

  test("an address that is not a set at all, or is not this student's, is still nothing to reopen", async () => {
    const malformed = reopen({ data: null, error: { code: "22P02", message: "invalid input syntax for type uuid" } });
    assert.equal(await malformed.run("not-an-id", "math"), null);
    const gone = reopen({ data: null, error: null });
    assert.equal(await gone.run("run", "math"), null);
    assert.ok(gone.filters.includes("user_id=me"), "the set is read without asking whose it is");
  });

  test("a database without the newer columns still reopens the set", async () => {
    const { run, asked } = reopen({ data: null, error: { code: "42703", message: "column does not exist" } }, { data: row, error: null });
    const resumed = await run("run", "math");
    assert.equal(resumed?.currentIndex, 1);
    assert.equal(resumed?.poolSize, null);
    assert.equal(asked.length, 2);
  });
});

// ---------------------------------------------------------------------------

describe("the screen says why, and never offers a button that cannot work", () => {
  const component = screen.slice(screen.indexOf("export function QuestionScreen"));

  test("run: a locked reply is refused by the loader, and is not kept", async () => {
    // Not kept: the lock ends when the mock does, and the next visit must ask.
    const lockClass = screen.match(/class (\w+) extends Error \{\}/);
    assert.ok(lockClass, "the screen has no name for a locked question");
    const cache = { current: new Map<string, unknown>() };
    const requests = { current: new Map<string, unknown>() };
    let asked = 0;
    const [load, Locked] = lift<[(id: string) => Promise<unknown>, new () => Error]>(
      `${lockClass[0]}\n${fn(component, "loadBundle")}\nreturn [loadBundle, ${lockClass[1]}];`,
      ["bundleCache", "bundleRequests", "getQuestionBundle"]
    )(cache, requests, async () => {
      asked += 1;
      return asked === 1 ? { locked: true } : { question: { id: "q" } };
    });
    await assert.rejects(load("q"), (error: unknown) => error instanceof Locked);
    assert.equal(cache.current.size, 0, "a locked reply was kept as if it were the question");
    await new Promise((done) => setTimeout(done, 0));
    assert.equal(requests.current.size, 0, "the refused request is still in the way of the next one");
    assert.deepEqual(await load("q"), { question: { id: "q" } });
  });

  // The two cards, from the lock test to the first one's end and on.
  const lockedAt = component.indexOf("{loadFailed && loadFailure.locked ? (");
  const failedAt = component.indexOf("This question did not load");
  const lockedCard = component.slice(lockedAt, component.indexOf(") : loadFailed ? (", lockedAt));

  test("a locked question has a card of its own, in front of the other one", () => {
    assert.ok(lockedAt !== -1 && failedAt > lockedAt, "a locked question shows the failed-to-load card");
    assert.match(lockedCard, /role="status"/);
    assert.match(lockedCard, /mock exam/);
    assert.match(lockedCard, /saved/, "a student who lands here worries about their answers first");
  });

  test("it offers the next question, and nothing that would only fail again", () => {
    assert.match(lockedCard, /index < questionIds\.length - 1 &&/);
    assert.match(lockedCard, /goTo\(index \+ 1\)/);
    assert.match(lockedCard, /min-h-11/, "the button is smaller than a thumb");
    assert.doesNotMatch(lockedCard, /retryLoad|Try again|location\.reload/);
  });

  test("the other card no longer guesses about a mock", () => {
    const general = component.slice(failedAt, component.indexOf("Loading question", failedAt));
    assert.doesNotMatch(general, /mock/i);
    assert.match(general, /Try again/);
    assert.match(general, /Skip to the next question/);
  });

  test("only the lock is shown as the lock", () => {
    const effect = component.slice(component.indexOf("if (!currentId) return;"), component.indexOf("}, [currentId, loadAttempt]);"));
    assert.match(effect, /\.catch\(\(error: unknown\) => \{/);
    assert.match(effect, /locked: error instanceof \w+/);
    // The timer knows only that no answer came.
    assert.match(effect.slice(effect.indexOf("setTimeout("), effect.indexOf("QUESTION_LOAD_TIMEOUT_MS")), /locked: false/);
  });
});
