import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as answerCheck from "../src/lib/answer-check";
import * as bookOwnId from "../src/lib/book-own-id";
import * as bookText from "../src/lib/book-text";
import * as practiceFilters from "../src/lib/practice-filters";
import * as cardText from "../src/lib/question-card-text";
import * as fetchAll from "../src/lib/supabase/fetch-all";

// THE QUESTIONS THAT ONLY A BOOK HAS, BEHIND THE SAME DOOR AS THE BOOK.
//
// practice-session.ts hands every "book:" id to src/lib/book-own-questions.ts,
// and practice-session.ts is made of server actions: anybody who is signed in
// can call them with any id. So a check on the book's page protects nothing
// here. The whole file is run below against a pretend database, with somebody
// who may open the books and somebody who may not.

const ROOT = path.resolve(__dirname, "..");
const source = readFileSync(path.join(ROOT, "src/lib/book-own-questions.ts"), "utf8");
const ID = "book:hardbook:1:2";

type Call = { table: string; steps: string[]; write?: unknown };
type Own = Record<string, unknown>;

const place = (own: Own = {}) => ({
  number: 2,
  steps: ["$x = 2$", "Javob: **B**"],
  own: {
    section: "math", domain: "Algebra", skill: "Linear functions", difficulty: "H", question_type: "mcq",
    question: "What is $x$?", picture: { url: "https://x/p.webp", width: 300, height: 200, alt: "A line." },
    choices: ["1", "2", "3", "4"].map((text, i) => ({ label: "ABCD"[i], text, picture: null })), answer: "B", ...own,
  },
  chapter: { title: "Practice 1", book: { title: "HardBook" } },
});

function world({ open = true, live = false, rows = {} }: { open?: boolean; live?: boolean; rows?: Record<string, unknown> } = {}) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const call: Call = { table, steps: [] };
    calls.push(call);
    const query: unknown = new Proxy({}, {
      get: (_, name) => {
        if (name === "then") {
          const reply = { data: rows[table] ?? null, error: null };
          return (done: (r: unknown) => unknown, failed?: (e: unknown) => unknown) => Promise.resolve(reply).then(done, failed);
        }
        return (...args: unknown[]) => {
          if (name === "upsert") call.write = args[0];
          call.steps.push(`${String(name)}(${args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(", ")})`);
          return query;
        };
      },
    });
    return query;
  };
  const rpc = async (table: string, write: unknown) => (calls.push({ table, steps: [], write }), { error: null });
  const imports: Record<string, unknown> = {
    "server-only": {},
    "@/lib/answer-check": answerCheck,
    "@/lib/book-text": bookText,
    "@/lib/book-own-id": bookOwnId,
    "@/lib/practice-filters": practiceFilters,
    "@/lib/question-card-text": cardText,
    "@/lib/supabase/fetch-all": fetchAll,
    "@/lib/supabase/server": { createServerSupabaseClient: () => ({ from, rpc }) },
    "@/lib/current-user": { getCurrentUserId: async () => "me" },
    "@/lib/exam-containment": {
      assertNotInLiveExam: async () => {
        if (live) throw new Error("on a mock in progress");
      },
    },
    "@/lib/profile": { syncCurrentProfile: async () => ({ email: "aziza@mail.ru", role: "student" }) },
    // A chapter of words brings its story; these questions have none.
    "@/lib/book-words": { storyOfOwnQuestion: async () => null },
    "@/lib/books": { canOpenBooks: async (email: string, role: string) => open && email === "aziza@mail.ru" && role === "student" },
  };
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const lib: Record<string, unknown> = {};
  (vm.runInThisContext(`(function (exports, require) {\n${js}\n})`) as (e: unknown, r: unknown) => void)(lib, (name: string) => {
    assert.ok(name in imports, `the file imports ${name}, which this test does not know`);
    return imports[name];
  });
  return { lib: lib as unknown as typeof import("../src/lib/book-own-questions"), calls };
}

describe("somebody who may not open the books", () => {
  const rows = { book_questions: place(), book_attempts: [{ question_id: ID, updated_at: "", wrong_count: 1, own: place().own }] };

  test("is given no question and no solution, whatever id they send", async () => {
    await assert.rejects(world({ open: false, rows }).lib.getOwnQuestion(ID), /not open for this account/);
  });

  test("cannot find out an answer by trying the letters one by one", async () => {
    const { lib, calls } = world({ open: false, rows });
    await assert.rejects(lib.answerOwnQuestion(ID, "B"), /not open for this account/);
    assert.deepEqual(calls.filter((c) => c.write), [], "an answer was written down for a closed book");
  });

  test("sees no cards from the books in Saved and Mistakes, even their own", async () => {
    for (const kind of ["saved", "mistakes"] as const) {
      assert.deepEqual(await world({ open: false, rows }).lib.getOwnAttempts(kind), []);
      assert.equal((await world({ rows }).lib.getOwnAttempts(kind)).length, 1);
    }
  });
});

