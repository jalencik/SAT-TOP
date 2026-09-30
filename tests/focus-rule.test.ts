import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE FOCUS RULE ZEROES A MODULE; IT DOES NOT END THE EXAM.
//
// The owner, 2026-09-30: "make it just zero the module". Until then a third
// focus-mode strike voided its module AND ended the whole attempt - 36 of 71
// finished attempts on the live database stopped that way, one student nine
// times in a row. These tests pin the new rule at each of the four places that
// used to end an attempt on a violation.
//
// Source-text assertions, because every one of these lives in the "use server"
// exam module, whose functions need a database and a signed-in student to run.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const session = stripComments(read("src/lib/mock-session.ts"));

function fnBody(src: string, decl: string): string {
  const start = src.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is not in mock-session.ts any more`);
  const rest = src.slice(start);
  const end = rest.search(/\n\}(?:\n|$)/);
  assert.notEqual(end, -1, `${decl} has no closing brace in column 1`);
  return rest.slice(0, end);
}

describe("closing a module on the third strike", () => {
  const finalize = fnBody(session, "async function finalizeCurrentModule(");

  test("a voided module moves the exam on, like any other close", () => {
    assert.match(finalize, /const next: OrderEntry \| undefined = MODULE_ORDER\[seq\];/);
    assert.doesNotMatch(finalize, /violated \? undefined/, "a violation is treated as the end of the exam again");
  });

  test("the voided module still scores zero", () => {
    assert.match(finalize, /const rawScore = endedBy === "violation" \? 0 : answeredScore;/);
  });

  test("the next module is chosen from what was answered, never from the penalty", () => {
    // Routing on the forced 0 would send every student voided in Module 1 to
    // the EASY Module 2 - a second, invisible penalty on top of the zero.
    assert.match(finalize, /routingScore = answeredScore;/);
    assert.match(finalize, /rowEndedBy === "violation" \? answeredScore :/);
  });
});

describe("reopening a mock", () => {
  test("an attempt in progress is always resumed, a voided module and all", () => {
    // The old retire path turned any in_progress attempt with a violation row
    // into 'submitted' - it would end a still-running exam the moment the
    // student tapped the mocks card.
    const resume = fnBody(session, "export async function startOrResumeSession(");
    assert.doesNotMatch(resume, /status: "submitted"/, "the retire-on-violation path came back");
    assert.match(resume, /if \(existing && existing\.length > 0\) return \(existing\[0\] as \{ id: string \}\)\.id;/);
  });
});

describe("the mocks list", () => {
  test("only a FINISHED attempt short of four modules is flagged as ended early", () => {
    const list = fnBody(session, "export async function listMocks(");
    assert.doesNotMatch(list, /endedByViolation/);
    const flag = list.slice(list.indexOf("endedEarlyByFocus:"));
    assert.match(flag.slice(0, 400), /session\.status !== "in_progress"/);
    assert.match(flag.slice(0, 400), /violatedSessionIds\.has\(session\.id\)/);
    assert.match(flag.slice(0, 400), /< MODULE_ORDER\.length/);
  });
});

describe("what the student is told", () => {
  const screen = read("src/components/mock/ExamScreen.tsx");

  test("no screen still says a third strike ends the attempt, or that nothing is saved", () => {
    assert.doesNotMatch(screen, /this attempt was ended the moment/);
    assert.doesNotMatch(screen, /nothing from it will be saved/);
    assert.doesNotMatch(screen, /end\s+the module without saving it/);
  });

  test("a reload after a voided module still explains the zero", () => {
    // The notice lives in memory; this line is derived from server state.
    assert.match(screen, /state\.finished\.at\(-1\)\?\.endedBy === "violation" && \(/);
    assert.match(screen, /Your last module was ended by focus mode and scores zero\./);
  });
});
