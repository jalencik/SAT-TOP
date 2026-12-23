import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { idsToDelete, keepMarksDrawnMeanwhile } from "../src/lib/annotation-replace";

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

// P9: a highlight drawn in the first seconds of a passage, before its saved
// highlights had arrived, vanished when they did.
describe("saved highlights that arrive late join the ones drawn meanwhile", () => {
  const mark = (id: string) => ({ id });
  const drawnHere = (id: string) => id.startsWith("pending-") || id === "just-stored";

  test("a mark drawn before the reply stays, beside the saved ones", () => {
    const merged = keepMarksDrawnMeanwhile(
      { q1: [mark("a")], q2: [] },
      { q1: [mark("pending-1")], q2: [mark("just-stored")] },
      drawnHere
    );
    assert.deepEqual(merged, { q1: [mark("a"), mark("pending-1")], q2: [mark("just-stored")] });
  });

  test("a question the reply does not name keeps its new mark too", () => {
    assert.deepEqual(keepMarksDrawnMeanwhile({}, { q1: [mark("pending-1")] }, drawnHere), { q1: [mark("pending-1")] });
  });

  test("no mark is drawn twice, and an old copy does not bring a deleted one back", () => {
    const merged = keepMarksDrawnMeanwhile(
      { q1: [mark("just-stored")] },
      { q1: [mark("just-stored"), mark("deleted-elsewhere")] },
      drawnHere
    );
    assert.deepEqual(merged, { q1: [mark("just-stored")] });
  });

  test("a question without a new mark keeps the very list that arrived, so it does not redraw", () => {
    const arrived = { q1: [mark("a")] };
    assert.equal(keepMarksDrawnMeanwhile(arrived, { q1: [mark("a")] }, drawnHere).q1, arrived.q1);
  });

  const runner = readFileSync(path.join(ROOT, "src/components/practice/PastPaperRunner.tsx"), "utf8");

  test("past papers merge when the reply arrives", () => {
    const load = runner.slice(runner.indexOf("getPastPaperAnnotationsForQuestions(ids)"));
    assert.match(load.slice(0, load.indexOf(".catch(")), /keepMarksDrawnMeanwhile\(byQuestion, prev\.byQuestion, drawnHere\)/);
  });

  test("the second passage of a section is drawn on before its own marks have arrived", () => {
    const save = runner.slice(runner.indexOf("async function handleSaveHighlight("));
    const paint = save.slice(save.indexOf("setLoadedAnnotations("), save.indexOf("await savePastPaperHighlight("));
    assert.doesNotMatch(paint, /return prev;/, "nothing is painted while another passage's marks are still held");
    assert.match(paint, /prev\.key === groupKey \? prev\.byQuestion : \{\}/);
  });

  test("the same words marked again become one mark when the save answers", () => {
    // The save hands back the row that was there already (one row per span), so
    // its older copy goes as the pending one takes its id.
    const save = runner.slice(runner.indexOf("async function handleSaveHighlight("));
    assert.match(save, /\.filter\(\(a\) => a\.id !== stored\.id\)\s*\.map\(\(a\) => \(a\.id === pendingId \? stored : a\)\)/);
  });
});
