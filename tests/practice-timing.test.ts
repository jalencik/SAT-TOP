import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { allotmentSeconds, isTimingMode, DEFAULT_TIMING_MODE } from "@/lib/practice-timing";

// The per-question countdown. The two properties that matter to a student:
// the timer is never too short to read the question, and Hard mode is never
// more generous than Normal.

describe("allotmentSeconds", () => {
  test("Without mode has no timer", () => {
    assert.equal(allotmentSeconds("without", "math", "M", "mcq"), null);
  });

  test("never drops below twenty seconds", () => {
    for (const section of ["math", "rw"] as const)
      for (const type of ["mcq", "spr"] as const)
        for (const diff of ["E", "M", "H"] as const) {
          const s = allotmentSeconds("hard", section, diff, type);
          assert.ok(s !== null && s >= 20, `${section}/${type}/${diff}: ${s}`);
        }
  });

  test("is always a multiple of five", () => {
    for (const mode of ["easy", "normal", "hard"] as const) {
      const s = allotmentSeconds(mode, "rw", "M", "mcq");
      assert.ok(s !== null && s % 5 === 0, `${mode}: ${s}`);
    }
  });

  test("hard is tighter than normal, normal tighter than easy", () => {
    const easy = allotmentSeconds("easy", "math", "H", "spr")!;
    const normal = allotmentSeconds("normal", "math", "H", "spr")!;
    const hard = allotmentSeconds("hard", "math", "H", "spr")!;
    assert.ok(hard <= normal && normal <= easy, `${hard} ${normal} ${easy}`);
  });

  test("a harder question gets at least as long as an easier one", () => {
    const e = allotmentSeconds("normal", "math", "E", "mcq")!;
    const h = allotmentSeconds("normal", "math", "H", "mcq")!;
    assert.ok(h >= e, `${e} vs ${h}`);
  });
});

describe("isTimingMode", () => {
  test("accepts the four modes and nothing else", () => {
    for (const m of ["without", "easy", "normal", "hard"]) assert.equal(isTimingMode(m), true, m);
    assert.equal(isTimingMode("fast"), false);
    assert.equal(isTimingMode(null), false);
    assert.equal(isTimingMode(undefined), false);
    assert.equal(isTimingMode(DEFAULT_TIMING_MODE), true);
  });
});
