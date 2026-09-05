import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { countMatching, emptyMatrix, sumMatrices, type SkillMatrix } from "@/lib/practice-filters";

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
