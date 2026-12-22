import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { allotmentSeconds, clockMayBeHidden, isTimingMode, DEFAULT_TIMING_MODE } from "@/lib/practice-timing";

// Component files are read, not imported: a client component cannot be loaded
// under the react-server condition this runner imposes.
const read = (p: string) =>
  readFileSync(path.join(path.resolve(__dirname, ".."), p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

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

// The real exam software lets a student hide the clock, brings it back by itself
// when five minutes are left, and does not let it be hidden again. What the mock
// exam does with this is run in tests/practice-clock.test.ts.
describe("the last five minutes", () => {
  test("a clock may be hidden until five minutes are left, and not from there on", () => {
    for (const seconds of [35 * 60, 301, 300.4]) assert.equal(clockMayBeHidden(seconds), true, `${seconds}s`);
    for (const seconds of [300, 299.9, 60, 0, -1]) assert.equal(clockMayBeHidden(seconds), false, `${seconds}s`);
  });

  test("a timed question is inside them from its first second, so its clock has nothing to hide it", () => {
    for (const mode of ["easy", "normal", "hard"] as const)
      for (const section of ["math", "rw"] as const)
        for (const type of ["mcq", "spr"] as const)
          for (const difficulty of ["E", "M", "H"] as const) {
            const seconds = allotmentSeconds(mode, section, difficulty, type)!;
            assert.equal(clockMayBeHidden(seconds), false, `${mode}/${section}/${type}/${difficulty}: ${seconds}s`);
          }
    // The strip's own clock counts UP and may be hidden. The time that runs out
    // is the chip over the question, and it must not hear of that choice.
    const screen = stripComments(read("src/components/practice/QuestionScreen.tsx"));
    const chips = [...screen.matchAll(/<LiveTimingChip\b[^>]*\/>/g)].map((m) => m[0]);
    assert.equal(chips.length, 1, "the time left for a question is drawn in some other way");
    assert.doesNotMatch(chips[0], /hidden/i);
  });

  test("a past paper has no clock at all, so there is none to bring back", () => {
    const runner = stripComments(read("src/components/practice/PastPaperRunner.tsx"));
    assert.match(runner, /clock=\{null\}/);
    assert.doesNotMatch(runner, /\b(ExamTimer|ClockButton|Countdown)\b/, "a paper has a clock now: it must follow clockMayBeHidden");
  });
});

// "1505:03" was 80px of figures on a strip with room for 66 at 320px, and lay
// over Exit. A set that is left open keeps counting, so the next morning every
// student saw it.
describe("the clock of a set that was left open", () => {
  const timer = read("src/components/practice/ExamTimer.tsx");
  const at = timer.indexOf("export function formatClock(");
  const js = ts.transpileModule(timer.slice(at, timer.indexOf("\n}\n", at) + 3), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const lifted: { formatClock?: (seconds: number) => string } = {};
  (vm.runInThisContext(`(function (exports) {\n${js}\n})`) as (e: typeof lifted) => void)(lifted);
  const clock = lifted.formatClock!;

  test("minutes and seconds, as ever, while there are fewer than a hundred minutes", () => {
    assert.equal(clock(0), "0:00");
    assert.equal(clock(9), "0:09");
    assert.equal(clock(41 * 60 + 32), "41:32");
    assert.equal(clock(99 * 60 + 59), "99:59");
  });

  test("hours and minutes from there, and hours alone from ten", () => {
    assert.equal(clock(100 * 60), "1h 40");
    assert.equal(clock(125 * 60 + 59), "2h 05");
    assert.equal(clock(599 * 60), "9h 59");
    assert.equal(clock(600 * 60), "10h");
    assert.equal(clock(1505 * 60 + 3), "25h");
  });

  test("it is never more than five characters wide, until a set is over 41 days old", () => {
    for (let minutes = 0; minutes < 1000 * 60; minutes += 7) {
      const shown = clock(minutes * 60 + 58);
      assert.ok(shown.replace(" ", "").length <= 5, `${minutes} minutes is written "${shown}"`);
    }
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