describe("a question is read through its book", () => {
  test("a book that is still a draft, or a question that was taken out, is not there", async () => {
    await assert.rejects(world().lib.getOwnQuestion(ID), /not open for this account/);
    const { lib, calls } = world({ rows: { book_questions: place() } });
    await lib.getOwnQuestion(ID);
    const read = calls.find((c) => c.table === "book_questions");
    assert.ok(read?.steps.includes(`eq(own_id, ${ID})`));
    assert.ok(read?.steps.includes("eq(chapter.book.status, published)"), "a draft can be opened by its id");
  });

  test("the screen gets the question, where it stands, and the book's solution", async () => {
    const { question, attempt } = await world({ rows: { book_questions: place() } }).lib.getOwnQuestion(ID);
    assert.match(question.stemHtml, /^<p>What is <span class="math-line"><math><mi>x<\/mi><\/math>\?<\/span><\/p><p class="text-center"><img /);
    assert.deepEqual(question.choices?.map((c) => c.html), ["<p>1</p>", "<p>2</p>", "<p>3</p>", "<p>4</p>"]);
    assert.equal(question.own?.place, "HardBook, Practice 1, question 2");
    assert.equal(question.own?.solution.steps.length, 2);
    assert.equal(question.own?.hint, null);
    // Nobody official ever explained it, and the screen must not claim so.
    assert.equal(question.rationaleHtml, "");
    assert.deepEqual(attempt, { selectedChoice: null, isCorrect: null, markedForReview: false, saved: false });
  });

  test("a typed answer that is not a number says how to type it", async () => {
    const own = { question_type: "spr", choices: null, answer: "$114t + 20$" };
    const { question } = await world({ rows: { book_questions: place(own) } }).lib.getOwnQuestion(ID);
    assert.equal(question.choices, null);
    assert.match(question.own?.hint ?? "", /sqrt/);
  });
});

describe("an answer is marked here, and written down as this student's", () => {
  test("from the stored answer, never from anything the caller sent", async () => {
    for (const [choice, right] of [["B", true], ["C", false]] as const) {
      const { lib, calls } = world({ rows: { book_questions: place() } });
      assert.deepEqual(await lib.answerOwnQuestion(ID, choice), { isCorrect: right });
      // The verdict since 2026-12-23 (a tap before Check is only a pick).
      assert.deepEqual(calls.find((c) => c.table === "record_book_verdict")?.write, {
        p_user_id: "me", p_question_id: ID, p_choice: choice, p_is_correct: right, p_count: true,
      });
    }
  });

  test("every read and write of a student's rows carries the signed-in student's id", async () => {
    const { lib, calls } = world({ rows: { book_questions: place() } });
    await lib.getOwnQuestion(ID);
    await lib.getMarkedOwnIds([ID]);
    await lib.getOwnAttempts("saved");
    await lib.flagOwnQuestion(ID, { saved: true });
    await lib.flagOwnQuestion(ID, { marked_for_review: true });
    const mine = calls.filter((c) => c.table === "book_attempts");
    assert.equal(mine.length, 5);
    for (const call of mine) {
      const byFilter = call.steps.includes("eq(user_id, me)");
      const byRow = (call.write as { user_id?: string } | undefined)?.user_id === "me";
      assert.ok(byFilter || byRow, `${call.steps[0]} is not limited to this student`);
    }
    // Two marks on one row must not undo each other.
    assert.ok(!("marked_for_review" in (mine[3].write as object)) && !("saved" in (mine[4].write as object)));
  });

  test("asking about no questions asks nothing", async () => {
    const { lib, calls } = world();
    assert.deepEqual(await lib.getMarkedOwnIds([]), []);
    assert.equal(calls.length, 0);
  });
});

describe("while the student is sitting a mock with the question on it", () => {
  test("it is not shown, not marked and not written down", async () => {
    const { lib, calls } = world({ live: true, rows: { book_questions: place() } });
    await assert.rejects(lib.getOwnQuestion(ID), /on a mock in progress/);
    await assert.rejects(lib.answerOwnQuestion(ID, "B"), /on a mock in progress/);
    assert.ok(!calls.some((c) => c.table === "record_book_answer"));
  });
});

describe("the bank's code hands every such id over", () => {
  const session = readFileSync(path.join(ROOT, "src/lib/practice-session.ts"), "utf8").split("\r\n").join("\n");
  const body = (name: string) => {
    const from = session.indexOf(`export async function ${name}(`);
    assert.notEqual(from, -1, `${name} is not in practice-session.ts any more`);
    const next = session.indexOf("\nexport ", from + 1);
    return session.slice(from, next === -1 ? undefined : next);
  };

  test("before it reads or writes anything of its own", () => {
    for (const name of ["getQuestionWithAttempt", "submitAnswer", "setMarkedForReview", "setSaved", "getCommunityStats"]) {
      const text = body(name);
      const handed = text.indexOf("isBookOwnId(");
      const reads = text.indexOf("createServerSupabaseClient()");
      assert.ok(handed !== -1 && (reads === -1 || handed < reads), `${name} looks for a book's question in the bank`);
    }
  });
});
