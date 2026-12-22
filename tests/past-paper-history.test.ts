import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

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
    assert.match(list, /formatMyResult\(row\.myCorrect, row\.myAnswered, row\.questionCount\)/);
    const decl = "function formatMyResult(";
    const body = tsFunction(list, decl);
    const whole = list.slice(list.indexOf(decl), list.indexOf(body) + body.length);
    const js = ts.transpile(whole, { target: ts.ScriptTarget.ES2020 });
    const says = new Function(`${js}\nreturn formatMyResult;`)() as (correct: number, answered: number, total: number) => string;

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

  test("a backfilled first attempt is labelled as an estimate on the screen", () => {
    const block = tsFunction(page, "function PastPaperImprovement(");
    assert.match(block, /improvement\.estimatedFirstAttempts/);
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
