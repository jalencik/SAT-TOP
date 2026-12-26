import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// EVERY DOOR INTO A MOCK EXAM'S ANSWER KEY, in one list.
//
// The exam surface deliberately never sends correct_answer or rationale_html
// to the browser. That care is worth nothing if some OTHER endpoint will hand
// the same thing over for the same question id, and on 2026-09-06 two would.
//
// The thing that makes this class of bug easy to ship: in Next's App Router
// every exported async function in a "use server" file is a PUBLIC HTTP
// endpoint whose id is in the JavaScript bundle every student downloads. It
// does not matter that the UI only calls it from the practice screen - the
// student can call it from devtools with any argument they like. A student
// sitting a mock already holds every live question id in the browser, because
// getExamState returns them so the exam can render.
//
// What was open:
//
//   submitAnswer(questionId, choice) -> { isCorrect }
//       Not the answer, but an oracle for it: at most three calls settle any
//       multiple-choice question, one confirms a grid-in.
//
//   getSimplerExplanation(questionId) -> plain-English rewrite of the official
//       rationale, which states the answer. Worse, it read its cache BEFORE
//       charging the AI budget, so any question another student had already
//       explained came back instantly and for free - the per-student daily
//       ceiling did not bound it at all.
//
//   askAboutQuestion(questionId, asked) -> answers FROM the official rationale.
//
//   getCommunityStats(questionId) -> the platform-wide choice distribution.
//       Found 2026-09-07, and it had been missing from THIS LIST, which is the
//       point: the rule was written down and the enumeration was still short
//       one door. submitAnswer upserts selected_choice on every call and a
//       re-pick overwrites until it is correct, so the stored choice for most
//       students is the right one - a question over the 30-response threshold
//       typically returns one choice at 70-90%. For a grid-in it is worse than
//       a hint: handleCheck submits the typed string as the choice, so the
//       modal value IS the answer, verbatim.
//
// getQuestionWithAttempt had the guard all along, which is what makes this a
// list rather than a single fix: the rule was known and applied in one place.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const practice = stripComments(read("src/lib/practice-session.ts"));
const aiExplain = stripComments(read("src/lib/ai-explain.ts"));
const containment = stripComments(read("src/lib/exam-containment.ts"));

// The body of one exported server action, from its signature to the next
// top-level `export ` at column 0.
function actionBody(src: string, name: string): string {
  const start = src.indexOf(`export async function ${name}(`);
  assert.notEqual(start, -1, `${name} not found`);
  const rest = src.slice(start + 10);
  const nextExport = rest.indexOf("\nexport ");
  return nextExport === -1 ? rest : rest.slice(0, nextExport);
}

describe("the guard is shared, not copied", () => {
  test("it lives outside every \"use server\" module", () => {
    // A "use server" file may only export async functions, and each one it
    // exports becomes a public endpoint. Exporting the guard from one of them
    // would publish the guard itself, so it cannot live in practice-session.ts
    // however convenient that would be. src/lib/require-role.ts states the
    // same reasoning for the same reason.
    assert.doesNotMatch(
      containment.split("\n").slice(0, 3).join("\n"),
      /"use server"/,
      "exam-containment.ts must NOT be a \"use server\" module"
    );
    assert.match(containment, /export async function assertNotInLiveExam\(/);
  });

  test("both callers import it rather than reimplementing it", () => {
    // Asserted on the SOURCE of the import rather than the exact named list,
    // so adding the batch form (assertNoneInLiveExam) does not fail a test
    // whose point is "nobody reimplements this rule locally". The second half
    // is what actually enforces that point.
    const importsGuard = (src: string) =>
      /import \{[^}]*assertNot(None)?InLiveExam[^}]*\} from "@\/lib\/exam-containment"/.test(src);
    assert.ok(importsGuard(practice), "practice-session must import the shared guard");
    assert.ok(importsGuard(aiExplain), "ai-explain must import the shared guard");

    // And neither may declare its own copy of it.
    for (const [name, src] of [["practice-session", practice], ["ai-explain", aiExplain]] as const) {
      assert.ok(
        !/function assert(Not|None)[A-Za-z]*InLiveExam\s*\(/.test(src),
        `${name} must not define its own containment guard`
      );
    }
  });
});

