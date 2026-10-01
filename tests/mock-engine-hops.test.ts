import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { estimateScore, type ItemResponse } from "../src/lib/score-estimate";
import { STRIKE_LIMIT } from "../src/lib/strike-policy";
import type { FinishedModule } from "../src/lib/mock-session";

// THE MOCK ENGINE'S ROUND TRIPS, AT THE MOMENTS A STUDENT IS WAITING.
//
// Every module boundary of a mock is a visible wait - the "Submitting your
// answers" screen, then "Starting..." - eight of them per mock, on phones on
// Uzbek mobile data where each database hop is a real fraction of a second.
// An audit counted 13 hops behind Submit and 8 behind Start, four of Start's
// AFTER the clock was already running, with the same session row read back
// twice in a row by the request that had just written it.
//
// These tests pin the shorter chains without loosening a single guard: the
// stamp is still a compare-and-set, question rows still travel only after it
// lands, reconcile still runs before anything is decided, and a strike-out is
// still enforced before an answer is written.
//
// Source-text assertions, because mock-session.ts is a "use server" module
// whose functions need a database and a signed-in student to run. The one
// rule that lives in a plain module (estimateScore's four-module refusal) is
// tested as real logic.

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
// The code with its comments removed. The comments in this file quote the
// code they replaced, so a "this must be gone" check has to look at code only.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const src = stripComments(read("src/lib/mock-session.ts"));

