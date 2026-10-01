import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// A GRID-IN THAT CAME BACK ON RESUME CAN BE CHECKED.
//
// A grid-in the student typed and left (leaving the box saves it) but never
// checked comes back on resume with the stored value in the box: sprValueFor
// falls back to the stored answer when nothing has been typed on this visit.
// Check read only what had been typed on this visit, found nothing, and
// returned - the student pressed Check on an answer in plain view and nothing
// happened, however many times they pressed it.
//
// The rule pinned here: Check judges exactly what the box shows. The
// expression handleCheck takes its value from must be the one sprValueFor
// starts the box from, and that expression is run below against the four
// cases that matter.
//
// Source text, comments stripped: the runner is "use client" and cannot be
// imported under --conditions=react-server.

const ROOT = path.resolve(__dirname, "..");
// LF, whatever the checkout wrote, because handleCheck is cut out at "\n  }\n".
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const runner = stripComments(read("src/components/practice/PastPaperRunner.tsx"));

describe("Check on a grid-in judges what the box shows", () => {
  const shown = /sprValueFor=\{\(id\) => ([^}\n]+)\}/.exec(runner)?.[1]?.trim();
  const at = runner.indexOf("async function handleCheck(");
  const body = at > -1 ? runner.slice(at, runner.indexOf("\n  }\n", at)) : "";
  const stateLine = /const (\w+) = states\[id\];/.exec(body);
  const stateName = stateLine?.[1] ?? "st";
  // The multiple-choice branch has no `draft`, so the first one is the grid-in's.
  const checked = /const draft = ([^;\n]+);/.exec(body)?.[1]?.trim() ?? "";

  // The expression handleCheck submits, run with a given set of typed drafts
  // and a given stored state for question "q1".
  const draftFor = (typed: Record<string, string>, stored: { selectedChoice: string | null } | undefined) =>
    new Function("sprDraftsRef", stateName, "id", `return ${checked || "undefined"};`)(
      { current: typed },
      stored,
      "q1"
    ) as unknown;

  test("handleCheck reads its value from the same place the box starts from", () => {
    assert.ok(shown, "sprValueFor is gone or no longer a one-line arrow, so the box's starting value cannot be found");
    assert.ok(body, "handleCheck is gone or renamed");
    assert.ok(stateLine, "handleCheck no longer reads this question's state into one local");
    assert.ok(checked, "handleCheck no longer names the grid-in value it submits `draft`");
    // `st?.x` inside handleCheck is `states[id]?.x` inside sprValueFor.
    const asShown = checked.split(`${stateName}?.`).join("states[id]?.");
    assert.equal(asShown, shown, "Check submits something other than what the box shows");
  });

  test("a resumed answer that was never checked is checked as it stands", () => {
    assert.equal(
      draftFor({}, { selectedChoice: "3/4" }),
      "3/4",
      "the stored answer is in the box, and Check does nothing with it"
    );
  });

  test("what was typed on this visit wins over the stored answer", () => {
    assert.equal(draftFor({ q1: "5" }, { selectedChoice: "3/4" }), "5");
  });

  test("a box the student emptied is empty, not the stored answer", () => {
    // `||` here would submit 3/4 from a box that shows nothing.
    assert.equal(draftFor({ q1: "" }, { selectedChoice: "3/4" }), "");
  });

  test("a box never typed in and never answered is empty", () => {
    assert.equal(draftFor({}, undefined), "");
    assert.equal(draftFor({}, { selectedChoice: null }), "");
  });

  test("an empty box still stops Check before anything is written", () => {
    const spr = body.slice(body.indexOf("const draft ="));
    assert.match(
      spr,
      /^const draft = [^;\n]+;\s*if \(!draft\.trim\(\)\) return;/,
      "Check must not send an empty answer to the server"
    );
  });
});
