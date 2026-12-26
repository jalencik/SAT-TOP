import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as adminResult from "@/lib/admin-result";
import type { AdminResult } from "@/lib/admin-result";
import * as answerCheck from "@/lib/answer-check";
import * as roles from "@/lib/roles";
import * as fetchAll from "@/lib/supabase/fetch-all";
import * as server from "@/lib/supabase/server";

// A PAST-PAPER ANSWER IS KEPT, NOT OVERWRITTEN.
//
// past_paper_attempts holds ONE row per (student, question) and the write path
// upserts it, so answering the same question again overwrote selected_choice,
// is_correct and answered_at. The history was destroyed as it was made: there
// was no way to compute first-attempt accuracy, and no way to show a student
// they are improving, because the only evidence of the earlier answer was the
// row the later one replaced.
//
// Measured on the live database on 2026-09-19, before any of this existed: 95
// attempt rows across 14 students, 41 of them written to more than once, 5 of
// those with answered_at moved by more than a minute - five answers that were
// provably given twice and of which only the second survives. Those five
// earlier answers are gone and nothing here invents them.
//
// src/lib/past-papers.ts imports the service-role Supabase client, so it
// cannot be imported under `node --conditions=react-server`, and neither can a
// page component. Everything below is therefore a source-text assertion, on
// the SQL as much as on the TypeScript - the house pattern.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true on this repo: the same file comes back LF in one checkout
// and CRLF in the next, and every assertion below is on source text.
const read = (p: string): string =>
  readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

const stripTs = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

// A migration explains its own rule in prose directly above the SQL that
// carries it out. Matching the prose would prove nothing, so every assertion
// about what the SQL DOES runs with the comments removed.
const stripSql = (src: string): string => src.replace(/^\s*--.*$/gm, "");

const MIGRATIONS = "supabase/migrations";
const migrationFiles = readdirSync(path.join(ROOT, MIGRATIONS)).sort();
const rawOf = new Map(migrationFiles.map((f) => [f, read(`${MIGRATIONS}/${f}`)]));
const allSql = stripSql([...rawOf.values()].join("\n"));

/** The one migration that creates a thing, so a rename cannot quietly pass. */
function migrationDefining(needle: string): string {
  const hits = migrationFiles.filter((f) => stripSql(rawOf.get(f)!).includes(needle));
  assert.equal(hits.length, 1, `expected exactly one migration containing "${needle}", got ${hits.length}`);
  return hits[0];
}

/** A SQL function body, from its CREATE to the $$ that closes it. */
function sqlFunction(sql: string, name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  assert.notEqual(start, -1, `public.${name} is not defined any more`);
  const end = sql.indexOf("$$;", start);
  assert.notEqual(end, -1, `public.${name} has no closing $$`);
  return sql.slice(start, end);
}

