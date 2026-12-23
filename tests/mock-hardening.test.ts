import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  normaliseExamAnswer,
  isMockSessionNotFound,
  isUuidShaped,
  MockSessionNotFoundError,
  MOCK_SESSION_NOT_FOUND,
  type AnswerShape,
  newerAnswerSaved,
  replayedPickTime,
  REPLAYED_AFTER_MS,
} from "../src/lib/mock-errors";
import { isAnswerCorrect } from "../src/lib/answer-check";

// THE MOCK FLOW, HARDENED BEFORE THE REVIEW SCREEN STARTS SHOWING ANSWERS BACK.
//
// Until now nothing in the mock exam displayed a stored answer to anyone: it
// was scored and forgotten. The review screen (/app/mocks/<id>/review) puts
// every saved answer back on a student's screen, which turns five quiet gaps
// an audit found into visible ones. Each describe block below is one of them.
//
// The answer rule is tested as REAL LOGIC with real inputs, because it lives
// in a plain module (src/lib/mock-errors.ts). The rest is wiring inside
// "use server" files that talk to the database and to Clerk, and cannot be
// imported here without both; those are pinned by reading the source, and
// each such test says what it is protecting.

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

// The code with its line comments removed. This codebase explains its fixes
// in the comments beside them - often by quoting the exact code that was
// removed - so a "this must be gone" assertion has to look at code alone.
const codeOnly = (src: string) => src.replace(/^\s*\/\/.*$/gm, "");
// The same idea for the checks on screens and pages, which also explain
// themselves in JSX block comments: every comment gone, line and block, the
// helper tests/a11y.test.ts uses.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// The body of one top-level function, from its signature to the next
// top-level declaration, so an assertion cannot pass on text that belongs to
// a neighbour.
function fnBody(src: string, signature: string): string {
  const start = src.indexOf(signature);
  assert.ok(start !== -1, `${signature} is missing`);
  const rest = src.slice(start + signature.length);
  const next = rest.search(/\n(?:export )?(?:async )?function |\nexport type |\ntype |\nconst /);
  return src.slice(start, start + signature.length + (next === -1 ? rest.length : next));
}

const MCQ: AnswerShape = {
  question_type: "mcq",
  choices: [
    { label: "A", html: "<p>one</p>" },
    { label: "B", html: "<p>two</p>" },
    { label: "C", html: "<p>three</p>" },
    { label: "D", html: "<p>four</p>" },
  ],
};
const SPR: AnswerShape = { question_type: "spr", choices: null };

