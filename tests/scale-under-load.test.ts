import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// WHAT BREAKS AT 10,000 STUDENTS, PINNED.
//
// The owner's first ask is "this should work without breaking, even if 10,000
// students use it at once". A read-only audit measured the product against
// that and cleared the scariest hypothesis - there is no Postgres connection
// pool to exhaust, because supabase-js speaks PostgREST over HTTPS - and found
// five real failures instead. Each has a describe() block below, each names
// the number that was measured, and each fails if the fix is reverted.
//
// These are source-text assertions with comments stripped, which is the house
// pattern: dashboard.ts, practice-session.ts and email.ts are "use server" /
// server-only modules and cannot be imported under --conditions=react-server,
// and exam-autosave.ts is a React hook. See tests/dashboard.test.ts and
// tests/performance.test.ts for the same shape.
//
// core.autocrlf=true on this repo, so every file is read through a line-ending
// normaliser - a regex written with \n must not fail because git handed back
// \r\n.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const practiceSession = stripComments(read("src/lib/practice-session.ts"));
const dashboard = stripComments(read("src/lib/dashboard.ts"));
const autosave = stripComments(read("src/lib/exam-autosave.ts"));
const email = stripComments(read("src/lib/email.ts"));
const bugReports = stripComments(read("src/lib/bug-reports.ts"));

// SQL comments start with "--", not "//", so they need their own stripper.
const migrationsDir = path.join(ROOT, "supabase/migrations");
const migrationText = readdirSync(migrationsDir)
  .map((f) => readFileSync(path.join(migrationsDir, f), "utf8").split("\r\n").join("\n"))
  .join("\n")
  .replace(/^\s*--.*$/gm, "");

// Each written twice so far, and the database runs the last one.
const newest = (name: string) =>
  migrationText.match(new RegExp(`create or replace function public\\.${name}\\b[\\s\\S]*?\\$\\$;`, "gi"))?.at(-1);
const cardsFunction = newest("attempt_question_cards");
const statsFunction = newest("dashboard_stats");

// ---------------------------------------------------------------- B1