/** A named TypeScript function's body, sliced by balancing braces. */
function tsFunction(src: string, decl: string): string {
  const start = src.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is gone or renamed`);
  let depth = 0;
  const open = src.indexOf("{", src.indexOf(")", start));
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  assert.fail(`could not find the end of ${decl}`);
}

const EVENTS = "public.past_paper_attempt_events";
const historyFile = migrationDefining(`create table if not exists ${EVENTS}`);
const historySqlRaw = rawOf.get(historyFile)!;
const historySql = stripSql(historySqlRaw);

const countingFile = migrationDefining("create or replace function public.past_paper_section_results(");
const countingSql = stripSql(rawOf.get(countingFile)!);

const lib = stripTs(read("src/lib/past-papers.ts"));
const page = stripTs(read("src/app/app/performance/page.tsx"));
const list = stripTs(read("src/components/practice/PastPapersList.tsx"));

// ---------------------------------------------------------------------------
// THE HISTORY ITSELF
// ---------------------------------------------------------------------------

describe("every answer a student gives is kept", () => {
  test("there is an append-only table with one row per answer", () => {
    for (const column of ["user_id", "question_id", "selected_choice", "is_correct", "answered_at"]) {
      assert.match(
        historySql,
        new RegExp(`\\n\\s+${column}\\s`),
        `an event carries no ${column}, so it cannot stand in for the answer it records`
      );
    }
  });

  test("nothing anywhere rewrites or deletes an event", () => {
    // Append-only is the whole point: the moment an event can be updated or
    // deleted, the history is destroyed as it is made again.
    assert.doesNotMatch(allSql, new RegExp(`update\\s+${EVENTS}`, "i"), "an event is being rewritten");
    assert.doesNotMatch(
      allSql,
      new RegExp(`delete\\s+from\\s+${EVENTS}`, "i"),
      "an event is being deleted"
    );
    assert.doesNotMatch(lib, /past_paper_attempt_events/, "the app reaches past the aggregates");
  });

  test("the database writes the event, so the two tables cannot disagree", () => {
    // Not the server action: a write path that has to remember to write twice
    // is a write path that will one day write once. The trigger runs inside the
    // same transaction as the upsert, so either both land or neither does.
    assert.match(historySql, /create trigger .*\n?\s*after insert on public\.past_paper_attempts/i);
    assert.match(historySql, /create trigger .*\n?\s*after update on public\.past_paper_attempts/i);
    const fn = historySql.slice(historySql.indexOf("create or replace function public.past_paper_attempts_record_event"));
    assert.match(fn, new RegExp(`insert into ${EVENTS}`, "i"));
  });

  test("a re-answer adds an event and the old one survives it", () => {
    // The update trigger fires on a CHANGED answer - a different choice, or a
    // different verdict - and inserts. There is no path in it that touches a
    // row already written.
    const fn = historySql.slice(historySql.indexOf("create or replace function public.past_paper_attempts_record_event"));
    const tail = fn.slice(0, fn.indexOf("$$;"));
    assert.doesNotMatch(tail, /\bupdate\b|\bdelete\b/i, "the trigger does more than append");
    assert.match(
      historySql,
      /when \([\s\S]{0,200}selected_choice is distinct from[\s\S]{0,200}is_correct is distinct from/i,
      "the update trigger must fire on a changed answer"
    );
  });

  test("the latest-state table is left exactly as it was", () => {
    // Every existing read expects past_paper_attempts to be the newest answer
    // for a question, and all of them must keep working untouched.
    assert.doesNotMatch(historySql, /alter table public\.past_paper_attempts\b/i);
    assert.doesNotMatch(historySql, /drop (table|column|constraint)/i);
    const answer = stripTs(read("src/lib/past-papers-answer.ts"));
    assert.match(answer, /\.from\("past_paper_attempts"\)\.upsert\(/);
    assert.match(answer, /onConflict: "user_id,question_id"/);
  });

  test("the first attempt is the earliest event, per student and question", () => {
    const fn = sqlFunction(historySql, "past_paper_improvement");
    assert.match(fn, /distinct on \(\s*user_id\s*,\s*question_id\s*\)/i);
    assert.match(fn, /order by[\s\S]{0,80}answered_at/i);
  });

  // P11: every tap on another option is a changed answer, so finding the right
  // one by trying read as "came back, and improved".
  test("coming back to a question means answering it on a later day", () => {
    const newest = allSql.slice(allSql.lastIndexOf("create or replace function public.past_paper_improvement("));
    const fn = sqlFunction(newest, "past_paper_improvement");
    assert.match(
      fn,
      /\(max\(m\.answered_at\) at time zone 'Asia\/Tashkent'\)::date\s+> \(min\(m\.answered_at\) at time zone 'Asia\/Tashkent'\)::date as came_back/
    );
    // All three numbers of the card are counted over the same questions.
    assert.equal((fn.match(/p\.came_back/g) ?? []).length, 3);
    assert.doesNotMatch(fn, /attempts > 1/, "two tries in one sitting count as coming back");
    assert.match(fn, /where user_id = p_user_id/);
    // First and newest answer are found as before.
    assert.match(fn, /distinct on \(user_id, question_id\)/);
    assert.match(newest, /revoke all on function public\.past_paper_improvement\(text\) from public, anon, authenticated;/);
  });

  test("every read of the history is scoped to the signed-in student", () => {
    // CLAUDE.md non-negotiable #3. Checked by finding every SQL function that
    // names the events table at all, rather than by naming the ones that do
    // today - the next one added has to pass this too.
    const sql = historySql + "\n" + countingSql;
    const defs = [...sql.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
    const reading = defs.filter((name) => {
      const body = sqlFunction(sql, name);
      // The trigger function writes the history and is reachable only from the
      // trigger, which already has the row in hand. Everything that READS it
      // has to say whose it is reading.
      return body.includes("past_paper_attempt_events") && !/returns trigger/i.test(body);
    });
    assert.ok(reading.length > 0, "nothing reads the history at all");
    for (const name of reading) {
      assert.match(sqlFunction(sql, name), /user_id = p_user_id/, `${name} reads the history unscoped`);
    }
  });

  test("and the app cannot hand it somebody else's id", () => {
    assert.match(lib, /export async function getMyPastPaperImprovement\(\):/);
    const fn = tsFunction(lib, "export async function getMyPastPaperImprovement(");
    assert.match(fn, /const userId = await getCurrentUserId\(\);/);
    assert.match(fn, /p_user_id: userId/);
  });
});

// ---------------------------------------------------------------------------
// THE BACKFILL, AND THE LINE IT DOES NOT CROSS
// ---------------------------------------------------------------------------

describe("a backfilled event claims one thing and no more", () => {
  test("every event says where it came from", () => {
    assert.match(historySql, /source\s+text not null default 'answer'/i);
    assert.match(historySql, /check \(source in \('answer', 'backfill'\)\)/i);
  });

  test("the backfill copies the surviving row and invents nothing", () => {
    const insert = historySql.slice(historySql.lastIndexOf(`insert into ${EVENTS}`));
    assert.match(insert, /from public\.past_paper_attempts/i);
    assert.match(insert, /'backfill'/);
    // One event per surviving row, and nothing else: no fabricated earlier
    // attempts, no generated timestamps, no guessed choices.
    assert.doesNotMatch(insert, /generate_series|random\(|now\(\) -/i, "the backfill is inventing history");
    assert.match(insert, /where not exists/i, "the backfill must not double-write");
  });

  test("and the migration says out loud what it does not claim", () => {
    // The prose, not the SQL - a future reader must not be able to mistake a
    // backfilled row for proof that it was the student's first answer.
    assert.match(historySqlRaw, /does not claim to be a first attempt/i);
  });
});

// ---------------------------------------------------------------------------
// ONE COUNTING DEFINITION
// ---------------------------------------------------------------------------

describe("the catalogue and Performance cannot disagree", () => {
  test("the rule is written once, in SQL", () => {
    const fn = sqlFunction(countingSql, "past_paper_section_results");
    // One attempt row is one answered question; is_correct true is a right
    // answer. Never filtered by checked_at - marking a whole passage and
    // checking it at the end is how a printed paper is meant to be worked.
    assert.match(fn, /where a\.user_id = p_user_id/i);
    assert.match(fn, /filter \(where a\.is_correct is true\)/i);
    assert.doesNotMatch(fn, /checked_at/i);
  });

  test("Performance is built out of that same function", () => {
    const fn = sqlFunction(countingSql, "past_paper_performance");
    assert.match(fn, /public\.past_paper_section_results\(p_user_id\)/);
    assert.doesNotMatch(
      fn,
      /from public\.past_paper_attempts/i,
      "Performance is counting the rows a second time, its own way"
    );
  });

  test("and the catalogue asks the same function for its cards", () => {
    const fn = tsFunction(lib, "async function readMyPastPaperResults(");
    assert.match(fn, /\.rpc\(\s*"past_paper_section_results"/);
    assert.match(fn, /\.eq\("user_id", userId\)/, "the fallback is still one student's work");
  });

  test("the taker count is a database aggregate now, and still names nobody", () => {
    const fn = tsFunction(lib, "async function readSectionTakerCounts(");
    assert.match(fn, /\.rpc\(\s*"past_paper_section_takers"/);
    assert.doesNotMatch(fn, /is_correct/, "the aggregate must not read anybody's marks");
    assert.doesNotMatch(fn, /selected_choice/, "the aggregate must not read anybody's answers");
    const sql = sqlFunction(countingSql, "past_paper_section_takers");
    assert.match(sql, /count\(distinct a\.user_id\)/i);
    // What leaves the database is a section and a number. There is no user id
    // in the result shape for one to travel in.
    const shape = sql.slice(sql.indexOf("returns table"), sql.indexOf(")", sql.indexOf("returns table")) + 1);
    assert.doesNotMatch(shape, /user_id/i, "a user id can leave the database through the taker count");
  });
});

// ---------------------------------------------------------------------------
// RAW COUNTS, NEVER A SCALED SCORE
// ---------------------------------------------------------------------------

describe("a printed paper is counted, never scored", () => {
  test("nothing here invents a scaled SAT score", () => {
    for (const [what, src] of [
      ["the history migration", historySql],
      ["the counting migration", countingSql],
      ["the Performance page", page],
      ["the Past Papers list", list],
    ] as const) {
      assert.doesNotMatch(src, /\b1600\b|\b1,600\b|scaledScore|scaled_score|toSatScore/, `${what} implies a scaled score`);
    }
  });

  test("a card says how many questions were right, not what the student scored", () => {
    // The card's four-row definition list became ONE meta line (the owner:
    // "There's too many things"), so there is no "Questions correct" label to
    // pin any more. What it protected is pinned on the phrase itself, by running
    // the function that writes it: a finished card says how many of its
    // questions were right, counted from the student's own answers, and nothing
    // on it says "score".
    assert.doesNotMatch(list, /Your score/, '"score" on a printed paper reads as an SAT score');
    assert.match(list, /formatMyResult\(t, row\.myCorrect, row\.myAnswered, row\.questionCount\)/);
    const decl = "function formatMyResult(";
    const body = tsFunction(list, decl);
    const whole = list.slice(list.indexOf(decl), list.indexOf(body) + body.length);
    const js = ts.transpile(whole, { target: ts.ScriptTarget.ES2020 });
    // It takes the translator first; the English one only fills the slots.
    const english = (line: string, vars: Record<string, number> = {}) =>
      line.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
    const run = new Function(`${js}\nreturn formatMyResult;`)() as (
      t: typeof english,
      correct: number,
      answered: number,
      total: number
    ) => string;
    const says = (correct: number, answered: number, total: number) => run(english, correct, answered, total);

    assert.match(says(7, 10, 10), /^7\D+10 correct$/, "a finished card counts right answers");
    // Part-way it is progress, not a verdict: "1 of 3 right" said to somebody
    // three questions in is true, and reads as a disaster.
    assert.match(says(1, 3, 10), /^3\D+10 answered$/);
    assert.match(says(0, 0, 10), /^Not started$/);
    for (const phrase of [says(10, 10, 10), says(0, 10, 10), says(7, 10, 10), says(1, 3, 10)]) {
      assert.doesNotMatch(phrase, /score|%|points/i, `"${phrase}" reads as an SAT score`);
    }
  });
});

// ---------------------------------------------------------------------------
// WHAT THE STUDENT ACTUALLY SEES
// ---------------------------------------------------------------------------

describe("a student can see themselves improving", () => {
  test("the Performance screen reads the improvement beside everything else", () => {
    assert.match(page, /getMyPastPaperImprovement/);
    assert.match(page, /Promise\.all\(\[[\s\S]{0,400}getMyPastPaperImprovement/);
  });

  test("it is shown as questions right out of questions answered", () => {
    const block = tsFunction(page, "function PastPaperImprovement(");
    assert.match(block, /improvement\.reworkedFirstCorrect/);
    assert.match(block, /improvement\.reworkedLatestCorrect/);
    assert.doesNotMatch(block, /\{\s*\d[\d,]*\s*\}/, "a bare number is rendered instead of a counted one");
  });

  test("and it says nothing at all when there is nothing to compare", () => {
    // A student who has answered every question exactly once has no trend.
    // Inventing one - "you improved 0%" - is the same lie as a hardcoded stat.
    const block = tsFunction(page, "function PastPaperImprovement(");
    assert.match(block, /reworkedQuestions === 0[\s\S]{0,80}return null/);
  });

  test("the screen does not explain how the history was kept", () => {
    // It used to say how many first attempts were estimated. The owner's audit
    // (Dec 26, F-062) read that as a note about the database, not about the
    // student's progress, so it is not printed.
    const block = tsFunction(page, "function PastPaperImprovement(");
    assert.doesNotMatch(block, /before this history was kept/);
  });
});

// ---------------------------------------------------------------------------
// WHO CAN REACH ANY OF IT
// ---------------------------------------------------------------------------

describe("none of this is reachable from a student's browser", () => {
  test("the new table denies everyone but the server", () => {
    assert.match(historySql, new RegExp(`alter table ${EVENTS}\\s+enable row level security`, "i"));
    assert.doesNotMatch(historySql, /create policy/i, "a policy would open the table to PostgREST");
    assert.match(historySql, new RegExp(`revoke all on table ${EVENTS} from public, anon, authenticated`, "i"));
  });

  test("and every new function is revoked from anon and authenticated", () => {
    const defs = [
      ...(historySql + "\n" + countingSql).matchAll(/create or replace function public\.(\w+)\((.*?)\)/g),
    ]
      .map((m) => ({ name: m[1], args: m[2] }))
      // A trigger function takes no arguments and is reachable only through the
      // trigger; the callable ones are what a browser could try to reach.
      .filter((d) => d.args.includes("p_user_id") || d.name.startsWith("past_paper_section_takers"));
    assert.ok(defs.length >= 3, "expected the new aggregates to be defined here");
    const sql = historySql + "\n" + countingSql;
    for (const { name, args } of defs) {
      const signature = `public.${name}(${args.includes("p_user_id") ? "text" : ""})`;
      assert.ok(
        sql.includes(`revoke all on function ${signature} from public, anon, authenticated;`),
        `${signature} is not revoked from anon/authenticated`
      );
      assert.ok(
        sql.includes(`grant execute on function ${signature} to service_role;`),
        `${signature} is not granted to service_role`
      );
    }
  });
});

// ---------------------------------------------------------------------------
// WHEN THE KEY ITSELF WAS WRONG
// ---------------------------------------------------------------------------

// An answer is marked once, when it is given, and every number a student sees
// is counted from that stored mark. So a staff member who corrected a wrong key
// helped only the students who came later: the ones who had been right all
// along stayed wrong, on the card, on Performance and on the page itself.
//
// Below, the real action runs through the site's real database client. Only
// what stands behind the client is invented: three small tables that filter,
// page and count the way the database does, and the trigger that keeps history.
describe("a corrected key marks the earlier answers again", () => {
  type Row = Record<string, unknown>;
  const QUESTION = "2017-01-usa-math-003";
  let questions: Row[];
  let attempts: Row[];
  let events: Row[];
  // Lets a test break the database, or let a student in, at an exact moment.
  let before: (method: string, table: string) => Response | void;

  const clock = (minute: number) => new Date(Date.UTC(2026, 8, 20, 9, minute)).toISOString();

  // What the trigger in migration 20260919140000 does: a line for a first
  // answer, and one more whenever the choice or the mark changes.
  function store(user: string, choice: string, correct: boolean, minute: number, question = QUESTION) {
    const old = attempts.find((row) => row.user_id === user && row.question_id === question);
    const changed = !old || old.selected_choice !== choice || old.is_correct !== correct;
    const row = old ?? { id: `attempt-${String(attempts.length).padStart(5, "0")}`, user_id: user, question_id: question };
    Object.assign(row, {
      selected_choice: choice,
      is_correct: correct,
      answered_at: clock(minute),
      created_at: row.created_at ?? clock(minute),
      updated_at: clock(minute),
      checked_at: null,
    });
    if (!old) attempts.push(row);
    if (changed) keep(row);
  }
  function keep(row: Row) {
    events.push({
      id: events.length + 1,
      user_id: row.user_id,
      question_id: row.question_id,
      selected_choice: row.selected_choice,
      is_correct: row.is_correct,
      answered_at: row.answered_at,
      source: "answer",
    });
  }

  function matches(row: Row, url: URL): boolean {
    for (const [column, filter] of url.searchParams) {
      if (["select", "order", "offset", "limit", "columns", "on_conflict"].includes(column)) continue;
      const value = row[column];
      if (filter.startsWith("eq.")) {
        if (String(value) !== filter.slice(3)) return false;
      } else if (filter.startsWith("not.is.")) {
        if (String(value) === filter.slice(7)) return false;
      } else if (filter.startsWith("in.(")) {
        if (!filter.slice(4, -1).split(",").includes(String(value))) return false;
      } else {
        throw new Error(`the stand-in database does not know ${column}=${filter}`);
      }
    }
    return true;
  }

  const database = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const table = url.pathname.replace("/rest/v1/", "");
    const method = init?.method ?? "GET";
    const broken = before(method, table);
    if (broken) return broken;

    const json = (body: unknown, extra: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", ...extra } });
    if (method === "POST") {
      assert.equal(table, "past_paper_questions", "a correction may add no row anywhere else");
      const row = JSON.parse(String(init?.body)) as Row;
      questions = [...questions.filter((q) => q.id !== row.id), row];
      return new Response(null, { status: 201 });
    }
    const tables: Record<string, Row[]> = {
      past_paper_questions: questions,
      past_paper_attempts: attempts,
      past_paper_attempt_events: events,
    };
    const found = tables[table].filter((row) => matches(row, url));
    if (method === "GET") {
      const from = Number(url.searchParams.get("offset") ?? 0);
      const size = Math.min(Number(url.searchParams.get("limit") ?? 1000), 1000);
      const order = url.searchParams.get("order")?.split(".")[0];
      if (order) found.sort((a, b) => (a[order]! < b[order]! ? -1 : 1));
      return json(found.slice(from, from + size));
    }
    if (method === "PATCH") {
      const change = JSON.parse(String(init?.body)) as Row;
      for (const row of found) {
        const moved = "is_correct" in change && change.is_correct !== row.is_correct;
        Object.assign(row, change);
        if (table === "past_paper_attempts" && moved) keep(row);
      }
      return new Response(null, { status: 204, headers: { "content-range": `*/${found.length}` } });
    }
    assert.equal(method, "DELETE");
    assert.equal(table, "past_paper_attempt_events", "a correction may delete nothing a student wrote");
    events = events.filter((row) => !found.includes(row));
    return new Response(null, { status: 204 });
  };

  const refreshed: string[] = [];
  const actions = (() => {
    const file = "src/lib/past-papers-admin.ts";
    const js = ts.transpileModule(read(file), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      fileName: file,
    }).outputText;
    const imports: Record<string, unknown> = {
      "next/cache": { revalidatePath: (path: string) => refreshed.push(path) },
      "@/lib/admin-result": adminResult,
      "@/lib/answer-check": answerCheck,
      "@/lib/roles": roles,
      "@/lib/supabase/fetch-all": fetchAll,
      "@/lib/supabase/server": server,
      "@/lib/require-admin": { requireStaffAdmin: async () => ({ role: "owner" }) },
      "@/lib/require-role": { requireRole: async () => ({ role: "owner" }) },
    };
    const exported: Record<string, unknown> = {};
    vm.runInThisContext(`(function (exports, require) {\n${js}\n})`, { filename: file })(exported, (name: string) => {
      assert.ok(name in imports, `${file} imports ${name}, and this test has no stand-in for it`);
      return imports[name];
    });
    return exported as { savePastPaperQuestion: (form: FormData) => Promise<AdminResult> };
  })();

  // The form as the staff editor sends it. No choices means a typed answer.
  function save(correctAnswer: string, { id = QUESTION, choices = ["A", "B", "C", "D"] }: { id?: string; choices?: string[] } = {}) {
    const form = new FormData();
    for (const [name, value] of Object.entries({
      id,
      sectionId: "2017-01-usa-math",
      position: "3",
      stemHtml: "<p>stem</p>",
      correctAnswer,
      rationaleHtml: "<p>why</p>",
    })) {
      form.set(name, value);
    }
    for (const label of choices) {
      form.append("choiceLabel", label);
      form.append("choiceHtml", `<p>${label}</p>`);
    }
    return actions.savePastPaperQuestion(form);
  }

  const markOf = (user: string) => attempts.find((row) => row.user_id === user && row.question_id === QUESTION)!.is_correct;
  const historyOf = (user: string) =>
    events.filter((row) => row.user_id === user).map((row) => `${row.selected_choice} ${row.is_correct ? "right" : "wrong"}`);

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
    globalThis.fetch = database as typeof fetch;
    questions = [{ id: QUESTION, section_id: "2017-01-usa-math", correct_answer: "B" }];
    attempts = [];
    events = [];
    before = () => {};
    refreshed.length = 0;
  });

  test("the students who were right turn right, and nothing else in their row moves", async () => {
    store("ann", "C", false, 1);
    store("bob", "B", true, 2);
    store("cid", "D", false, 3);
    store("ann", "C", false, 4, "another-question");
    const old = structuredClone(attempts);

    const result = await save("C");

    assert.equal(questions[0].correct_answer, "C");
    assert.deepEqual([markOf("ann"), markOf("bob"), markOf("cid")], [true, false, false]);
    assert.deepEqual(
      attempts,
      old.map((row, i) => ({ ...row, is_correct: [true, false, false, false][i] })),
      "something besides the mark of this question's answers was changed"
    );
    assert.deepEqual(result, { ok: true, note: "Saved. 2 earlier answers were marked again." });
  });

  test("nobody is told they came back to a question that only got a new mark", async () => {
    // Performance counts a question with two lines of history as answered more
    // than once, and says how many of those the student now gets right.
    store("ann", "C", false, 1);
    store("dan", "B", true, 1);
    store("dan", "C", false, 9);
    store("eve", "C", false, 1);
    store("eve", "B", true, 5);
    store("eve", "C", false, 9);
    const given = events.map((row) => [row.id, row.user_id, row.selected_choice, row.answered_at, row.source]);

    await save("C");

    assert.deepEqual(historyOf("ann"), ["C right"], "ann answered once");
    assert.deepEqual(historyOf("dan"), ["B wrong", "C right"], "dan really came back, and got it");
    assert.deepEqual(historyOf("eve"), ["C right", "B wrong", "C right"]);
    assert.deepEqual(
      events.map((row) => [row.id, row.user_id, row.selected_choice, row.answered_at, row.source]),
      given,
      "an answer in the history was changed, added or lost"
    );
  });

  test("every answer is reached, not only the first thousand", async () => {
    for (let i = 0; i < 2300; i++) store(`student-${i}`, "ABCD"[i % 4], i % 4 === 1, 1);
    const result = await save("C");
    for (let i = 0; i < 2300; i++) assert.equal(markOf(`student-${i}`), i % 4 === 2, `student ${i} answered ${"ABCD"[i % 4]}`);
    assert.equal(events.length, 2300, "one line of history per answer, as before");
    assert.deepEqual(result, { ok: true, note: "Saved. 1,150 earlier answers were marked again." });
  });

  test("a typed answer is read the way the site reads it everywhere else", async () => {
    store("ann", ".3333", false, 1);
    store("bob", "$ 2 / 6", false, 1);
    store("cid", "0.5", true, 1);
    store("dan", "a & b, (c)=50%+", true, 1);
    store("eve", "0.33", false, 1);
    const result = await save("1/3 or .333", { choices: [] });
    assert.deepEqual(["ann", "bob", "cid", "dan", "eve"].map(markOf), [true, true, false, false, false]);
    assert.deepEqual(result, { ok: true, note: "Saved. 4 earlier answers were marked again." });
  });

  test("a student who changes the answer meanwhile keeps the mark of the new one", async () => {
    store("ann", "B", true, 1);
    before = (method, table) => {
      // Between our reading and our writing: ann moves to C, marked by the new key.
      if (method === "PATCH" && table === "past_paper_attempts") store("ann", "C", true, 2);
    };
    await save("C");
    assert.equal(markOf("ann"), true);
    assert.deepEqual(historyOf("ann"), ["B wrong", "C right"]);
  });

  test("if the second half fails, staff read what is saved, and saving again finishes it", async (t) => {
    t.mock.method(console, "error", () => {});
    store("ann", "C", false, 1);
    store("bob", "B", true, 1);
    for (const table of ["past_paper_attempts", "past_paper_attempt_events"]) {
      let failed = false;
      before = (method, asked) => {
        if (failed || method !== "PATCH" || asked !== table) return;
        failed = true;
        return new Response('{"message":"Gateway Timeout"}', { status: 504 });
      };
      const result = await save("C");
      assert.equal(failed, true);
      assert.deepEqual(result, {
        ok: false,
        message:
          "The question is saved, but the earlier answers to it are not all marked again yet. Press Save changes once more to finish.",
      });
      assert.equal(questions[0].correct_answer, "C", "the key was not saved after all");
      assert.ok(refreshed.length > 0, "the list still shows the old key");
    }

    assert.equal((await save("C")).ok, true);
    assert.deepEqual([markOf("ann"), markOf("bob")], [true, false]);
    assert.deepEqual([historyOf("ann"), historyOf("bob")], [["C right"], ["B wrong"]]);
  });

  test("one strange row cannot hold up everybody else's mark", async () => {
    // The box takes any length, and the answer travels in the request's address.
    store("ann", `B${" ".repeat(9000)}`, true, 1);
    store("bob", "C", false, 1);
    before = () => {};
    const inner = globalThis.fetch;
    globalThis.fetch = (async (input, init) =>
      String(input).length > 8000 ? new Response("too long", { status: 414 }) : inner(input, init)) as typeof fetch;
    assert.equal((await save("C")).ok, true);
    assert.equal(markOf("bob"), true);
  });

  test("an edit that changes no mark saves quietly and writes to no student's row", async () => {
    store("ann", "B", true, 1);
    store("bob", "C", false, 1);
    before = (method, table) => {
      assert.ok(method === "GET" || table === "past_paper_questions", `${method} on ${table} for a corrected typo`);
    };
    assert.deepEqual(await save("B"), { ok: true });
  });

  test("one answer is one answer, and the staff member reads it under the question", async () => {
    store("ann", "C", false, 1);
    assert.deepEqual(await save("C"), { ok: true, note: "Saved. 1 earlier answer was marked again." });

    const editor = stripTs(read("src/components/admin/PastPaperEditor.tsx"));
    assert.match(editor, /onDone\(result\.note\)/, "the form drops the sentence");
    const row = tsFunction(editor, "function QuestionRow(");
    assert.match(row, /onDone=\{\(saved\) => \{\s*setNote\(saved \?\? null\);/);
    assert.match(row, /\{note\}/, "the row never shows it");
  });

  test("and this is the only place in the app that reaches into the history", () => {
    // The trigger writes it. A corrected mark is the one thing the app may put
    // there, and the tests above show that no answer is changed, added or lost.
    const naming = (readdirSync(path.join(ROOT, "src"), { recursive: true }) as string[])
      .filter((name) => /\.tsx?$/.test(name) && stripTs(read(path.join("src", name))).includes("past_paper_attempt_events"))
      .map((name) => name.split(path.sep).join("/"));
    assert.deepEqual(naming, ["lib/past-papers-admin.ts"]);
  });
});
