import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import { SAT_TOP_PROVENANCE } from "@/lib/paper-explanations";

// HOW A SAT TOP EXPLANATION GETS FROM THE TABLE TO THE SCREEN.
//
// tests/paper-explanations.test.ts pins the RULES of the layer - who wrote a
// row, that the badge cannot end up over the source paper's words, that nothing
// in the generation path can touch past_paper_questions. It could not pin any
// of this, because until now nothing supplied the renderer at all: the block in
// PaperSectionView.tsx was dark, because the only thing that draws it is
// `question.satTop`, and no code path ever set it.
//
// So this file pins the WIRING, and three properties of it that a student pays
// for directly:
//
//   1. ONE round trip. The section screen was cut from seven serial Supabase
//      calls to three layers earlier today (tests/student-route-reads.test.ts
//      guards that). This read depends on nothing but the question ids, so it
//      belongs in the layer that already holds them - never in a fourth.
//   2. ABSENT IS THE NORMAL CASE. The table holds no rows yet, and every
//      question without one has to render exactly as it did before: the source
//      paper's text alone, no empty box, no placeholder, no shifted layout.
//   3. NOTHING WITHOUT sat_top_ PROVENANCE REACHES THE BADGE. The table's check
//      constraint says so in SQL; the reader says so again in TypeScript, and
//      the function that says it is EXECUTED below rather than merely matched.
//
// Page and client modules cannot be imported under --conditions=react-server,
// so the rest is asserted against source text - the technique
// tests/student-route-reads.test.ts and tests/paper-explanations.test.ts use.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true on this repo: git hands the same file back as LF in one
// checkout and CRLF in the next, and every assertion below is on source text.
// Normalising on the way in is the only reason these pass in both.
const read = (p: string): string =>
  readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

// A file's own comments legitimately discuss the thing a test forbids, so
// assertions about what the code DOES run against the source without them.
const stripComments = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const count = (src: string, needle: string): number => src.split(needle).length - 1;

const LIB = "src/lib/past-papers.ts";
const PAGE = "src/app/app/past-papers/[sectionId]/page.tsx";
const RUNNER = "src/components/practice/PastPaperRunner.tsx";
const VIEW = "src/components/practice/PaperSectionView.tsx";