describe("B1 - a question list never ships the question bank", () => {
  test("only ONE select in practice-session.ts asks for stem_html, and it is the single-question read", () => {
    // MEASURED before the fix, against the live bank: stem_html averages 2,557
    // bytes across 3,287 rows and the Saved/Mistakes list selected it for every
    // attempt, then threw all but 140 characters away. A 400-id chunk came back
    // as 400,947 bytes; 1,500 mistakes is four such chunks.
    const selects = practiceSession.match(/\.select\(\s*\n?\s*"[^"]*stem_html[^"]*"/g) ?? [];
    assert.equal(
      selects.length,
      1,
      `expected exactly one stem_html select (the one-question read), found ${selects.length}: ${JSON.stringify(selects)}`
    );
    // The survivor is getQuestionWithAttempt, which renders ONE question and
    // therefore legitimately needs the whole thing.
    assert.match(selects[0], /correct_answer/);
    assert.match(selects[0], /rationale_html/);
  });

  test("the list asks the database for the card text instead", () => {
    assert.match(practiceSession, /\.rpc\(\s*"attempt_question_cards"/);
    assert.match(practiceSession, /questionCardHtml\(q\.card_html\)/);
  });

  test("and it is still scoped to the signed-in student", () => {
    assert.match(practiceSession, /"attempt_question_cards",\s*\{[\s\S]{0,120}p_user_id:\s*userId/);
  });

  test("the figure is dropped in SQL before the text is cut, and formulas are not", () => {
    // The figure is what made this read heavy: a question text averages 4,858
    // bytes in Math and 108,015 at worst, nearly all of it drawing. Without the
    // figure it is 534 on average. Cutting BEFORE dropping the figure would send
    // half a drawing: 550 of 3,287 rows came out wrong when that was tried.
    assert.ok(cardsFunction, "expected the attempt_question_cards body");
    assert.match(cardsFunction, /left\(\s*regexp_replace\([\s\S]*<figure\.\*\?<\/figure>[\s\S]*<svg\.\*\?<\/svg>/i);
    assert.doesNotMatch(cardsFunction, /<math/i, "a card without its formulas reads 'If , what is the value of ?'");
    // "The equation above" is kept apart from the question line on 227 of them.
    assert.match(cardsFunction, /else concat_ws\(' ', q\.stimulus_html, q\.stem_html\)/);
  });

  test("the RPC cannot hand back a question this student never attempted", () => {
    assert.ok(cardsFunction, "expected the attempt_question_cards body");
    assert.match(cardsFunction, /question_attempts/i);
    assert.match(cardsFunction, /user_id\s*=\s*p_user_id/i);
  });
});

// ---------------------------------------------------------------- B2

describe("B2 - the home screen does not re-read the whole history", () => {
  test("dashboard.ts no longer pages question_attempts", () => {
    // MEASURED: /app called fetchAllRows over question_attempts with an
    // embedded questions(section) join and no cap - up to 3,287 rows over four
    // serial pages at 208 bytes a row - then folded it to about ten scalars.
    assert.doesNotMatch(dashboard, /fetchAllRows/);
    assert.doesNotMatch(dashboard, /from\("question_attempts"\)/);
  });

  test("it calls one dashboard_stats RPC", () => {
    assert.match(dashboard, /\.rpc\(\s*"dashboard_stats"/);
  });

  test("with the signed-in student's id and nothing the caller chose", () => {
    // getDashboardStats takes no argument at all, so there is no id a caller
    // could substitute (CLAUDE.md non-negotiable #3).
    assert.match(dashboard, /export async function getDashboardStats\(\s*\)/);
    assert.match(dashboard, /const userId = await getCurrentUserId\(\)/);
    assert.match(dashboard, /"dashboard_stats",\s*\{\s*p_user_id:\s*userId\s*\}/);
  });

  test("every user table the RPC touches is filtered by p_user_id", () => {
    const body = statsFunction;
    assert.ok(body, "expected the dashboard_stats body");
    for (const table of ["question_attempts", "book_attempts", "mock_sessions", "past_paper_attempts"]) {
      assert.ok(body.includes(table), `dashboard_stats must read ${table}`);
    }
    // mock_session_modules carries no user_id - it reaches its owner only
    // through mock_sessions, so it must be joined, never read on its own.
    const modulesReads = body.match(/mock_session_modules\s+\w+/g) ?? [];
    assert.ok(modulesReads.length > 0, "expected mock_session_modules to be read");
    assert.match(body, /join public\.mock_sessions\s+\w+\s+on\s+\w+\.id\s*=\s*\w+\.session_id/i);
    // One user_id = p_user_id per user-owned table read.
    const scoped = body.match(/user_id\s*=\s*p_user_id/gi) ?? [];
    assert.ok(
      scoped.length >= 7,
      `every read of a user-owned table must carry user_id = p_user_id; found ${scoped.length}`
    );
  });

  test("and it is not a security definer that could be pointed at anyone", () => {
    assert.ok(statsFunction, "expected the dashboard_stats body");
    assert.doesNotMatch(statsFunction, /security definer/i);
    assert.match(statsFunction, /security invoker/i);
    assert.match(
      migrationText,
      /revoke all on function public\.dashboard_stats\(text\)\s*from public, anon, authenticated/i
    );
    assert.match(migrationText, /grant execute on function public\.dashboard_stats\(text\)\s*to service_role/i);
  });
});

// ---------------------------------------------------------------- B3

describe("B3 - a slowdown does not become a retry storm", () => {
  test("the unconditional 5-second retry loop is gone", () => {
    // MEASURED: RETRY_MS = 5000 fired forever while anything was queued, with
    // no back-off and no jitter. 10,000 exam clients is ~2,000 requests a
    // second of pure retry, in lockstep, for as long as the server is slow -
    // which is what keeps it slow.
    assert.doesNotMatch(autosave, /setInterval\(\s*\(\)\s*=>\s*void flush\(\),\s*RETRY_MS\s*\)/);
  });

  test("retries back off exponentially and are capped near a minute", () => {
    assert.match(autosave, /2\s*\*\*|Math\.pow\(2/);
    assert.match(autosave, /60_?000/);
    assert.match(autosave, /Math\.min\(/);
  });

  test("and are jittered, so 10,000 clients do not retry in lockstep", () => {
    assert.match(autosave, /Math\.random\(\)/);
  });

  test("the FIRST attempt still leaves immediately", () => {
    // enqueue flushes synchronously; so does coming back online, and so does
    // picking the queue up on mount. Only the retry timer backs off.
    assert.match(autosave, /queueRef\.current\.set\(queueKey\(write\), write\);[\s\S]{0,200}void flush\(\)/);
    assert.match(autosave, /function goOnline\(\)\s*\{[\s\S]{0,160}void flush\(\)/);
  });

  test("a run of failures grows the delay, and a success resets it", () => {
    assert.match(autosave, /failur/i);
    // Reset on the branch where the server actually answered.
    assert.match(autosave, /=\s*0;/);
  });

  test("everything that made this file survive a reload is still here", () => {
    // The audit called this file excellent and it must not be collateral
    // damage: per-question queue keys, a localStorage mirror, one write at a
    // time, delete only after the server answers, and the reference-equality
    // re-check that stops a change mid-flight being lost.
    assert.match(autosave, /function queueKey\(write: PendingWrite\)/);
    assert.match(autosave, /window\.localStorage\.setItem\(storageKey\(sessionId\)/);
    assert.match(autosave, /while \(queueRef\.current\.size > 0\)/);
    // The re-check now lives in one function both branches call, since
    // 2026-09-30 when the REFUSED branch was found deleting by key alone and
    // losing the answer typed after a refused one. Asserted in both places:
    // the rule itself compares identity, and the hook goes through it.
    assert.match(read("src/lib/exam-queue.ts"), /if \(queue\.get\(key\) !== sent\) return false;/);
    assert.match(autosave, /settleQueuedWrite\(queueRef\.current, key, write\)/);
    assert.match(autosave, /await activeFlushRef\.current/);
  });
});

// ---------------------------------------------------------------- B4

describe("B4 - an answer count cannot be lost to a race", () => {
  test("submitAnswer no longer reads wrong_count to add one to it in JavaScript", () => {
    // The only serialisation was a queue ref inside one React component, so
    // two tabs - or a client retry after a timeout whose first write actually
    // landed - overwrote each other's count.
    assert.doesNotMatch(practiceSession, /\.select\("wrong_count"\)/);
    assert.doesNotMatch(practiceSession, /wrong_count:\s*\(existing/);
  });

  test("the increment happens in SQL, computed from the stored value", () => {
    // Since 2026-12-23 the verdict goes through record_question_verdict, the
    // same row and count plus the rule that a pick is not a verdict.
    assert.match(practiceSession, /\.rpc\(\s*"record_question_verdict"/);
    const fn = migrationText.match(/create or replace function public\.record_question_answer[\s\S]*?\$\$;/i);
    assert.ok(fn, "expected the record_question_answer body");
    const body = fn[0];
    assert.match(body, /on conflict\s*\(\s*user_id\s*,\s*question_id\s*\)\s*do update/i);
    // The claim_rate_limit_slot pattern: the new value is computed from the
    // row as it stands, inside the statement that holds its lock.
    assert.match(body, /wrong_count\s*=\s*\w+\.wrong_count\s*\+/i);
  });

  test("the answer still reaches the server the moment it is given", () => {
    // CLAUDE.md non-negotiable #5. One call, no batching, no unmount hook.
    assert.match(practiceSession, /export async function submitAnswer/);
    assert.match(practiceSession, /p_user_id:\s*userId/);
  });

  test("and the correct answer is still read from the database, never taken from the caller", () => {
    assert.match(practiceSession, /\.select\("question_type, correct_answer"\)/);
    assert.match(practiceSession, /assertNotInLiveExam\(supabase, userId, questionId\)/);
  });
});

// ---------------------------------------------------------------- B5

describe("B5 - the channel that reports outages survives one", () => {
  test("429 is not treated as just another error", () => {
    // Every bug report, support post and community report emails ONE inbox.
    // At 10,000 students the per-user metering sums to roughly 1.7M/day, so
    // Resend rate-limits long before anything else notices - and this is the
    // channel that tells the owner everything else is dying.
    assert.match(email, /429/);
  });

  test("it backs off with jitter rather than hammering", () => {
    assert.match(email, /Math\.random\(\)/);
    assert.match(email, /Retry-After|retry-after/i);
  });

  test("a rate-limited instance stops adding to the flood", () => {
    assert.match(email, /rateLimitedUntil|rate_limited_until/);
  });

  test("sendEmail never throws, whatever Resend does", () => {
    // Its one job on a failure path is to return, so the caller's own
    // try/catch is not what stands between a student and a saved report.
    assert.match(email, /catch\s*\(/);
    assert.doesNotMatch(email, /throw new Error/);
  });

  test("and the report is saved BEFORE any email is attempted", () => {
    const insertAt = bugReports.search(/\.from\("bug_reports"\)/);
    const emailAt = bugReports.search(/sendEmail\(/);
    assert.ok(insertAt > -1 && emailAt > -1, "expected both an insert and a sendEmail in bug-reports.ts");
    assert.ok(
      insertAt < emailAt,
      "the bug report must be stored before Resend is called - email is a notification on top of a report that is already safe"
    );
    // Not awaited: a slow Resend must not hold the student's spinner open.
    assert.match(bugReports, /void sendEmail\(/);
  });
});
