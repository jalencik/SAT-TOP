import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { idsToDelete } from "../src/lib/annotation-replace";

const ROOT = path.resolve(__dirname, "..");

// HIGHLIGHTING INSIDE A HIGHLIGHT USED TO DELETE IT.
//
// Saving a highlight is two writes: upsert the merged mark, then delete the
// marks it absorbed. That was correct while the second write was always a
// fresh INSERT with a fresh id. Migration 20260906220000 added a unique index
// on the span and the save started passing `onConflict`, so an upsert whose
// span exactly equals a row it absorbed now UPDATES that row and returns that
// row's id - which is still sitting in the delete list. The delete then
// removes the row the upsert just wrote.
//
// A student highlights a sentence, later selects a word inside it to recolour
// it, and the whole highlight - with any note attached - is gone on reload.
// The screen keeps showing it until then, because the runner repaints from
// local state, so nothing looks wrong at the time.
describe("the row an upsert just wrote is never deleted", () => {
  test("a replaced id that is the written row is dropped from the delete list", () => {
    assert.deepEqual(idsToDelete(["a", "b", "c"], "b"), ["a", "c"]);
  });

  test("the ordinary case is untouched: absorbed rows still get deleted", () => {
    assert.deepEqual(idsToDelete(["a", "b"], "fresh-id"), ["a", "b"]);
  });

  test("absorbing exactly one row, and updating it, deletes nothing", () => {
    // The precise shape of the bug: select a word inside one existing mark.
    assert.deepEqual(idsToDelete(["only"], "only"), []);
  });

  test("nothing to replace stays nothing", () => {
    assert.deepEqual(idsToDelete([], "written"), []);
  });

  test("a duplicated id cannot smuggle the written row back in", () => {
    assert.deepEqual(idsToDelete(["x", "x", "y"], "x"), ["y"]);
  });
});

describe("every annotation surface uses it", () => {
  // Three separate modules carry this same two-write shape - the question
  // bank, past papers and the mock exam. The bug was identical in all three,
  // so a fix in one is not a fix.
  const modules = [
    "src/lib/annotations.ts",
    "src/lib/past-paper-annotations.ts",
    "src/lib/mock-annotations.ts",
  ];

  for (const file of modules) {
    test(`${file} filters the written row out before deleting`, () => {
      const src = readFileSync(path.join(ROOT, file), "utf8");
      assert.match(
        src,
        /idsToDelete\(/,
        "this module still deletes the raw replaceIds, so it can delete the row it just wrote",
      );
      // The delete must run against the filtered list, not the original.
      assert.doesNotMatch(
        src,
        /\.in\("id", doomed\)/,
        "the delete still targets the unfiltered list",
      );
    });
  }
});