describe("1. a saved answer is checked on the server", () => {
  test("a multiple-choice answer must be one of THIS question's labels", () => {
    assert.deepEqual(normaliseExamAnswer(MCQ, "B"), { ok: true, choice: "B" });
    assert.deepEqual(normaliseExamAnswer(MCQ, "E"), { ok: false });
    assert.deepEqual(normaliseExamAnswer(MCQ, "AB"), { ok: false });
    assert.deepEqual(normaliseExamAnswer(MCQ, "<script>alert(1)</script>"), { ok: false });
  });

  test("it is stored as the bank's own label, whatever case or padding arrived", () => {
    // The keyboard shortcut and the tap path must never disagree over b and B,
    // and the review screen compares the stored value with correct_answer.
    assert.deepEqual(normaliseExamAnswer(MCQ, "b"), { ok: true, choice: "B" });
    assert.deepEqual(normaliseExamAnswer(MCQ, "  c "), { ok: true, choice: "C" });
  });

  test("a question with a different label set is checked against its own", () => {
    const odd: AnswerShape = { question_type: "mcq", choices: [{ label: "F" }, { label: "G" }] };
    assert.deepEqual(normaliseExamAnswer(odd, "g"), { ok: true, choice: "G" });
    assert.deepEqual(normaliseExamAnswer(odd, "A"), { ok: false });
  });

  test("a multiple-choice question whose choices are missing refuses rather than guessing", () => {
    assert.deepEqual(normaliseExamAnswer({ question_type: "mcq", choices: null }, "A"), { ok: false });
  });

  test("every partial grid-in a student passes through on the way to a real answer is accepted", () => {
    // onSprChange is wired straight to the autosave, so each keystroke's text
    // is a save. Refusing a prefix would drop the write that was about to
    // become the answer.
    for (const partial of ["-", "3/", ".", "-.", "-3/", "1/", "0.", "-0.", "12/", "3.7"]) {
      const verdict = normaliseExamAnswer(SPR, partial);
      assert.equal(verdict.ok, true, `refused the partial grid-in ${JSON.stringify(partial)}`);
    }
  });

  test("every prefix of every accepted grid-in is itself accepted", () => {
    for (const full of ["-3/4", ".5", "0.1764705882352941", "$1,234", "1 / 2", "50%", "-12.5"]) {
      for (let i = 1; i <= full.length; i++) {
        const prefix = full.slice(0, i);
        assert.equal(normaliseExamAnswer(SPR, prefix).ok, true, `refused ${JSON.stringify(prefix)} of ${full}`);
      }
    }
  });

  test("the save path is never stricter than the grader: whatever is graded correct is accepted", () => {
    // answer-check.ts reads $ , % and spaces as formatting and accepts more
    // decimal places than the exam box holds. If the save refused any of
    // these, a correct answer would never reach the grader at all.
    const cases: [string, string][] = [
      ["$12", "12"],
      ["3,540", "3540"],
      ["50%", "50"],
      ["1 / 2", ".5"],
      ["0.1764705882352941", "3/17"],
      [".17647", "3/17"],
      ["-7/2", "-3.5"],
    ];
    for (const [typed, key] of cases) {
      assert.equal(isAnswerCorrect("spr", typed, key), true, `precondition: ${typed} grades correct for ${key}`);
      const verdict = normaliseExamAnswer(SPR, typed);
      assert.equal(verdict.ok, true, `the save refused ${JSON.stringify(typed)}, which the grader marks right`);
    }
  });

  test("a grid-in is stored trimmed", () => {
    assert.deepEqual(normaliseExamAnswer(SPR, "  3/4  "), { ok: true, choice: "3/4" });
  });

  test("text no grader could read as a number is refused", () => {
    // The five non-numeric grid-ins on the live database on 2026-09-30 were
    // all keyboard mashes like these.
    for (const junk of ["Hahah", "Sj", "3a", "<b>1</b>", "1e5", "−3"]) {
      assert.deepEqual(normaliseExamAnswer(SPR, junk), { ok: false }, `stored ${JSON.stringify(junk)}`);
    }
  });

  test("a body-sized grid-in is refused, and the cap sits well above any calculator output", () => {
    assert.deepEqual(normaliseExamAnswer(SPR, "1".repeat(1_000_000)), { ok: false });
    assert.deepEqual(normaliseExamAnswer(SPR, "1".repeat(33)), { ok: false });
    assert.equal(normaliseExamAnswer(SPR, "1".repeat(32)).ok, true);
    // Longer than the real exam box, and graded correct - must be saved.
    assert.equal(normaliseExamAnswer(SPR, "-0.33333333333333").ok, true);
  });

  test("clearing is always allowed, and a cleared answer is stored as null, not an empty string", () => {
    // ExamScreen's resume logic treats choice !== null as answered, so an
    // empty string would land a student past a question they had cleared.
    for (const shape of [MCQ, SPR]) {
      assert.deepEqual(normaliseExamAnswer(shape, ""), { ok: true, choice: null });
      assert.deepEqual(normaliseExamAnswer(shape, "   "), { ok: true, choice: null });
      assert.deepEqual(normaliseExamAnswer(shape, null), { ok: true, choice: null });
    }
  });

  test("anything that is not a string is refused - the endpoint is public", () => {
    for (const bad of [42, true, {}, ["A"], { label: "A" }]) {
      assert.deepEqual(normaliseExamAnswer(MCQ, bad), { ok: false });
      assert.deepEqual(normaliseExamAnswer(SPR, bad), { ok: false });
    }
  });

  test("no question, or a question type nobody knows, is refused", () => {
    assert.deepEqual(normaliseExamAnswer(null, "A"), { ok: false });
    assert.deepEqual(normaliseExamAnswer({ question_type: "essay", choices: null }, "A"), { ok: false });
  });

  describe("the wiring in mock-session.ts", () => {
    const src = read("src/lib/mock-session.ts");
    const write = fnBody(src, "async function writeToOpenModule(");

    test("saveExamAnswer runs every answer through the validator before the upsert", () => {
      assert.match(src, /import \{[^}]*normaliseExamAnswer[^}]*\} from "@\/lib\/mock-errors"/);
      const check = write.indexOf("normaliseExamAnswer(");
      const upsert = write.indexOf(".upsert(");
      assert.ok(check !== -1, "writeToOpenModule never validates the answer");
      assert.ok(check < upsert, "the answer is validated after it has already been written");
    });

    test("the question's shape is read in the same wave as the module's question ids", () => {
      // One extra read per answer, but no extra round trip: it rides
      // alongside moduleQuestionIds instead of queueing behind it.
      assert.match(write, /Promise\.all\(\[\s*moduleQuestionIds\(/);
      assert.match(write, /\.from\("questions"\)|readAnswerShape\(/);
    });

    test("an invalid answer is a refusal the autosave DROPS, never a thrown error it retries", () => {
      // exam-autosave.ts deletes a write whose result has saved: false and
      // retries only when the call throws. So invalid input must RETURN.
      assert.match(codeOnly(write), /if \(!verdict\.ok\) \{\s*console\.warn\([\s\S]*?\);\s*return \{ saved: false \};\s*\}/);
      // The refused write is dropped, not retried - through settleQueuedWrite,
      // which drops exactly the write that was refused and spares a NEWER one
      // queued behind it (tests/exam-queue.test.ts replays that race).
      const autosave = read("src/lib/exam-autosave.ts");
      assert.match(
        autosave,
        /if \(!result\.saved\) \{[\s\S]{0,1400}settleQueuedWrite\(queueRef\.current, key, write\)[\s\S]{0,300}continue;/
      );
    });

    test("closed modules are still refused as module_closed before any validation", () => {
      // A late offline answer must keep telling the student the truth -
      // "time ran out" - not look like a bad value.
      assert.ok(write.indexOf('reason: "module_closed"') < write.indexOf("normaliseExamAnswer("));
    });

    test("marking for review does not pay for the question read", () => {
      const mark = fnBody(src, "export async function setExamMarked(");
      assert.doesNotMatch(mark, /normaliseExamAnswer|answer:/);
    });
  });
});

describe("2. the live exam builds each choice explicitly", () => {
  // Spreading the stored object meant any field an importer ever added inside
  // choices - is_correct, explanation - would ship to the browser mid-exam.
  const src = read("src/lib/mock-session.ts");
  const questions = codeOnly(fnBody(src, "async function readExamQuestions("));

  test("no stored choice object is spread into the browser payload", () => {
    assert.doesNotMatch(questions, /\.\.\.c\b/);
    assert.doesNotMatch(questions, /choices:\s*r\.choices\s*[,}]/);
  });

  test("each choice is exactly a label and its rendered html", () => {
    assert.match(questions, /\(\{\s*label:\s*c\.label,\s*html:\s*renderableHtml\(c\.html\)\s*\}\)/);
  });
});

describe("3. the mock card picks the same attempt on every load", () => {
  // It used to keep the FIRST non-in_progress row of an unordered read, so
  // two finished attempts could make the card say "Completed" on one load and
  // "Ended - focus mode" on the next.
  const list = fnBody(read("src/lib/mock-session.ts"), "export async function listMocks(");

  test("the first-row-wins loop is gone", () => {
    assert.doesNotMatch(list, /if \(!existing \|\| \(existing\.status !== "in_progress"/);
  });

  test("an in_progress attempt still wins the card, so Resume is never hidden", () => {
    assert.match(list, /status === "in_progress"/);
  });

  test("otherwise the card's attempt is chosen by pickLastFinished, the same rule as the result link", () => {
    const uses = list.match(/pickLastFinished\(/g) ?? [];
    assert.ok(uses.length >= 1, "listMocks no longer uses pickLastFinished");
    // One computed choice feeds both the card and the link, so they can
    // never name two different finished attempts.
    assert.match(list, /lastResultSessionId:\s*lastFinished\?\.id \?\? null/);
    assert.match(list, /inProgress \?\? lastFinished/);
  });
});

describe("4. a highlight is written only into the student's own live module", () => {
  const src = read("src/lib/mock-annotations.ts");
  const save = fnBody(src, "export async function saveMockHighlight(");

  test("it does not reach into the use-server mock-session module", () => {
    assert.doesNotMatch(src, /from "@\/lib\/mock-session"/);
  });

  test("ownership and liveness are checked before the upsert", () => {
    const gate = save.indexOf("highlightTargetIsLive(");
    const upsert = save.indexOf(".upsert(");
    assert.ok(gate !== -1 && gate < upsert, "the ownership check is missing or runs after the write");
    assert.match(save, /if \(!\(await highlightTargetIsLive\([^)]*\)\)\) return null;/);
  });

  test("the session read is filtered by the signed-in user's id and checks a live clock", () => {
    const gate = fnBody(src, "async function highlightTargetIsLive(");
    assert.match(gate, /\.from\("mock_sessions"\)[\s\S]*?\.eq\("user_id", userId\)/);
    assert.match(gate, /status !== "in_progress"/);
    assert.match(gate, /expires_at/);
    assert.match(gate, /Date\.now\(\) > Date\.parse\(/);
    // And the question must be in the module that is running right now.
    assert.match(gate, /\.from\("mock_questions"\)[\s\S]*?\.eq\("question_id", questionId\)/);
    assert.match(gate, /current_module_id/);
  });

  test("a malformed session id is refused before the database sees it", () => {
    assert.match(fnBody(src, "async function highlightTargetIsLive("), /isUuidShaped\(sessionId\)/);
  });

  test("a refusal returns null, which the exam screen takes back off and announces", () => {
    // The screen draws a highlight before the server answers, so a null can
    // no longer be met with a quiet return: the mark is already on screen.
    // It is taken back off and a notice says it did not save.
    const screen = stripComments(read("src/components/mock/ExamScreen.tsx"));
    assert.match(screen, /const created = await saveMockHighlight\(/);
    assert.match(screen, /if \(!created\) \{[\s\S]*?filter\(\(a\) => a\.id !== pendingId\)[\s\S]*?setSaveNotice\(/);
  });
});

describe("5. a glitch does not look like a deleted exam", () => {
  test("the not-found error is recognised by its code, not its sentence", () => {
    const error = new MockSessionNotFoundError();
    assert.equal(isMockSessionNotFound(error), true);
    assert.equal(error.code, MOCK_SESSION_NOT_FOUND);
    // A copy that lost its prototype (a module loaded twice) still counts.
    assert.equal(isMockSessionNotFound({ code: MOCK_SESSION_NOT_FOUND }), true);
  });

  test("everything else is NOT a not-found - it must reach the retry screen", () => {
    assert.equal(isMockSessionNotFound(new Error("Exam session not found for this student.")), false);
    assert.equal(isMockSessionNotFound(new Error("fetch failed")), false);
    assert.equal(isMockSessionNotFound({ code: "PGRST301", message: "timeout" }), false);
    assert.equal(isMockSessionNotFound(null), false);
    assert.equal(isMockSessionNotFound("MOCK_SESSION_NOT_FOUND"), false);
  });

  test("only a uuid can name a session", () => {
    assert.equal(isUuidShaped("3f2b1c9e-8a7d-4e6f-9b0a-1c2d3e4f5a6b"), true);
    assert.equal(isUuidShaped("3F2B1C9E-8A7D-4E6F-9B0A-1C2D3E4F5A6B"), true);
    for (const bad of ["", "abc", "3f2b1c9e-8a7d-4e6f-9b0a-1c2d3e4f5a6", "3f2b1c9e8a7d4e6f9b0a1c2d3e4f5a6b", 42, null]) {
      assert.equal(isUuidShaped(bad), false, `accepted ${JSON.stringify(bad)}`);
    }
  });

  test("readSession throws the typed error for a miss, and for an id that is not a uuid", () => {
    const read_ = fnBody(read("src/lib/mock-session.ts"), "async function readSession(");
    assert.match(read_, /if \(!isUuidShaped\(sessionId\)\) throw new MockSessionNotFoundError\(\)/);
    assert.match(read_, /if \(!data\) throw new MockSessionNotFoundError\(\)/);
    assert.doesNotMatch(read_, /throw new Error\("Exam session not found/);
  });

  test("the exam page 404s on that error only and rethrows everything else", () => {
    const page = codeOnly(read("src/app/app/mocks/[sessionId]/page.tsx"));
    assert.doesNotMatch(page, /catch\s*\{\s*notFound\(\);?\s*\}/, "the catch-all 404 is back");
    assert.match(page, /catch \((\w+)\) \{\s*if \(isMockSessionNotFound\(\1\)\) notFound\(\);\s*throw \1;\s*\}/);
    assert.match(page, /from "@\/lib\/mock-errors"/);
  });

  test("the error boundary the rethrow lands on still exists, and its button really retries", () => {
    // retry(), not reset(): reset() re-renders the same cached payload that
    // still holds the thrown error. Comments stripped, because error.tsx
    // explains this by naming reset() - which is what this assertion used to
    // pass on after the code itself stopped calling it.
    assert.match(stripComments(read("src/app/app/error.tsx")), /\bretry\(\)/);
  });
});

describe("mock-session.ts is still a valid use-server module", () => {
  // One non-async export silently discards the whole module. Every export
  // there must be an async function or a type.
  const src = read("src/lib/mock-session.ts");

  test("it exports nothing but async functions and types", () => {
    const exports = src.match(/^export\s+(?!async function|type\b)\S+.*$/gm) ?? [];
    assert.deepEqual(exports, []);
  });

  test("the plain module it leans on is not use-server", () => {
    assert.doesNotMatch(read("src/lib/mock-errors.ts"), /^\s*["']use server["']/);
  });
});

// E12: with two devices, an older answer waiting on the phone overwrote a
// newer one given on the laptop.
describe("an answer that waited on one device does not overwrite a newer one", () => {
  const now = Date.parse("2026-12-23T10:00:00Z");

  test("an answer sent at once is not a replay, and is saved as before", () => {
    assert.equal(replayedPickTime(300, now), null);
    assert.equal(replayedPickTime(undefined, now), null);
    assert.equal(replayedPickTime("60000", now), null);
  });

  test("a replay is dated by the server's clock from how long ago it was picked", () => {
    assert.equal(replayedPickTime(REPLAYED_AFTER_MS + 5000, now), now - REPLAYED_AFTER_MS - 5000);
    assert.equal(replayedPickTime(Number.POSITIVE_INFINITY, now), null);
    assert.equal(replayedPickTime(24 * 60 * 60 * 1000, now), null, "not a real age for one module");
  });

  test("the laptop's newer answer stands; an older saved answer is replaced", () => {
    const pickedOnPhone = now - 10 * 60_000;
    assert.equal(newerAnswerSaved(pickedOnPhone, new Date(now - 5 * 60_000).toISOString()), true);
    assert.equal(newerAnswerSaved(pickedOnPhone, new Date(now - 20 * 60_000).toISOString()), false);
    assert.equal(newerAnswerSaved(pickedOnPhone, null), false);
  });

  test("the server checks only replays, in the wave it already makes", () => {
    const src = readFileSync(path.join(__dirname, "..", "src/lib/mock-session.ts"), "utf8");
    assert.match(src, /replayedPickTime\(/);
    assert.match(src, /newerAnswerSaved\(/);
  });

  test("a waiting answer carries when it was picked", () => {
    const src = readFileSync(path.join(__dirname, "..", "src/lib/exam-autosave.ts"), "utf8");
    assert.match(src, /pickedAt/);
  });
});
