import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MOCK_BLUEPRINT, type MockSection } from "../src/lib/mock-blueprint";
import { MOST_MOCKS, problemsInMocks, usedTooOften, type KnownQuestion, type MockFile } from "../scripts/mock-file";

// MOCKS WHOSE QUESTIONS WERE CHOSEN BEFORE. The file they come from is private,
// so the ones here are made up: what is tried is that a paper a student could
// not sit is refused before anything is written.

/** Papers that are right, each with questions of its own, and what is known about those. */
function papers(titles: string[]): { file: MockFile; questions: Map<string, KnownQuestion> } {
  const questions = new Map<string, KnownQuestion>();
  const mocks = titles.map((title) => ({
    title,
    modules: MOCK_BLUEPRINT.map(({ section, moduleNo, variant, timeLimitSec, picks }) => ({
      section,
      module_no: moduleNo,
      variant,
      time_limit_sec: timeLimitSec,
      questions: picks.flatMap(({ domain, count }, p) =>
        Array.from({ length: count }, (_, i) => {
          const id = [title, section, variant, p, i].join("-");
          const difficulty = ({ base: "M", easy: "E", hard: "H" } as const)[variant];
          questions.set(id, { id, section, domain, difficulty, question_type: section === "math" && i === 0 ? "spr" : "mcq", answer: "12" });
          return id;
        })
      ),
    })),
  }));
  return { file: { mocks }, questions };
}
const part = (file: MockFile, section: MockSection, variant: "base" | "easy" | "hard", mock = 0) =>
  file.mocks[mock].modules.find((m) => m.section === section && m.variant === variant)!;

describe("a file of mocks", () => {
  test("whole papers are fit to load", () => {
    const { file, questions } = papers(["A", "B"]);
    assert.deepEqual(problemsInMocks(file, questions, []), []);
    assert.equal(file.mocks[0].modules.flatMap((m) => m.questions).length, 147);
  });

  test("a question too few, or one of another topic in its place, is said", () => {
    const { file, questions } = papers(["A"]);
    const math = part(file, "math", "base");
    const gone = math.questions.pop()!;
    const { domain } = questions.get(gone)!;
    assert.deepEqual(problemsInMocks(file, questions, []), [`A, math 1 base: 1 question(s) of "${domain}" too few`]);

    const other = [...questions.values()].find((q) => q.section === "math" && q.domain !== domain)!;
    questions.set("new", { ...other, id: "new", difficulty: "M" });
    math.questions.push("new");
    assert.equal(problemsInMocks(file, questions, []).length, 2);
  });

  test("a question nobody has, one of the other section and one that is there twice are refused", () => {
    const { file, questions } = papers(["A"]);
    const english = part(file, "rw", "base").questions;
    const first = english[0];
    english[0] = "nobody";
    assert.match(problemsInMocks(file, questions, []).join("\n"), /nobody is not on the site/);
    english[0] = part(file, "math", "base").questions[0];
    assert.match(problemsInMocks(file, questions, []).join("\n"), /is from the other section/);
    english[0] = english[1];
    assert.match(problemsInMocks(file, questions, []).join("\n"), /is in it twice/);
    english[0] = first;
    assert.deepEqual(problemsInMocks(file, questions, []), []);
  });

  test("the easier second part has no hard question, and the harder one no easy question", () => {
    const { file, questions } = papers(["A"]);
    questions.get(part(file, "rw", "easy").questions[3])!.difficulty = "H";
    questions.get(part(file, "math", "hard").questions[3])!.difficulty = "E";
    const problems = problemsInMocks(file, questions, []);
    assert.equal(problems.length, 2);
    assert.match(problems[0], /too hard for it/);
    assert.match(problems[1], /too easy for it/);
  });

  test("an answer that is not a number is refused: the exam's box has no hint how to type it", () => {
    const { file, questions } = papers(["A"]);
    const typed = [...questions.values()].find((q) => q.question_type === "spr")!;
    for (const answer of ["7/3", ".5 or 1/2", "-4", "1200", "2√13 or 7.21 or 7.211"]) {
      typed.answer = answer;
      assert.deepEqual(problemsInMocks(file, questions, []), [], answer);
    }
    for (const answer of ["100(b-1)", "5√3", "4π", "3, 5", "f(x) = 205x + 205"]) {
      typed.answer = answer;
      assert.match(problemsInMocks(file, questions, []).join("\n"), /cannot be typed in the exam/, answer);
    }
  });

  test("another time, a missing part and a title that is there twice are said", () => {
    const { file, questions } = papers(["A", "B"]);
    part(file, "math", "easy").time_limit_sec = 60;
    file.mocks[1].modules.pop();
    file.mocks.push(file.mocks[1]);
    const problems = problemsInMocks(file, questions, []).join("\n");
    assert.match(problems, /A, math 2 easy: another part or another time/);
    assert.match(problems, /B has 5 parts, not 6/);
    assert.match(problems, /B is in the file twice/);
  });
});

describe("on how many mocks one question may be", () => {
  const sectionOf = (id: string): MockSection => (id.startsWith("m") ? "math" : "rw");
  const on = (n: number, id: string) => Array.from({ length: n }, (_, i) => ({ title: `Mock ${i + 1}`, questions: [id, id] }));

  test("Math on one, English on three", () => {
    assert.deepEqual(MOST_MOCKS, { math: 1, rw: 3 });
    assert.deepEqual(usedTooOften([...on(1, "m1"), ...on(3, "e1")], sectionOf), []);
    assert.deepEqual(usedTooOften(on(2, "m1"), sectionOf), ["m1 is on 2 mocks, not on 1 at most: Mock 1, Mock 2"]);
    assert.equal(usedTooOften(on(4, "e1"), sectionOf).length, 1);
  });

  test("the mocks that are on the site already count as well", () => {
    const { file, questions } = papers(["A"]);
    const math = part(file, "math", "base").questions[0];
    const english = part(file, "rw", "base").questions[0];
    const site = [1, 2, 3].map((n) => ({ title: `Old ${n}`, questions: n < 3 ? [english] : [math] }));
    assert.deepEqual(problemsInMocks(file, questions, site), [`${math} is on 2 mocks, not on 1 at most: Old 3, A`]);
  });

  // A mock made from the books once got a question with a formula for an answer,
  // because the script that makes them had a rule of its own.
  test("the other two scripts ask the same rules", () => {
    const source = (name: string) => readFileSync(path.resolve(__dirname, `../scripts/${name}.ts`), "utf8");
    assert.match(source("verify-mocks"), /usedTooOften\(/);
    assert.match(source("verify-mocks"), /canBeTyped\(/);
    assert.match(source("build-book-mocks"), /canBeTyped\(/);
  });
});