// One top-level function, from its signature to the closing brace in column 1.
function fnBody(decl: string): string {
  const start = src.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is not in mock-session.ts any more`);
  const rest = src.slice(start);
  const end = rest.search(/\n\}(?:\n|$)/);
  assert.notEqual(end, -1, `${decl} has no closing brace in column 1`);
  return rest.slice(0, end);
}

// The array passed to the first Promise.all (or allSettled) at or after `from`.
function promiseAllAfter(body: string, from: number): string {
  const rest = body.slice(from);
  const open = rest.search(/Promise\.all(?:Settled)?\(\[/);
  assert.notEqual(open, -1, "no Promise.all wave where one was expected");
  const close = rest.indexOf("]);", open);
  return rest.slice(open, close);
}

describe("starting a module: the clock is not spent re-reading what Start just wrote", () => {
  const start = fnBody("export async function startCurrentModule(");
  const cas = start.indexOf('.is("expires_at", null)');

  test("the stamp is still a compare-and-set, and it hands back the stamped row", () => {
    assert.notEqual(cas, -1, "the clock can be started twice again");
    // The row comes back with the update itself, so nothing has to read the
    // session again to learn what was just written into it.
    assert.match(start, /\.is\("expires_at", null\)\s*\.select\(SESSION_COLUMNS\)/);
  });

  test("question rows are read only after the stamp", () => {
    const questions = start.indexOf("readExamQuestions(");
    assert.notEqual(questions, -1, "starting a module no longer delivers its questions");
    assert.ok(questions > cas, "the questions are read before the clock that entitles the student to them");
  });

  test("everything after the stamp is ONE wave, with the module row's own stamp riding in it", () => {
    const afterStamp = start.slice(cas);
    // Every hop here comes off the student's 32 or 35 minutes. One wave, not
    // the four sequential reads getExamState used to make after the stamp.
    const awaits = afterStamp.match(/\bawait\b/g) ?? [];
    assert.equal(awaits.length, 1, "a second round trip crept in after the clock started");
    const wave = promiseAllAfter(start, cas);
    assert.match(wave, /\.from\("mock_session_modules"\)\s*\.update\(/, "the module row is stamped in its own hop again");
    assert.match(wave, /readExamQuestions\(/);
    assert.match(wave, /readAnswers\(/);
    assert.match(wave, /readSessionModules\(/);
  });

  test("a failed read can never answer before the module row's stamp has landed", () => {
    // That stamp is what the practice-mode containment check reads to know a
    // mock is being sat (src/lib/exam-containment.ts). Promise.all rejects on
    // the first failure, and a serverless function can be frozen as soon as it
    // has answered - leaving a running module that containment thinks never
    // started. The wave has to wait for every request to settle.
    assert.match(promiseAllAfter(start, cas), /^Promise\.allSettled\(\[/);
    assert.match(read("src/lib/exam-containment.ts"), /\.from\("mock_session_modules"\)\s*\.select\("[^"]*started_at/);
  });

  test("anything but a freshly opened module is served by the reconciling read", () => {
    const afterStamp = start.slice(cas);
    // A struck-out, already-closed or already-expired module must get exactly
    // what reconcile would have done to it, so those fall back to getExamState.
    assert.match(afterStamp, /STRIKE_LIMIT/);
    assert.match(afterStamp, /submitted_at === null/);
    // And a stamp that lost the race (another tab pressed Start first) reads
    // the state that tab created, rather than building one from this request.
    assert.match(start, /return getExamState\(sessionId\);\s*$/);
  });

  // THE GATE ITSELF, LIFTED OUT AND RUN. The two tests above can only say the
  // strike and submitted conditions are spelled somewhere after the stamp;
  // the clock and the definitions conditions were not pinned at all, so either
  // could be dropped with every test still green. Each case below breaks
  // exactly one condition, so dropping that condition fails exactly that case.
  // `Date` is a parameter so the clock can be set to the millisecond.
  describe("the freshly-open gate, case by case", () => {
    const expr = start.match(/const freshlyOpen =([\s\S]*?);/)?.[1];
    const gate = () => {
      assert.ok(expr, "the freshlyOpen gate is gone from startCurrentModule");
      return new Function("liveRow", "STRIKE_LIMIT", "expiresAt", "sessionModules", "defs", "Date", `return (${expr});`) as (
        ...args: unknown[]
      ) => boolean;
    };
    type Row = { mock_module_id: string; submitted_at: string | null; violation_count: number };
    const EXPIRES = 1_000_000;
    // A second module just started, with the first one finished behind it.
    const open = (over: { live?: Partial<Row> | null; now?: number; defIds?: string[] } = {}) => {
      const live: Row | undefined =
        over.live === null ? undefined : { mock_module_id: "m2", submitted_at: null, violation_count: 0, ...over.live };
      const done: Row = { mock_module_id: "m1", submitted_at: "2026-09-01T10:00:00Z", violation_count: 0 };
      const defs = new Map((over.defIds ?? ["m1", "m2"]).map((id): [string, { id: string }] => [id, { id }]));
      return gate()(live, STRIKE_LIMIT, new Date(EXPIRES), live ? [done, live] : [done], defs, {
        now: () => over.now ?? EXPIRES - 60_000,
      });
    };

    test("a module that has just started is served from the reads", () => {
      assert.equal(open(), true);
      assert.equal(open({ live: { violation_count: STRIKE_LIMIT - 1 } }), true, "a strike short of the limit is still open");
    });

    test("the module row missing, already submitted or struck out goes to the reconciling read", () => {
      assert.equal(open({ live: null }), false);
      assert.equal(open({ live: { submitted_at: "2026-09-01T10:40:00Z" } }), false);
      assert.equal(open({ live: { violation_count: STRIKE_LIMIT } }), false);
    });

    test("a clock that ran out while the reads were in flight goes to the reconciling read", () => {
      // reconcile closes a module once Date.now() is PAST expires_at and keeps
      // it open up to and including that instant. The gate draws the line on
      // the same millisecond, so the fast path serves exactly what the slow
      // one would have.
      assert.match(fnBody("async function reconcile("), /if \(Date\.now\(\) <= Date\.parse\(session\.expires_at\)\) return session;/);
      assert.equal(open({ now: EXPIRES }), true, "open on the last millisecond, as reconcile has it");
      assert.equal(open({ now: EXPIRES + 1 }), false, "an overdue module would be handed over as live");
    });

    test("a session module whose definition was not read goes to the reconciling read", () => {
      // assembleExamState describes every finished module and the live one
      // from these definitions. Any it lacks would print a finished module as
      // R&W Module 0, or fall back to an extra read after the clock started.
      assert.equal(open({ defIds: ["m2"] }), false, "a finished module with no definition");
      assert.equal(open({ defIds: ["m1"] }), false, "the live module with no definition");
    });

    test("the gate is the only road to the fast state", () => {
      assert.equal(start.split("assembleExamState(").length - 1, 1, "a second fast return appeared");
      assert.match(start, /if \(freshlyOpen\) \{\s*return assembleExamState\(/);
    });
  });
});

describe("submitting a module: the row finalize wrote is the row the state is built from", () => {
  const finalize = fnBody("async function finalizeCurrentModule(");

  test("the advance and the final-status updates return the session row in the same hop", () => {
    const returning = finalize.match(/\.eq\("status", "in_progress"\)\s*\.select\(SESSION_COLUMNS\)/g) ?? [];
    assert.equal(returning.length, 2, "an update no longer returns the row, so it is read back in an extra hop");
    // Re-read ONLY when the update matched nothing - another tab got there
    // first, and its outcome is the one to report.
    assert.doesNotMatch(finalize, /^\s*return readSession\(/m, "finalize re-reads the row it just wrote again");
  });

  test("the interrupted-retry path still re-reads before trusting 'someone else finished'", () => {
    assert.match(finalize, /const fresh = await readSession\(supabase, session\.id, session\.user_id\);/);
    assert.match(finalize, /if \(fresh\.current_module_id !== moduleId\) return fresh;/);
  });

  for (const decl of [
    "export async function submitCurrentModule(",
    "export async function terminateModuleForViolations(",
  ]) {
    test(`${decl.slice(22, -1)} builds the state from that row instead of reading it twice more`, () => {
      const body = fnBody(decl);
      assert.doesNotMatch(body, /getExamState\(/, "the session is read back again after finalize");
      assert.match(body, /return buildExamState\(supabase, userId, session\);/);
      // The row finalize returns is reconciled like any other read - free when
      // no clock is running, which is every normal case.
      assert.match(body, /reconcile\(supabase, await finalizeCurrentModule\(/);
      // And reconcile still comes first, before the seq check or any close.
      assert.ok(body.indexOf("reconcile(") < body.indexOf("currentModuleSeq("));
    });
  }

  test("getExamState is still a reconciled read, then the same builder", () => {
    const get = fnBody("export async function getExamState(");
    assert.match(get, /const session = await reconcile\(supabase, await readSession\(supabase, sessionId, userId\)\);/);
    assert.match(get, /return buildExamState\(supabase, userId, session\);/);
  });

  test("the builders stay private: in a 'use server' file every export is a public endpoint", () => {
    for (const name of ["buildExamState", "assembleExamState", "readMockModuleDefs", "sitsAllFourModules"]) {
      assert.match(src, new RegExp(`\\nasync function ${name}\\(|\\nfunction ${name}\\(`), `${name} is missing`);
      assert.doesNotMatch(src, new RegExp(`export\\s+(async\\s+)?function\\s+${name}\\b`), `${name} became an endpoint`);
    }
  });
});

describe("saving an answer: the strike check rides in the wave, and still decides first", () => {
  const write = fnBody("async function writeToOpenModule(");
  const closed = write.indexOf('return { saved: false, reason: "module_closed" };');
  const wave = promiseAllAfter(write, 0);

  test("the strike-out read is in the same wave as the module's question ids", () => {
    assert.match(wave, /^Promise\.all\(\[\s*moduleQuestionIds\(/);
    assert.match(wave, /liveModuleIsStruckOut\(supabase, session\)/);
  });

  test("an overdue module still goes through the whole of reconcile before being refused", () => {
    // reconcile checks the strike count BEFORE the clock, so a module that
    // both struck out and timed out closes as a violation. Splitting the
    // strike check off for the fast path must not change that ordering.
    const reconciled = write.indexOf("reconcile(supabase,");
    assert.ok(reconciled !== -1 && reconciled < closed, "an overdue module is refused without being closed");
    assert.ok(write.indexOf("liveModuleIsStruckOut(") > closed, "the strike read runs before the expiry check");
  });

  test("a struck-out module is closed as a violation, and nothing is written into it", () => {
    const strikeClose = write.indexOf('finalizeCurrentModule(supabase, session, "violation")');
    assert.notEqual(strikeClose, -1, "a struck-out module is no longer closed when it is written to");
    assert.ok(strikeClose < write.indexOf(".upsert("), "the answer is written before the strike-out is enforced");
    assert.ok(strikeClose < write.indexOf("normaliseExamAnswer("));
  });
});

describe("an attempt short of four modules is not re-estimated on every view", () => {
  // 36 of 71 finished attempts stopped short of four modules under the old
  // focus rule. They are never banked, so every view of their results used to
  // re-run the score inputs - three reads and an aggregate RPC - to arrive at
  // the same null every time.
  const resolve = fnBody("async function resolveScoreEstimate(");

  test("the banked score is still read first, and the inputs only for a full attempt", () => {
    const banked = resolve.indexOf("readBankedEstimate(");
    const gate = resolve.indexOf("sitsAllFourModules(finished)");
    const inputs = resolve.indexOf("readScoreInputs(");
    assert.ok(banked !== -1 && gate !== -1 && inputs !== -1);
    assert.ok(banked < gate && gate < inputs);
  });

  // THE SHORTCUT IS ONLY SAFE WHILE THIS HOLDS. If estimateScore ever learns
  // to estimate a partial attempt, this fails, and sitsAllFourModules in
  // mock-session.ts has to go with it.
  const ORDER = [
    { section: "rw", moduleNo: 1 },
    { section: "rw", moduleNo: 2 },
    { section: "math", moduleNo: 1 },
    { section: "math", moduleNo: 2 },
  ] as const;
  const finishedModule = (i: number): FinishedModule => ({
    seq: i + 1,
    section: ORDER[i].section,
    moduleNo: ORDER[i].moduleNo,
    variant: ORDER[i].moduleNo === 1 ? "base" : "hard",
    rawScore: 15,
    questionCount: ORDER[i].section === "rw" ? 27 : 22,
    endedBy: "student",
  });
  const responses: ItemResponse[] = [];
  for (let i = 0; i < 54; i++) responses.push({ questionId: `rw-${i}`, section: "rw", difficulty: "M", correct: i % 2 === 0 });
  for (let i = 0; i < 44; i++) responses.push({ questionId: `m-${i}`, section: "math", difficulty: "M", correct: i % 3 === 0 });

  test("a full attempt is estimated", () => {
    assert.notEqual(estimateScore([0, 1, 2, 3].map(finishedModule), responses, new Map()), null);
  });

  test("every attempt missing any module gets null, whatever its answers", () => {
    for (let mask = 0; mask < 15; mask++) {
      const finished = [0, 1, 2, 3].filter((i) => mask & (1 << i)).map(finishedModule);
      assert.equal(estimateScore(finished, responses, new Map()), null, `modules ${mask.toString(2)} were estimated`);
    }
  });
});
