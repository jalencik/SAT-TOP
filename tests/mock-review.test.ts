import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildReview,
  correctIn,
  parseFilter,
  rowsFor,
  skillsToPractice,
  verdictFor,
  type BuildReviewInput,
} from "@/lib/mock-review-grade";

// THE MOCK REVIEW, TESTED WITH REAL INPUTS.
//
// The grading rules live in a pure module precisely so they can be run here on
// rows shaped exactly like the database's, rather than checked by searching the
// source for the right words. The source-text assertions at the bottom are only
// for the two things a unit test cannot reach: which module is allowed to hold
// the answer key, and what the pages hand to the browser.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// A small mock in the database's own shapes: two R&W modules of three
// questions, two Math modules of two. Module 2 exists in two variants, as it
// does for real, and only one of each pair is ever a row of the session.
function fixture(overrides: Partial<BuildReviewInput> = {}): BuildReviewInput {
  return {
    sessionModules: [
      { seq: 1, mock_module_id: "rw1", submitted_at: "2026-09-01T10:00:00Z", raw_score: 2, ended_by: "student" },
      { seq: 2, mock_module_id: "rw2h", submitted_at: "2026-09-01T10:40:00Z", raw_score: 1, ended_by: "timeout" },
      { seq: 3, mock_module_id: "m1", submitted_at: "2026-09-01T11:20:00Z", raw_score: 1, ended_by: "student" },
      { seq: 4, mock_module_id: "m2e", submitted_at: "2026-09-01T12:00:00Z", raw_score: 2, ended_by: "student" },
    ],
    moduleDefs: [
      { id: "rw1", section: "rw", module_no: 1, question_count: 3 },
      { id: "rw2h", section: "rw", module_no: 2, question_count: 3 },
      { id: "rw2e", section: "rw", module_no: 2, question_count: 3 },
      { id: "m1", section: "math", module_no: 1, question_count: 2 },
      { id: "m2e", section: "math", module_no: 2, question_count: 2 },
      { id: "m2h", section: "math", module_no: 2, question_count: 2 },
    ],
    // Positions are deliberately given out of order and with a gap: the review
    // must sort by position, and number 1..n regardless of gaps.
    moduleQuestions: [
      { mock_module_id: "rw1", position: 3, question_id: "r3" },
      { mock_module_id: "rw1", position: 1, question_id: "r1" },
      { mock_module_id: "rw1", position: 2, question_id: "r2" },
      { mock_module_id: "rw2h", position: 1, question_id: "r4" },
      { mock_module_id: "rw2h", position: 2, question_id: "r5" },
      { mock_module_id: "rw2h", position: 5, question_id: "r6" },
      // The variant routing did NOT pick. Its question must never appear.
      { mock_module_id: "rw2e", position: 1, question_id: "NEVER_SEEN" },
      { mock_module_id: "m1", position: 1, question_id: "q1" },
      { mock_module_id: "m1", position: 2, question_id: "q2" },
      { mock_module_id: "m2e", position: 1, question_id: "q3" },
      { mock_module_id: "m2e", position: 2, question_id: "q4" },
    ],
    answers: [
      { question_id: "r1", choice: "A", marked_for_review: false },
      { question_id: "r2", choice: "c", marked_for_review: true }, // lower-case, still correct
      { question_id: "r3", choice: "B", marked_for_review: false }, // wrong
      { question_id: "r4", choice: "D", marked_for_review: false },
      { question_id: "r5", choice: "   ", marked_for_review: false }, // whitespace is blank
      // r6 has no row at all: omitted
      { question_id: "q1", choice: "3/4", marked_for_review: false }, // grid-in, key is 0.75
      { question_id: "q2", choice: "7", marked_for_review: false }, // wrong
      { question_id: "q3", choice: "1,000", marked_for_review: false }, // key 1000
      { question_id: "q4", choice: ".25", marked_for_review: false }, // key "0.25 or 1/4"
    ],
    keys: [
      { id: "r1", question_type: "mcq", correct_answer: "A", domain: "Craft and Structure", skill: "Words in Context", difficulty: "E" },
      { id: "r2", question_type: "mcq", correct_answer: "C", domain: "Information and Ideas", skill: "Inferences", difficulty: "M" },
      { id: "r3", question_type: "mcq", correct_answer: "D", domain: "Craft and Structure", skill: "Text Structure", difficulty: "H" },
      { id: "r4", question_type: "mcq", correct_answer: "D", domain: "Standard English Conventions", skill: "Boundaries", difficulty: "m" },
      { id: "r5", question_type: "mcq", correct_answer: "B", domain: "Expression of Ideas", skill: "Transitions", difficulty: "E" },
      { id: "r6", question_type: "mcq", correct_answer: "A", domain: "Expression of Ideas", skill: "Transitions", difficulty: "X" },
      { id: "NEVER_SEEN", question_type: "mcq", correct_answer: "A", domain: "Craft and Structure", skill: "x", difficulty: "E" },
      { id: "q1", question_type: "spr", correct_answer: "0.75", domain: "Algebra", skill: "Linear equations", difficulty: "E" },
      { id: "q2", question_type: "spr", correct_answer: "9", domain: "Advanced Math", skill: "Nonlinear", difficulty: "H" },
      { id: "q3", question_type: "spr", correct_answer: "1000", domain: "Problem-Solving and Data Analysis", skill: "Ratios", difficulty: "M" },
      { id: "q4", question_type: "spr", correct_answer: "0.25 or 1/4", domain: "Geometry and Trigonometry", skill: "Area", difficulty: "M" },
    ],
    liveQuestionIds: new Set(),
    ...overrides,
  };
}

