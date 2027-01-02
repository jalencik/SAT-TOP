import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { mayOpenStop, stopStates } from "../src/lib/climb-stops";

// THE VOCABOOK'S TRAIL: done, where the student stands, and locked above.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

describe("stopStates", () => {
  test("a new student stands at the first stop and the rest are locked", () => {
    assert.deepEqual(stopStates([{ done: 0, total: 10 }, { done: 0, total: 10 }, { done: 0, total: 10 }]), [
      "current",
      "locked",
      "locked",
    ]);
  });

  test("a stop is done only when every question has an answer", () => {
    assert.deepEqual(stopStates([{ done: 10, total: 10 }, { done: 9, total: 10 }, { done: 0, total: 10 }]), [
      "done",
      "current",
      "locked",
    ]);
  });

  test("answers above the stop the student stands at do not open it", () => {
    // Staff may have opened a later stop; the trail still starts where it stops.
    assert.deepEqual(stopStates([{ done: 3, total: 10 }, { done: 10, total: 10 }]), ["current", "locked"]);
  });

  test("the summit: every stop done, none current", () => {
    assert.deepEqual(stopStates([{ done: 10, total: 10 }, { done: 10, total: 10 }]), ["done", "done"]);
  });

  test("a stop with no questions is never done by itself", () => {
    assert.deepEqual(stopStates([{ done: 0, total: 0 }, { done: 0, total: 10 }]), ["current", "locked"]);
  });

  test("staff open any stop, students only the ones reached", () => {
    assert.equal(mayOpenStop("locked", false), false);
    assert.equal(mayOpenStop("locked", true), true);
    assert.equal(mayOpenStop("current", false), true);
    assert.equal(mayOpenStop("done", false), true);
  });
});

describe("a locked stop is closed on the server, not only on the map", () => {
  for (const page of [
    "src/app/app/materials/[book]/[chapter]/page.tsx",
    "src/app/app/materials/[book]/[chapter]/practice/page.tsx",
  ]) {
    test(page, () => {
      const src = read(page);
      assert.match(src, /mayOpenStop\(/);
      assert.match(src, /redirect\(`\/app\/materials\/\$\{book\.id\}`\)/);
    });
  }
});

test("a book of questions keeps opening before the words migration has run", () => {
  const src = read("src/lib/book-words.ts");
  assert.match(src, /42703/);
  // The chapters' own read must not ask for the new columns.
  assert.doesNotMatch(read("src/lib/book-questions.ts"), /words|story/);
});