// A named function's body, sliced by BALANCING BRACES rather than by looking
// for a closing brace in column 1. The parameter list is stepped over first by
// balancing parentheses, because these functions take object types whose own
// braces would otherwise be mistaken for the start of the body.
function functionBody(source: string, decl: string): string {
  const start = source.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is gone or renamed`);
  let i = source.indexOf("(", start);
  let parens = 0;
  for (; i < source.length; i++) {
    if (source[i] === "(") parens += 1;
    else if (source[i] === ")") {
      parens -= 1;
      if (parens === 0) break;
    }
  }
  const open = source.indexOf("{", i);
  assert.notEqual(open, -1, `${decl} has no body`);
  let depth = 0;
  for (let j = open; j < source.length; j++) {
    if (source[j] === "{") depth += 1;
    else if (source[j] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open, j + 1);
    }
  }
  assert.fail(`could not find the end of ${decl}`);
}

// Lifts a module-scope function out of a file that cannot be imported and
// returns it as a real, callable function. Works only while the function keeps
// every type annotation in its SIGNATURE and none in its body, and closes over
// nothing - which is exactly why it is written that way.
function liftFunction(source: string, name: string): (arg: unknown) => unknown {
  const decl = `function ${name}(`;
  const start = source.indexOf(decl);
  assert.notEqual(start, -1, `${name} is gone or renamed`);
  let i = start + decl.length - 1;
  let parens = 0;
  let paramsEnd = -1;
  for (; i < source.length; i++) {
    if (source[i] === "(") parens += 1;
    else if (source[i] === ")") {
      parens -= 1;
      if (parens === 0) {
        paramsEnd = i;
        break;
      }
    }
  }
  assert.notEqual(paramsEnd, -1, `${name} has no parameter list`);
  const argName = source.slice(start + decl.length, paramsEnd).split(":")[0].trim();
  const body = functionBody(source, decl);
  return new Function(argName, body.slice(1, -1)) as (arg: unknown) => unknown;
}

// ---------------------------------------------------------------------------
// 1. ONE READ, FOR THE WHOLE SECTION
// ---------------------------------------------------------------------------

describe("the reader", () => {
  const lib = stripComments(read(LIB));
  const reader = () => functionBody(lib, "export async function getSectionSatTopExplanations(");

  test("it exists, and it takes the question ids rather than one question", () => {
    assert.match(
      lib,
      /export async function getSectionSatTopExplanations\(\s*questionIds: string\[\]/,
      "the section's SAT TOP explanations must be read for the whole section at once"
    );
  });

  test("it is ONE query, not one per question", () => {
    const body = reader();
    assert.equal(count(body, ".from("), 1, "the reader talks to more than one table");
    // THE VIEW, NOT THE TABLE, AND THAT IS THE POINT.
    //
    // past_paper_explanations_publishable is `pipeline = 'v1' OR confidence =
    // 'green'`. The three-role pipeline marks an explanation yellow when a
    // reviewer objection could not be settled and red when the solver's own
    // answer disagreed with the stored key - both are kept deliberately, as the
    // record of something that needs a human, and neither may ever reach a
    // student. Reading the raw table would put that guarantee back in the hands
    // of whoever writes the next query, which is exactly where it must not sit.
    assert.ok(
      body.includes('.from("past_paper_explanations_publishable")'),
      "the student path must read the publishable view"
    );
    assert.ok(
      !body.includes('.from("past_paper_explanations")'),
      "reading the raw table would let a yellow or red explanation reach a student"
    );
    assert.ok(body.includes('.in("question_id"'), "the whole section's ids go in one `in` filter");
    assert.equal(
      count(body, '.eq("question_id"'),
      0,
      "a per-question `eq` is a round trip per question - that is the defect this exists to avoid"
    );
    assert.equal(count(body, "await supabase"), 1, "more than one awaited query is more than one round trip");
  });

  test("it never writes anything - this whole surface is read-only", () => {
    const body = reader();
    for (const verb of ["insert(", "upsert(", "update(", "delete("]) {
      assert.equal(count(body, verb), 0, `the reader calls .${verb} - it may only ever read`);
    }
  });

  test("an empty section costs no query at all", () => {
    assert.match(
      reader(),
      /if \(questionIds\.length === 0\) return new Map\(\);/,
      "a section with no questions must not send an empty `in` filter to Postgres"
    );
  });
});

// ---------------------------------------------------------------------------
// 2. IT IS NOT USER DATA, AND IT MUST NOT DISTURB THE READ THAT IS
// ---------------------------------------------------------------------------

describe("the one user-scoped read on this route is left exactly as it was", () => {
  const lib = stripComments(read(LIB));

  test("getSectionAttempts still filters by the signed-in student's id", () => {
    const body = functionBody(lib, "export async function getSectionAttempts(");
    assert.match(body, /const userId = await getCurrentUserId\(\);/, "the attempts read no longer resolves the user");
    assert.match(body, /\.eq\("user_id", userId\)/, "CLAUDE.md #3: every read of user data filters by the user's id");
  });

  test("the SAT TOP read is not user data and does not pretend to be", () => {
    // A SAT TOP explanation belongs to a QUESTION, not to a student - the same
    // row is shown to everybody, exactly as the source paper's own explanation
    // is. Filtering it by user id would not make it safer; it would make it
    // return nothing.
    const body = functionBody(lib, "export async function getSectionSatTopExplanations(");
    assert.equal(count(body, "getCurrentUserId"), 0);
    assert.equal(count(body, "user_id"), 0);
  });
});

// ---------------------------------------------------------------------------
// 3. NOTHING WITHOUT sat_top_ PROVENANCE REACHES THE BADGE  (executed, not matched)
// ---------------------------------------------------------------------------