describe("a review lists exactly what the student sat, in the order they sat it", () => {
  test("four modules in seq order, questions in position order, numbered 1..n per module", () => {
    const r = buildReview(fixture());
    assert.deepEqual(
      r.modules.map((m) => [m.seq, m.section, m.moduleNo]),
      [
        [1, "rw", 1],
        [2, "rw", 2],
        [3, "math", 1],
        [4, "math", 2],
      ],
    );
    assert.deepEqual(r.modules[0].rows.map((x) => x.questionId), ["r1", "r2", "r3"]);
    // position 5 after a gap is still question 3 of its module
    assert.deepEqual(r.modules[1].rows.map((x) => x.numberInModule), [1, 2, 3]);
  });

  test("the global index runs 1..n across the whole attempt with no gaps or repeats", () => {
    const r = buildReview(fixture());
    assert.deepEqual(r.rows.map((x) => x.index), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  test("the Module 2 variant routing did not choose is never shown", () => {
    const r = buildReview(fixture());
    assert.ok(!r.rows.some((x) => x.questionId === "NEVER_SEEN"));
  });

  test("a queued module that was never sat is not reviewable", () => {
    const f = fixture();
    f.sessionModules[3] = { ...f.sessionModules[3], submitted_at: null, raw_score: null, ended_by: null };
    const r = buildReview(f);
    assert.equal(r.modules.length, 3);
    assert.ok(!r.rows.some((x) => x.questionId === "q3" || x.questionId === "q4"));
    assert.equal(r.endedEarly, true);
  });
});

describe("verdicts come from the same grader the score uses", () => {
  test("grid-ins are graded numerically, not as strings", () => {
    assert.equal(verdictFor("spr", "3/4", "0.75"), "correct");
    assert.equal(verdictFor("spr", "1,000", "1000"), "correct");
    assert.equal(verdictFor("spr", ".25", "0.25 or 1/4"), "correct");
    assert.equal(verdictFor("spr", "7", "9"), "incorrect");
  });

  test("a multiple-choice letter is graded case-insensitively", () => {
    assert.equal(verdictFor("mcq", "c", "C"), "correct");
    assert.equal(verdictFor("mcq", "B", "D"), "incorrect");
  });

  test("blank, whitespace and a missing row are all omitted, never 'incorrect'", () => {
    const r = buildReview(fixture());
    const byId = new Map(r.rows.map((x) => [x.questionId, x]));
    assert.equal(byId.get("r5")?.verdict, "omitted");
    assert.equal(byId.get("r5")?.yourAnswer, null);
    assert.equal(byId.get("r6")?.verdict, "omitted");
  });

  test("every scored module's correct rows reproduce its stored raw_score", () => {
    const r = buildReview(fixture());
    for (const m of r.modules) {
      assert.equal(correctIn(m), m.rawScore, `module ${m.seq} disagrees with its own raw score`);
    }
  });

  test("the counts behind each filter add up", () => {
    const r = buildReview(fixture());
    // Wrong: r3 (B, key D) and q2 (7, key 9). Omitted: r5 (whitespace), r6 (no row).
    assert.deepEqual(r.counts, { all: 10, incorrect: 2, omitted: 2 });
    assert.equal(rowsFor(r.rows, "incorrect").length, 2);
    assert.ok(rowsFor(r.rows, "incorrect").every((x) => x.verdict === "incorrect"));
    assert.equal(rowsFor(r.rows, "omitted").length, 2);
  });
});

describe("an attempt ended by the three-strike rule", () => {
  const ejected = (): BuildReviewInput => {
    const f = fixture();
    f.sessionModules = [
      f.sessionModules[0],
      { seq: 2, mock_module_id: "rw2h", submitted_at: "2026-09-01T10:40:00Z", raw_score: 0, ended_by: "violation" },
    ];
    return f;
  };

  test("its voided module shows the student's real picks, graded, so they can still learn from them", () => {
    const r = buildReview(ejected());
    const voided = r.modules.find((m) => m.seq === 2)!;
    assert.equal(voided.voided, true);
    assert.equal(voided.rawScore, 0);
    assert.equal(voided.rows.find((x) => x.questionId === "r4")?.verdict, "correct");
  });

  test("but nothing that speaks for the SCORE counts it", () => {
    const r = buildReview(ejected());
    const domains = new Set(r.domains.map((d) => d.domain));
    // r4 (Standard English Conventions) and r5/r6 (Expression of Ideas) live
    // only in the voided module
    assert.ok(!domains.has("Standard English Conventions"));
    assert.ok(!domains.has("Expression of Ideas"));
  });

  test("it is reported as ended early, never as finished", () => {
    const r = buildReview(ejected());
    assert.equal(r.endedEarly, true);
    assert.equal(r.voidedCount, 1);
  });
});

describe("a question that is also on an exam the student is sitting right now", () => {
  test("has its answer and verdict withheld, while the rest of the review still works", () => {
    const r = buildReview(fixture({ liveQuestionIds: new Set(["r1", "r2"]) }));
    const byId = new Map(r.rows.map((x) => [x.questionId, x]));
    assert.equal(byId.get("r1")?.withheld, true);
    assert.equal(byId.get("r1")?.correctAnswer, null);
    assert.equal(byId.get("r1")?.verdict, null);
    assert.equal(byId.get("r3")?.withheld, false);
    assert.equal(byId.get("r3")?.correctAnswer, "D");
    assert.equal(r.withheldCount, 2);
  });

  test("and is left out of every tally, so a count cannot give it away either", () => {
    const r = buildReview(fixture({ liveQuestionIds: new Set(["r1"]) }));
    const craft = r.domains.find((d) => d.domain === "Craft and Structure")!;
    // r1 and r3 are both Craft and Structure; only r3 remains, and it was wrong
    assert.deepEqual([craft.correct, craft.total], [0, 1]);
  });
});

describe("Knowledge and Skills", () => {
  test("is listed in College Board's own domain order, Reading and Writing first", () => {
    const r = buildReview(fixture());
    assert.deepEqual(
      r.domains.map((d) => d.domain),
      [
        "Information and Ideas",
        "Craft and Structure",
        "Expression of Ideas",
        "Standard English Conventions",
        "Algebra",
        "Advanced Math",
        "Problem-Solving and Data Analysis",
        "Geometry and Trigonometry",
      ],
    );
  });

  test("an unrecognised difficulty label is dropped rather than shown as a chip", () => {
    const r = buildReview(fixture());
    assert.equal(r.rows.find((x) => x.questionId === "r6")?.difficulty, null);
    assert.equal(r.rows.find((x) => x.questionId === "r4")?.difficulty, "M");
  });
});

describe("the skills to practice next", () => {
  // Built the way the results are, from the fixture's own rows. It misses r3
  // (Text Structure) and q2 (Nonlinear), and leaves out r5 and r6 (Transitions).
  const skills = (overrides: Partial<BuildReviewInput> = {}, limit?: number) =>
    skillsToPractice(buildReview(fixture(overrides)).modules, limit);
  // The same exam, with every question's skill named here.
  const withSkills = (named: Record<string, string | null>) =>
    fixture().keys.map((k) => ({ ...k, skill: named[k.id] ?? null }));

  test("the skill that cost the most questions comes first, and a skipped question was missed", () => {
    assert.deepEqual(skills(), [
      { section: "rw", skill: "Transitions", missed: 2, total: 2 },
      { section: "math", skill: "Nonlinear", missed: 1, total: 1 },
      { section: "rw", skill: "Text Structure", missed: 1, total: 1 },
    ]);
  });

  test("it goes by how many were missed, not by the share", () => {
    // Boundaries: 2 missed of 4. Inferences: 1 missed of 1, which is 100%.
    const keys = withSkills({ r1: "Boundaries", r2: "Boundaries", r3: "Boundaries", r5: "Boundaries", r6: "Inferences" });
    assert.deepEqual(
      skills({ keys }).map((s) => [s.skill, s.missed, s.total]),
      [
        ["Boundaries", 2, 4],
        ["Inferences", 1, 1],
      ],
    );
  });

  test("equal misses: the skill asked fewer times first, then the alphabet", () => {
    // Zeta 1 of 1; Alpha 1 of 2 (r1 was right); Beta 1 of 2 (r2 was right).
    const keys = withSkills({ r3: "Zeta", r1: "Beta", r5: "Beta", r2: "Alpha", r6: "Alpha" });
    assert.deepEqual(
      skills({ keys }).map((s) => [s.skill, s.missed, s.total]),
      [
        ["Zeta", 1, 1],
        ["Alpha", 1, 2],
        ["Beta", 1, 2],
      ],
    );
  });

  test("a module ended by focus mode is left out", () => {
    const sessionModules = fixture().sessionModules.map((m) =>
      m.mock_module_id === "rw2h" ? { ...m, raw_score: 0, ended_by: "violation" as const } : m,
    );
    assert.deepEqual(skills({ sessionModules }).map((s) => s.skill), ["Nonlinear", "Text Structure"]);
  });

  test("a question whose answer is withheld is left out of both numbers", () => {
    // r5 is on an exam the student is sitting now: only r6 is left of the two.
    const found = skills({ liveQuestionIds: new Set(["r5"]) }).find((s) => s.skill === "Transitions");
    assert.deepEqual(found, { section: "rw", skill: "Transitions", missed: 1, total: 1 });
    assert.ok(!skills({ liveQuestionIds: new Set(["r5", "r6"]) }).some((s) => s.skill === "Transitions"));
  });

  test("three at the most, unless the caller asks for fewer", () => {
    // Four skills missed once each.
    const keys = withSkills({ r3: "A", r5: "B", r6: "C", q2: "D" });
    assert.deepEqual(skills({ keys }).map((s) => s.skill), ["A", "B", "C"]);
    assert.deepEqual(skills({ keys }, 1).map((s) => s.skill), ["A"]);
  });

  test("one name in both sections is two skills, and a question with no skill is none", () => {
    const keys = withSkills({ r3: "Inferences", q2: "Inferences" });
    assert.deepEqual(
      skills({ keys })
        .map((s) => [s.section, s.missed])
        .sort(),
      [
        ["math", 1],
        ["rw", 1],
      ],
    );
  });

  test("an attempt with nothing missed gives an empty list", () => {
    const answers = fixture().keys.map((k) => ({
      question_id: k.id,
      choice: k.correct_answer.split(" or ")[0],
      marked_for_review: false,
    }));
    assert.equal(buildReview(fixture({ answers })).counts.incorrect, 0);
    assert.deepEqual(skills({ answers }), []);
    assert.deepEqual(skillsToPractice([]), []);
  });
});

describe("the filter in the address bar is read, not trusted", () => {
  test("only the three known values are honoured", () => {
    assert.equal(parseFilter("incorrect"), "incorrect");
    assert.equal(parseFilter("omitted"), "omitted");
    assert.equal(parseFilter("all"), "all");
    assert.equal(parseFilter("<script>"), "all");
    assert.equal(parseFilter(["incorrect"]), "all");
    assert.equal(parseFilter(undefined), "all");
  });
});

// ---------------------------------------------------------------------------
// What a unit test cannot reach
// ---------------------------------------------------------------------------

describe("where the answer key is allowed to live", () => {
  const LOADER = "src/lib/mock-review.ts";

  test("the loader is server-only and NOT a 'use server' module", () => {
    // In a "use server" file every exported function is a public POST endpoint.
    // One that returns correct_answer and rationale_html for whatever session id
    // it is handed would be an answer key with a single user-id check in front
    // of it. A server-only module is callable from a page and from nothing else.
    const src = read(LOADER);
    assert.match(src, /^import "server-only";/m);
    assert.doesNotMatch(src, /^["']use server["'];?/m);
  });

  test("it gates on the exam's own state before reading any answer key", () => {
    const src = stripComments(read(LOADER));
    const gate = src.indexOf("getExamState(");
    const key = src.indexOf("correct_answer");
    assert.ok(gate !== -1, "the loader no longer asks getExamState whose attempt this is");
    assert.ok(key !== -1 && gate < key, "the answer key is read before ownership and state are settled");
    assert.match(src, /phase\s*!==\s*"complete"/, "an unfinished attempt is not turned away");
  });

  test("it withholds anything that is on a live exam", () => {
    assert.match(stripComments(read(LOADER)), /liveExamQuestionIds\(/);
  });

  test("every read of the session is filtered by the signed-in student", () => {
    const src = stripComments(read(LOADER));
    assert.match(src, /getCurrentUserId\(\)/);
    assert.match(src, /\.from\("mock_sessions"\)[\s\S]{0,200}\.eq\("user_id", userId\)/);
  });
});

// ONE TOP-LEVEL FUNCTION OF THE LOADER, read as text.
//
// The gate tests above ask whether the right words appear in the right order
// across the whole FILE. Once the question page got a road of its own to the
// answer key, file order stopped proving anything about that road: a
// getExamState( in getMockReview, higher up, satisfies "gate before key" for
// a function that never calls it. So these read one function at a time. A
// top-level declaration starts at column 0 in this codebase, which is where
// one body ends.
function topLevelFunction(src: string, name: string): string {
  const start = src.search(new RegExp(`^(?:export )?(?:async )?function ${name}\\(`, "m"));
  assert.ok(start !== -1, `${name} is gone or renamed`);
  const rest = src.slice(start + 1);
  const next = rest.search(/^(?:export |async function |function |const |type )/m);
  return next === -1 ? src.slice(start) : src.slice(start, start + 1 + next);
}

// The braced block a statement opens: from the first "{" at or after `from`
// to the brace that closes it.
function blockAfter(src: string, from: number): string {
  const open = src.indexOf("{", from);
  assert.ok(open !== -1, "no block after the gate");
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error("unbalanced block after the gate");
}

describe("the question page's own road to the answer key", () => {
  // Previous / Next used to rebuild the WHOLE review - getExamState and all,
  // nine database round trips one after another - for every tap. A finished
  // attempt cannot change any more, so the question page now takes a short
  // road: one read that proves the attempt is this student's and finished,
  // then the grading reads, then the question. These pin that the short road
  // still has every gate the long one has.
  const LOADER = "src/lib/mock-review.ts";
  const src = () => stripComments(read(LOADER));

  test("its first read is the session, filtered by the signed-in student, with the module rows in the same read", () => {
    const body = topLevelFunction(src(), "getMockReviewQuestion");
    const at = body.indexOf(".from(");
    assert.ok(at !== -1, "the question page reads nothing of its own any more");
    const first = body.slice(at, at + 300);
    assert.match(first, /^\.from\("mock_sessions"\)/, "something is read before the student's ownership of the attempt is proved");
    assert.match(first, /\.eq\("user_id", userId\)/, "the session read is not filtered by the signed-in student (CLAUDE.md rule 3)");
    // mock_session_modules carries no user_id. Embedded here it can only be
    // reached through the session row the filter above has already proved -
    // and it saves the separate round trip a second read would cost per tap.
    assert.match(first, /mock_session_modules\(/, "the module rows are no longer read with the session - a second round trip on every tap");
  });

  test("an attempt whose row still says in_progress is reconciled through getExamState, and only that one", () => {
    const body = topLevelFunction(src(), "getMockReviewQuestion");
    const gate = body.search(/\.status\s*===\s*"in_progress"/);
    assert.ok(gate !== -1, "the question page no longer asks whether the attempt is finished");
    const branch = blockAfter(body, gate);
    // The last module may have run out of time while the student was away:
    // only reconcile (inside getExamState, inside getMockReview) can say
    // whether the attempt is really still running.
    assert.match(branch, /\bgetMockReview\(/, "an attempt that looks unfinished is graded without being reconciled first");
    const outside = body.replace(branch, "");
    assert.doesNotMatch(outside, /\bgetMockReview\(/, "a finished attempt rebuilds the whole review on every Previous/Next tap again");
    assert.doesNotMatch(body, /\bgetExamState\(/, "a finished attempt pays for getExamState on every tap again");
  });

  test("the answer key is read in one place, and every road to it passes a gate first", () => {
    const s = src();
    assert.equal((s.match(/correct_answer/g) ?? []).length, 1, "the answer key is read in more than one place - two reads drift apart");
    assert.match(topLevelFunction(s, "gradeFinishedAttempt"), /correct_answer/);

    const gates: Record<string, RegExp> = {
      getMockReview: /phase\s*!==\s*"complete"/,
      getMockReviewQuestion: /\.status\s*===\s*"in_progress"/,
    };
    for (const [name, gate] of Object.entries(gates)) {
      const body = topLevelFunction(s, name);
      const call = body.indexOf("gradeFinishedAttempt(");
      assert.ok(call !== -1, `${name} no longer grades through the one shared reader`);
      const at = body.search(gate);
      assert.ok(at !== -1 && at < call, `${name} reaches the answer key before it has settled that the attempt is finished`);
    }
    // The declaration and those two calls - nothing else may reach it.
    assert.equal((s.match(/\bgradeFinishedAttempt\(/g) ?? []).length, 3, "something new calls the answer-key reader");
  });
});

describe("what the review pages hand to the browser", () => {
  const LIST = "src/app/app/mocks/[sessionId]/review/(table)/page.tsx";
  const ONE = "src/app/app/mocks/[sessionId]/review/[n]/page.tsx";

  test("the student's own answer is printed as text, never injected as HTML", () => {
    for (const file of [LIST, ONE]) {
      const src = stripComments(read(file));
      assert.doesNotMatch(src, /__html:\s*[a-zA-Z.]*yourAnswer/, `${file} injects the stored answer as HTML`);
    }
  });

  test("the list page ships no question HTML at all", () => {
    // 98 questions of passages, stems and rationales, some with inline SVG, is
    // several hundred kilobytes on Uzbek mobile data. The table needs none of
    // it; each question's HTML travels only when that question is opened.
    const src = stripComments(read(LIST));
    assert.doesNotMatch(src, /stimulus_html|stem_html|rationale_html|dangerouslySetInnerHTML/);
  });

  test("an unfinished attempt is sent back to the exam, not reviewed", () => {
    for (const file of [LIST, ONE]) {
      assert.match(stripComments(read(file)), /in_progress[\s\S]{0,200}redirect\(/, `${file} does not turn an unfinished attempt away`);
    }
  });
});