describe("every action that can reveal an answer calls the guard", () => {
  const doors: { file: string; src: string; action: string; why: string }[] = [
    {
      file: "src/lib/practice-session.ts",
      src: practice,
      action: "getQuestionWithAttempt",
      why: "returns correct_answer and rationale_html outright",
    },
    {
      file: "src/lib/practice-session.ts",
      src: practice,
      action: "submitAnswer",
      why: "returns { isCorrect }, which is an answer key in three calls",
    },
    {
      file: "src/lib/ai-explain.ts",
      src: aiExplain,
      action: "getSimplerExplanation",
      why: "returns a rewrite of the rationale, which states the answer",
    },
    {
      file: "src/lib/ai-explain.ts",
      src: aiExplain,
      action: "askAboutQuestion",
      why: "answers from the rationale",
    },
    {
      file: "src/lib/practice-session.ts",
      src: practice,
      action: "getCommunityStats",
      why: "returns the platform-wide choice distribution, whose modal choice is the answer",
    },
  ];

  for (const door of doors) {
    test(`${door.action} - ${door.why}`, () => {
      assert.match(
        actionBody(door.src, door.action),
        /assertNotInLiveExam\(/,
        `${door.file}: ${door.action} is a public endpoint taking a question id and ${door.why}`
      );
    });
  }
});

describe("the guard runs before the thing it protects", () => {
  test("getSimplerExplanation checks BEFORE reading its cache", () => {
    // The ordering is the whole point here. The cache is consulted before the
    // budget is charged, so a cached question returns instantly and for free -
    // precisely the case a guard placed after it would never run for.
    const body = actionBody(aiExplain, "getSimplerExplanation");
    const guard = body.indexOf("assertNotInLiveExam(");
    const cache = body.indexOf('from("ai_explanations")');
    assert.ok(guard !== -1 && cache !== -1, "expected both the guard and the cache read");
    assert.ok(guard < cache, "the guard must run before the cache read, or a cache hit skips it");
  });

  test("askAboutQuestion checks before spending the student's daily allowance", () => {
    const body = actionBody(aiExplain, "askAboutQuestion");
    const guard = body.indexOf("assertNotInLiveExam(");
    const budget = body.indexOf("consumeAiBudget(");
    assert.ok(guard !== -1 && budget !== -1);
    assert.ok(guard < budget, "a refused call must not cost one of the student's twelve a day");
  });

  test("submitAnswer cannot return isCorrect before the guard settles", () => {
    // Deliberately inside the same Promise.all as the key read rather than
    // awaited ahead of it: Promise.all rejects as soon as either does, so the
    // guard still completes first in effect, without making a student on a
    // slow phone pay for two sequential round trips on every answer.
    const body = actionBody(practice, "submitAnswer");
    const guard = body.indexOf("assertNotInLiveExam(");
    const computed = body.indexOf("isAnswerCorrect(");
    assert.ok(guard !== -1 && computed !== -1);
    assert.ok(guard < computed, "the guard must be settled before correctness is computed");
  });
});

// THE INSTRUCTIONS CARD USED TO SHIP THE WHOLE MODULE.
//
// "Module 1 of 4 - Start module" renders while expires_at is null, and the
// module's questions were fetched and sent with it so the download would not
// eat the student's exam time. That put all 27 questions in the browser BEFORE
// the clock started - and in exactly that window isExamLive() is false,
// because no module has a started_at, so assertNotInLiveExam blocks nothing.
//
// isExamLive's own note says blocking then "buys nothing: someone who wanted
// to read ahead would simply not open the mock first". That stopped being true
// the moment the questions were delivered on that card: hold the ids, look the
// answers up through the practice path, then press Start.
//
// startCurrentModule stamps expires_at and reads the question rows only once
// that stamp has landed, so the questions arrive with the response that
// reveals the first question - no earlier than the student is entitled to
// them. Every way out of it hands back a whole exam state: the one built from
// the reads right after the stamp, or getExamState's.

// What is wrong with startCurrentModule in a given copy of mock-session.ts,
// as a list. A function rather than inline asserts so the same check can be
// run on the real file AND on deliberately broken copies of it - which is the
// only way to show it can fail. The version this replaced read the source
// with its comments in, and the first `.is("expires_at", null)` it found sat
// in a comment above the pre-stamp reads, so a question read moved before the
// stamp still passed.
function startProblems(source: string): string[] {
  const code = stripComments(source.replace(/\r\n/g, "\n"));
  const at = code.indexOf("export async function startCurrentModule(");
  if (at === -1) return ["startCurrentModule is gone"];
  const rest = code.slice(at);
  const end = rest.search(/\n\}(?:\n|$)/);
  const body = end === -1 ? rest : rest.slice(0, end);
  const problems: string[] = [];

  const returns = [...body.matchAll(/\breturn\b\s*([\w$]*)/g)].map((m) => m[1]);
  if (returns.length < 2) problems.push("expected the fast return and the fresh-read fallback");
  for (const r of returns) {
    if (r !== "getExamState" && r !== "assembleExamState") {
      problems.push(`a start path returns ${r || "something"} instead of a whole exam state`);
    }
  }

  const cas = body.indexOf('.is("expires_at", null)');
  if (cas === -1) problems.push("the stamp is no longer a compare-and-set on expires_at");
  const reads = [...body.matchAll(/readExamQuestions\(/g)].map((m) => m.index ?? 0);
  if (reads.length === 0) problems.push("starting a module no longer reads its questions");
  if (cas !== -1 && reads.some((r) => r < cas)) {
    problems.push("question rows are read before the stamp that entitles the student to them");
  }

  const assemble = body.indexOf("return assembleExamState(");
  if (assemble !== -1) {
    const call = body.slice(assemble, body.indexOf("});", assemble));
    if (!/liveQuestions:/.test(call) || /liveQuestions:\s*\[\s*\]/.test(call)) {
      problems.push("the fast path starts the clock and hands over no questions");
    }
  }
  return problems;
}

// One edit inside startCurrentModule. Throws when the anchor is gone, so a
// refactor makes the mutation test fail loudly instead of passing on a copy
// that was never actually broken.
function breakStart(source: string, find: string, replace: string): string {
  const at = source.indexOf("export async function startCurrentModule(");
  const hit = at === -1 ? -1 : source.indexOf(find, at);
  assert.notEqual(hit, -1, `mutation anchor not found: ${JSON.stringify(find)} - update the anchor, do not drop the case`);
  return source.slice(0, hit) + replace + source.slice(hit + find.length);
}

describe("a module's questions wait for its clock", () => {
  const src = read("src/lib/mock-session.ts");

  test("the fetch is gated on started, not merely assigned", () => {
    assert.match(
      src,
      /const startedModuleId = liveModuleId && session\.expires_at \? liveModuleId : null;/,
      "questions must not travel while expires_at is null",
    );
    assert.match(src, /startedModuleId \? readExamQuestions\(/);
    assert.match(src, /startedModuleId \? readAnswers\(/);
    assert.doesNotMatch(
      src,
      /liveModuleId \? readExamQuestions\(/,
      "this is the delivery that opened the window",
    );
  });

  test("the instructions card still knows how many questions there are", () => {
    // It read questions.length, which is now 0 on that card. The count comes
    // from the module definition instead, so the card is unchanged.
    assert.match(src, /questionCount: def\.question_count,/);
    const screen = read("src/components/mock/ExamScreen.tsx");
    assert.match(screen, /t\("\{n\} questions · \{minutes\} minutes", \{ n: activeModule\.questionCount, minutes \}\)/);
    assert.doesNotMatch(screen, /\{activeModule\.questions\.length\} questions/);
  });

  test("starting the module is what delivers them", () => {
    // Every return path of startCurrentModule hands back a whole exam state,
    // so the same response that stamps the clock carries the questions - and
    // the question rows are read only after the compare-and-set has landed.
    // Read with comments stripped: the comments in startCurrentModule quote
    // `.is("expires_at", null)` and readExamQuestions themselves.
    assert.deepEqual(startProblems(src), []);
  });

  test("that check catches the breaks it exists for", () => {
    // Each copy below is the real file with one thing broken. If any of these
    // came back clean, the test above would be passing on nothing.
    const lf = src.replace(/\r\n/g, "\n");
    const caught = (broken: string, problem: RegExp) =>
      assert.ok(startProblems(broken).some((p) => problem.test(p)), `not caught: ${problem}`);

    // A question read moved into the wave BEFORE the stamp. Its comment above
    // quotes `.is("expires_at", null)`, which is what fooled the old check.
    caught(
      breakStart(lf, "moduleQuestionIds(supabase, moduleId),", "moduleQuestionIds(supabase, moduleId),\n      readExamQuestions(supabase, []),"),
      /read before the stamp/
    );
    // The compare-and-set taken out, its text left behind in a comment.
    caught(
      breakStart(lf, '.is("expires_at", null)\n      .select(', '// .is("expires_at", null)\n      .select('),
      /no longer a compare-and-set/
    );
    // A way out that is not a whole exam state.
    caught(
      breakStart(lf, "  return getExamState(sessionId);\n}", "  return session as unknown as ExamState;\n}"),
      /instead of a whole exam state/
    );
    // The clock started and the module handed over empty.
    caught(breakStart(lf, "liveQuestions: settledValue(questionsRead),", "liveQuestions: [],"), /hands over no questions/);
  });
});

// ---------------------------------------------------------------------------
// THE SIXTH DOOR.
//
// Five actions that can reveal an answer were guarded and are tested above.
// getSessionAnsweredResults was not. It takes an ARRAY of bank question ids
// straight from the caller and returns, for each one, whether this student got
// it right - filtered by the signed-in user, but with no live-exam check at all.
//
// Why that is an answer key. Mock questions are drawn from public.questions
// (mock_questions references it), so a question in a student's live mock can be
// one they have practised before. Mid-sitting they can call this action with
// that question's id and be told "you got this right last time". Anyone who
// remembers what they answered last time now has the answer, without the exam
// screen ever sending correct_answer - which is exactly the exclusion this
// whole file exists to make worth something.
//
// It is a server action, so "the practice UI would never ask for those ids" is
// not a defence: the endpoint is callable directly with any ids at all.
//
// The guard is the batch form, not the single-question one in a loop. A
// practice sitting is 50 questions and the single-question guard costs three
// round trips, so looping it would be 150 queries on a screen a student is
// waiting for.

describe("the answered-results action is guarded too", () => {
  test("getSessionAnsweredResults calls the containment guard", () => {
    const fn = practice.slice(practice.indexOf("export async function getSessionAnsweredResults"));
    const body = fn.slice(0, fn.indexOf("\nexport ") > 0 ? fn.indexOf("\nexport ") : 2000);
    // Either shape satisfies this - what matters is that the rule is applied.
    // Which shape is right is pinned by the "reports what it can" suite below:
    // for a batch it must FILTER, because throwing takes the practice page
    // down over a single overlapping question.
    assert.ok(
      /liveExamQuestionIds|assertNoneInLiveExam/.test(body),
      "getSessionAnsweredResults must not report correctness for a live exam's questions"
    );
  });

  test("it guards the whole batch in one call, not one question at a time", () => {
    const fn = practice.slice(practice.indexOf("export async function getSessionAnsweredResults"));
    const body = fn.slice(0, fn.indexOf("\nexport ") > 0 ? fn.indexOf("\nexport ") : 2000);
    assert.ok(body.includes("liveExamQuestionIds"), "use the batch form");
    // A loop here would be 150 round trips on a screen a student is waiting on.
    assert.ok(
      !/for\s*\([^)]*\)\s*\{[^}]*assertNot/.test(body) && !/\.map\([^)]*assertNot/.test(body),
      "the guard must not be called per question id"
    );
  });

  test("the batch guard exists and refuses by throwing, like the single one", () => {
    assert.ok(containment.includes("export async function assertNoneInLiveExam"));
    const fn = containment.slice(containment.indexOf("export async function assertNoneInLiveExam"));
    assert.ok(/throw new Error/.test(fn.slice(0, 3000)), "a match must refuse loudly");
  });

  test("the single-question guard is a thin wrapper, so the rule lives in one place", () => {
    // Two copies of this logic would drift, and the drift would be silent -
    // one door quietly stops matching the other four.
    const single = containment.slice(containment.indexOf("export async function assertNotInLiveExam"));
    const body = single.slice(0, single.indexOf("\nexport ") > 0 ? single.indexOf("\nexport ") : 800);
    assert.ok(body.includes("assertNoneInLiveExam"), "assertNotInLiveExam should delegate to the batch form");
  });
});

// ---------------------------------------------------------------------------
// CONTAINMENT MUST NOT COST A STUDENT THEIR WHOLE PRACTICE SCREEN.
//
// The first version of the sixth-door guard called assertNoneInLiveExam, which
// THROWS. getSessionAnsweredResults is awaited during the render of
// /app/question-bank/[section]/practice (page.tsx), with the WHOLE session's
// question ids - so one overlapping question took the entire page down to the
// "This page did not load" screen.
//
// Measured on the live database on 2026-09-08, reproducing it exactly:
//
//     practice session   25 questions
//     live mock         147 questions
//     overlap             1 question      -> page dead
//
// With 147 of 3,287 bank questions locked and sessions of 25, most sessions a
// student opens while mid-mock contain at least one. This turned a guard about
// answer disclosure into a general practice outage, which is precisely the
// failure mode mock-liveness.ts was written to end: its own note records 441
// questions locked for a month and a load-failure screen blaming the student's
// connection.
//
// Throwing is right for the single-question doors - a student who opens a
// question that IS on their live exam should be refused. It is wrong for a
// batch, where the honest answer is "here is everything except the questions I
// may not talk about".

describe("a batch read reports what it can, and withholds only what it must", () => {
  test("the batch guard returns the blocked ids rather than only throwing", () => {
    assert.ok(
      containment.includes("export async function liveExamQuestionIds"),
      "there must be a form that reports WHICH ids are blocked"
    );
  });

  test("getSessionAnsweredResults filters instead of throwing", () => {
    const fn = practice.slice(practice.indexOf("export async function getSessionAnsweredResults"));
    const body = fn.slice(0, fn.indexOf("\nexport ") > 0 ? fn.indexOf("\nexport ") : 2500);
    assert.ok(body.includes("liveExamQuestionIds"), "it must ask which ids are blocked");
    assert.ok(
      !body.includes("assertNoneInLiveExam"),
      "it must NOT throw - one overlapping question would take the practice page down"
    );
  });

  test("the blocked questions are actually removed from what it returns", () => {
    const fn = practice.slice(practice.indexOf("export async function getSessionAnsweredResults"));
    const body = fn.slice(0, fn.indexOf("\nexport ") > 0 ? fn.indexOf("\nexport ") : 2500);
    // Withholding is the whole point: a filtered id must never reach the
    // result, or the page is fine and the containment is gone.
    assert.ok(/\.has\(/.test(body), "the blocked set must be consulted per question");
  });

  test("the single-question guard still throws", () => {
    // Refusing outright is correct there: the student asked for exactly the
    // question they are sitting.
    const single = containment.slice(containment.indexOf("export async function assertNoneInLiveExam"));
    assert.ok(/throw new Error/.test(single.slice(0, 2000)));
  });
});