describe("a row only becomes an explanation if it says SAT TOP wrote it", () => {
  const lib = read(LIB);
  const toExplanation = liftFunction(lib, "satTopRowToExplanation") as (
    row: Record<string, unknown>
  ) => { provenance: string; summaryHtml: string; choices: unknown[]; crossReferenceHtml: string | null } | null;

  const row = (over: Record<string, unknown> = {}) => ({
    question_id: "2017-01-usa-reading-p1-001",
    provenance: "sat_top_ai_draft",
    summary_html: "<p>Because the passage says so in its own words.</p>",
    choices: [{ label: "A", isCorrect: true, reasonHtml: "<p>It matches.</p>" }],
    cross_reference_html: null,
    ...over,
  });

  test("every provenance SAT TOP is allowed to claim passes", () => {
    for (const provenance of SAT_TOP_PROVENANCE) {
      assert.notEqual(toExplanation(row({ provenance })), null, `${provenance} was refused`);
    }
  });

  test("a row claiming to be the source paper's is dropped, not badged", () => {
    // The table's check constraint makes this row impossible to store. This is
    // the second lock, on the way out: a badge saying "SAT TOP wrote this" over
    // words SAT TOP did not write is the one failure this whole layer exists to
    // prevent, and one enforcement is a habit.
    for (const provenance of ["official", "college_board", "source_paper", "", "SAT_TOP_ai_draft"]) {
      assert.equal(
        toExplanation(row({ provenance })),
        null,
        `a row claiming provenance "${provenance}" reached the SAT TOP badge`
      );
    }
  });

  test("a row naming no question is dropped", () => {
    assert.equal(toExplanation(row({ question_id: "" })), null);
  });

  test("the shape it returns is the shape the renderer takes", () => {
    const mapped = toExplanation(row())!;
    // lessonHtml is "What the SAT is testing" - the one transferable line a
    // student can use on the NEXT question of this type. It is optional: most
    // stored rows predate it, and the renderer draws nothing when it is null.
    assert.deepEqual(Object.keys(mapped).sort(), [
      "choices",
      "crossReferenceHtml",
      "lessonHtml",
      "provenance",
      "questionId",
      "summaryHtml",
    ]);
  });

  test("the empty columns come back as the renderer's own empties, never null", () => {
    // summaryHtml is rendered behind `explanation.summaryHtml ?`, choices behind
    // `.length > 0`. A null where the renderer expects a string or an array is
    // a thrown error inside a student's explanation panel.
    const mapped = toExplanation(row({ summary_html: null, choices: null, cross_reference_html: null }))!;
    assert.equal(mapped.summaryHtml, "");
    assert.deepEqual(mapped.choices, []);
    assert.equal(mapped.crossReferenceHtml, null);
  });

  test("a choices column that is not an array does not reach the renderer as one", () => {
    for (const choices of [null, undefined, "[]", 3, { label: "A" }]) {
      assert.deepEqual(toExplanation(row({ choices }))!.choices, []);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. IT IS READ IN THE LAYER THAT ALREADY HAS THE QUESTION IDS
// ---------------------------------------------------------------------------

describe("the section page adds no round trip", () => {
  const page = stripComments(read(PAGE));

  test("the page reads the SAT TOP layer", () => {
    assert.ok(page.includes("getSectionSatTopExplanations("), "nothing supplies the renderer");
  });

  test("it is still two layers of reads, not three", () => {
    // tests/student-route-reads.test.ts pins the same number from the other
    // side. Repeated here because THIS is the change that would have added a
    // third: a read that waits for the questions and then waits again.
    assert.equal(count(page, "await Promise.all("), 2, "the page grew a third layer of reads");
    assert.equal(count(page, "await getSection"), 0, "a section read went back to waiting on its own");
  });

  test("the SAT TOP read starts with the rest of layer 2, not after it", () => {
    const started = page.indexOf("getSectionSatTopExplanations(");
    const layerTwo = page.indexOf("await Promise.all(", page.indexOf("await Promise.all(") + 1);
    assert.notEqual(layerTwo, -1, "the second layer is gone");
    assert.ok(
      started < layerTwo,
      "the SAT TOP read is fired after layer 2 resolves, which is a fourth round trip"
    );
  });

  test("the 404 guards still run before any of it", () => {
    // The same rule ROLE-05 pins for the admin overview: a guard must not race
    // the reads it gates. getSectionAttempts is the user-scoped read here and
    // it sits behind these; the SAT TOP read joins it, behind them too.
    const guard = page.indexOf("if (!section) notFound();");
    assert.notEqual(guard, -1, "the missing-section guard is gone");
    assert.ok(guard < page.indexOf("getSectionAttempts("), "the student's own attempts race the guard");
    assert.ok(guard < page.indexOf("getSectionSatTopExplanations("), "the SAT TOP read races the guard");
  });

  test("it is handed to the runner", () => {
    assert.match(page, /satTopExplanations=\{/, "the runner is never given what the page read");
  });
});

// ---------------------------------------------------------------------------
// 5. ABSENT RENDERS EXACTLY AS IT DID BEFORE
// ---------------------------------------------------------------------------

describe("a question with no SAT TOP row renders exactly as it always did", () => {
  const runner = stripComments(read(RUNNER));
  const view = stripComments(read(VIEW));

  test("the runner defaults the whole map to empty - today every section is", () => {
    // The table holds zero rows. An undefined prop must be an ordinary empty
    // map, not a crash on the screen a student sits on for 65 minutes.
    assert.match(runner, /satTopExplanations = \{\}/, "the prop has no empty default");
  });

  test("a question with no row gets null, never undefined and never a stand-in", () => {
    assert.match(
      runner,
      /satTop: satTopExplanations\[q\.id\] \?\? null,/,
      "the slot must resolve a missing row to null"
    );
    assert.equal(count(runner, "satTop:"), 1, "more than one place sets the slot's SAT TOP row");
  });

  test("the slots are still rebuilt only when something they show changes", () => {
    // The slots memo exists because a math section is 58 questions mounted at
    // once and the grid-in draft lives in this component's state. A new prop
    // that is not in the dependency list is a stale card; a new prop that
    // changes identity every render is 58 objects per keystroke again.
    const memo = runner.slice(runner.indexOf("const slots = useMemo("));
    const deps = memo.slice(memo.indexOf("[group, states"));
    assert.match(deps, /satTopExplanations/, "the slots memo does not depend on the SAT TOP rows it renders");
  });

  test("the renderer draws NOTHING at all when there is no row", () => {
    // The proof that absent still costs nothing: inside PaperExplanation,
    // `satTop` is named in exactly one expression, that expression is a ternary
    // whose empty branch is `null`, and EVERYTHING it can draw is inside it -
    // the block and, now, the button that opens the block. A question with no
    // row gets no box, no placeholder, no heading, no disabled trigger and
    // nothing to shift the layout.
    //
    // WHY THIS TEST CHANGED SHAPE. The guarded expression used to be the last
    // thing in the component and this asserted that nothing at all followed
    // it. The owner then asked for a control "at the end of the explanation"
    // that closes the whole thing, so exactly one element follows it now - and
    // that it is that one and nothing else is what is pinned here.
    // tests/paper-explanation-disclosure.test.ts covers the two doors.
    const official = functionBody(view, "function PaperExplanation(");
    const guardAt = official.indexOf("{question.satTop ? (");
    assert.notEqual(guardAt, -1, "the SAT TOP block is no longer a single guarded expression");
    assert.equal(count(official, "question.satTop"), 2, "satTop is named somewhere else in the official block");

    // The guard's own end, by balancing braces from its own `{` - the trigger
    // it now wraps carries ternaries of its own, so the first `) : null}` after
    // it belongs to one of those rather than to the guard.
    let depth = 0;
    let closeAt = -1;
    for (let i = guardAt; i < official.length; i++) {
      if (official[i] === "{") depth += 1;
      else if (official[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          closeAt = i + 1;
          break;
        }
      }
    }
    assert.notEqual(closeAt, -1, "the SAT TOP guard never closes");
    const guarded = official.slice(guardAt, closeAt);
    assert.ok(guarded.endsWith(") : null}"), "the SAT TOP guard's empty branch is no longer null");
    assert.ok(guarded.includes("SAT_TOP_OPEN_LABEL"), "the button that opens the block is drawn outside the row guard");

    const after = official.slice(closeAt);
    assert.deepEqual(
      [...after.matchAll(/<([A-Za-z]+)/g)].map((m) => m[1]),
      ["button"],
      "something other than the way out is drawn after the SAT TOP block"
    );
    assert.ok(
      after.includes("EXPLANATION_CLOSE_LABEL"),
      "the one element after the SAT TOP block is not the control that closes the explanation"
    );
  });

  test("the source paper's own explanation is still not conditional on any of it", () => {
    const official = functionBody(view, "function PaperExplanation(");
    const officialAt = official.indexOf("__html: question.rationaleHtml");
    assert.notEqual(officialAt, -1, "the source paper's whole text is no longer rendered");
    const guardBefore = official.slice(0, officialAt);
    assert.doesNotMatch(
      guardBefore.slice(guardBefore.lastIndexOf("{")),
      /satTop/,
      "a SAT TOP row can now take the source paper's words off the screen"
    );
  });
});
