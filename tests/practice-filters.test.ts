import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { COUNT_NAMES, countMatching, emptyMatrix, sumMatrices, type SkillMatrix } from "@/lib/practice-filters";

// countMatching is the "N match" figure under the Start button. It has to
// agree with what Start then draws, and these tests pin the rules both sides
// follow: an empty axis means no restriction; "marked" is an overlay, not a
// fourth bucket; the three answer states are mutually exclusive.

function matrix(): SkillMatrix {
  const m = emptyMatrix();
  m.E.unanswered = { marked: 1, unmarked: 4 }; // 5 easy unanswered, 1 of them marked
  m.E.correct = { marked: 0, unmarked: 2 };
  m.E.incorrect = { marked: 2, unmarked: 1 }; // 3 easy wrong, 2 of them marked
  m.M.unanswered = { marked: 0, unmarked: 10 };
  m.H.incorrect = { marked: 1, unmarked: 0 };
  return m;
}

describe("countMatching", () => {
  test("no filters counts everything once", () => {
    assert.equal(countMatching(matrix(), [], []), 5 + 2 + 3 + 10 + 1);
  });

  test("a difficulty filter restricts to those rows", () => {
    assert.equal(countMatching(matrix(), ["E"], []), 5 + 2 + 3);
    assert.equal(countMatching(matrix(), ["M", "H"], []), 10 + 1);
  });

  test("a status filter selects those buckets regardless of marking", () => {
    assert.equal(countMatching(matrix(), [], ["incorrect"]), 3 + 1);
    assert.equal(countMatching(matrix(), [], ["unanswered", "correct"]), 5 + 2 + 10);
  });

  test("marked alone counts only marked questions, across every bucket", () => {
    assert.equal(countMatching(matrix(), [], ["marked"]), 1 + 2 + 1);
  });

  test("marked plus a bucket is an OR, never a double count", () => {
    // incorrect (4) OR marked-but-not-incorrect (1 easy unanswered) = 5
    assert.equal(countMatching(matrix(), [], ["incorrect", "marked"]), 4 + 1);
  });

  test("an unknown difficulty string is ignored rather than crashing", () => {
    assert.equal(countMatching(matrix(), ["X"], []), 0);
  });
});

describe("sumMatrices", () => {
  test("adds cell by cell", () => {
    const sum = sumMatrices([matrix(), matrix()]);
    assert.equal(sum.E.unanswered.marked, 2);
    assert.equal(sum.E.unanswered.unmarked, 8);
    assert.equal(countMatching(sum, [], []), 2 * 21);
  });

  test("the sum of nothing is empty", () => {
    assert.deepEqual(sumMatrices([]), emptyMatrix());
  });
});

// TWO DIFFERENT COUNTS NEVER SHARE A NAME.
//
// Home said 38 correct, the filter's chip said "Correct (24)", and both were
// right: Home counts the answers that are right now, and the chip leaves out
// every question that was ever answered wrong. A student could only conclude
// that the site cannot count. The numbers stay, each has a use. Their names come
// from one list, and this fails when two of them become one word again.
describe("every count built from right and wrong has a name of its own", () => {
  const read = (p: string) =>
    readFileSync(path.join(path.resolve(__dirname, ".."), p), "utf8")
      .split("\r\n")
      .join("\n")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
  const filters = read("src/components/practice/FilterTree.tsx");
  const home = read("src/app/app/page.tsx");
  const nameIn = (src: string, place: RegExp, what: string): string => {
    const m = src.match(place);
    assert.ok(m, `${what} does not take its name from COUNT_NAMES any more`);
    return m[1];
  };

  test("the names differ, and none is a word that already means something else", () => {
    const names = Object.values(COUNT_NAMES).map((name) => name.toLowerCase());
    assert.equal(new Set(names).size, names.length, names.join(" / "));
    // "Correct" and "Incorrect" are the verdict on one answer. "Accuracy" is
    // what Performance calls the share of the finished sets.
    for (const name of names) assert.doesNotMatch(name, /correct|accura/);
  });

  test("Home and the filter's chips each use the name of what they count", () => {
    assert.deepEqual(
      {
        // The values are the server's own words and must stay as they are.
        correctChip: nameIn(filters, /value: "correct", label: COUNT_NAMES\.(\w+)/, 'the "correct" chip'),
        incorrectChip: nameIn(filters, /value: "incorrect", label: COUNT_NAMES\.(\w+)/, 'the "incorrect" chip'),
        home: nameIn(home, /accuracyPercent\}%`\} label=\{t\(COUNT_NAMES\.(\w+)\)\}/, "Home's percentage"),
      },
      { correctChip: "neverWrong", incorrectChip: "everWrong", home: "rightNow" }
    );
  });

  test("a question ever answered wrong is a mistake wherever it is counted", () => {
    const title = read("src/app/app/mistakes/page.tsx").match(/<h1\b[^>]*>\{t\("([^"]+)"\)\}<\/h1>/);
    assert.equal(title?.[1], COUNT_NAMES.everWrong, "the chip and the page that lists them have different names");
    assert.match(home, /stats\.mistakeCount === 1 \? "mistake to review" : "mistakes to review"/);
    assert.match(filters, /countLabel\(t, skill\.incorrectCount, "mistake"\)/);
    assert.match(filters, /t\("1 mistake"\) : t\("\{n\} mistakes"/);
  });
});
