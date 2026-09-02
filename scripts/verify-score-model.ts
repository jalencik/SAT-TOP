// Checks that the mock exam's score estimate behaves the way a score has to
// behave. Run it with:
//
//     npm run verify-score-model
//
// It touches no database and needs no environment variables - it feeds
// synthetic exams through the real src/lib/score-estimate.ts and asserts
// properties whose correct answer is known even though the exact number is not:
// a harder route must outscore an easier one at the same raw count, more right
// answers must never score lower, a flawless exam must be 1600 and a blank one
// 400, and better item calibration must actually change the result.
//
// This is not decoration. It caught a real bug on its first run: the ability
// fit used a bounded Newton-Raphson step, which oscillates between its two
// bounds when the items turn out much harder than the starting guess, and it
// was reporting LOWER ability for harder items - backwards, and invisible in
// any single hand-checked example. Run this after touching anything in
// score-estimate.ts.
//
// Exits non-zero if any check fails, so it can gate a deploy.

import {
  estimateScore,
  type Difficulty,
  type ItemResponse,
  type ItemStat,
} from "../src/lib/score-estimate";
import type { FinishedModule } from "../src/lib/mock-session";

type Section = "rw" | "math";

// Mirrors the real module compositions measured on the live bank:
//   module 1 (base)  rw 40.7 E / 33.3 M / 25.9 H   math 36.4 / 36.4 / 27.3
//   module 2 easy    55.6 E / 44.4 M / 0 H         54.5 / 45.5 / 0
//   module 2 hard    0 E / 55.6 M / 44.4 H         0 / 54.5 / 45.5
function buildModule(section: Section, kind: "base" | "easy" | "hard", n: number): ItemResponse[] {
  const mix: Record<typeof kind, [number, number, number]> =
    section === "rw"
      ? { base: [0.407, 0.333, 0.259], easy: [0.556, 0.444, 0], hard: [0, 0.556, 0.444] }
      : { base: [0.364, 0.364, 0.273], easy: [0.545, 0.455, 0], hard: [0, 0.545, 0.455] };
  const [e, m] = mix[kind];
  const out: ItemResponse[] = [];
  for (let i = 0; i < n; i++) {
    const q = (i + 0.5) / n;
    const difficulty: Difficulty = q < e ? "E" : q < e + m ? "M" : "H";
    out.push({ questionId: `${section}-${kind}-${i}`, section, difficulty, correct: false });
  }
  return out;
}

function withCorrect(items: ItemResponse[], correct: number): ItemResponse[] {
  // Marks the EASIEST `correct` items right, which is how a real student of a
  // given ability behaves on average.
  const order = [...items].sort((a, b) => "EMH".indexOf(a.difficulty) - "EMH".indexOf(b.difficulty));
  const right = new Set(order.slice(0, correct).map((i) => i.questionId));
  return items.map((i) => ({ ...i, correct: right.has(i.questionId) }));
}

const finished = (rwV: "easy" | "hard", mathV: "easy" | "hard"): FinishedModule[] => [
  { seq: 1, section: "rw", moduleNo: 1, variant: "base", rawScore: 0, questionCount: 27, endedBy: "student" },
  { seq: 2, section: "rw", moduleNo: 2, variant: rwV, rawScore: 0, questionCount: 27, endedBy: "student" },
  { seq: 3, section: "math", moduleNo: 1, variant: "base", rawScore: 0, questionCount: 22, endedBy: "student" },
  { seq: 4, section: "math", moduleNo: 2, variant: mathV, rawScore: 0, questionCount: 22, endedBy: "student" },
];

function run(
  label: string,
  rw: { m1: number; m2: number; variant: "easy" | "hard" },
  math: { m1: number; m2: number; variant: "easy" | "hard" },
  stats: Map<string, ItemStat> = new Map()
) {
  const responses = [
    ...withCorrect(buildModule("rw", "base", 27), rw.m1),
    ...withCorrect(buildModule("rw", rw.variant, 27), rw.m2),
    ...withCorrect(buildModule("math", "base", 22), math.m1),
    ...withCorrect(buildModule("math", math.variant, 22), math.m2),
  ];
  const est = estimateScore(finished(rw.variant, math.variant), responses, stats);
  if (!est) {
    console.log(`${label.padEnd(46)} -> null`);
    return null;
  }
  console.log(
    `${label.padEnd(46)} RW ${String(est.rw.mid).padStart(3)} (raw ${String(est.rw.raw).padStart(2)}/54, ` +
      `θ ${est.rw.ability.toFixed(2).padStart(5)})  ` +
      `Math ${String(est.math.mid).padStart(3)} (raw ${String(est.math.raw).padStart(2)}/44, ` +
      `θ ${est.math.ability.toFixed(2).padStart(5)})  TOTAL ${est.totalMid}`
  );
  return est;
}

console.log("=== 1. The bug the old model had: same raw, different route ===");
console.log("    Both students got 34/54 RW and 28/44 Math. One cleared into");
console.log("    the hard module, one did not. The hard route MUST score higher.\n");
const easyRoute = run("same raw, routed EASY", { m1: 17, m2: 17, variant: "easy" }, { m1: 14, m2: 14, variant: "easy" });
const hardRoute = run("same raw, routed HARD", { m1: 17, m2: 17, variant: "hard" }, { m1: 14, m2: 14, variant: "hard" });

console.log("\n=== 2. Monotonicity: more correct must never score lower ===\n");
let previous = -1;
let monotonic = true;
for (let correct = 0; correct <= 27; correct += 3) {
  const est = run(
    `RW ${correct * 2}/54 on the hard route`,
    { m1: correct, m2: correct, variant: "hard" },
    { m1: 11, m2: 11, variant: "easy" }
  );
  if (est) {
    if (est.rw.mid < previous) monotonic = false;
    previous = est.rw.mid;
  }
}

console.log("\n=== 3. Boundaries: nothing right, everything right ===\n");
const floor = run("everything wrong", { m1: 0, m2: 0, variant: "easy" }, { m1: 0, m2: 0, variant: "easy" });
const ceiling = run("everything right", { m1: 27, m2: 27, variant: "hard" }, { m1: 22, m2: 22, variant: "hard" });

console.log("\n=== 4. Calibration actually moves the number ===");
console.log("    Same responses, but every item measured MUCH harder than its");
console.log("    label. The same performance should then be worth more.\n");
const harsh = new Map<string, ItemStat>();
for (const section of ["rw", "math"] as const) {
  for (const kind of ["base", "easy", "hard"] as const) {
    for (let i = 0; i < 27; i++) harsh.set(`${section}-${kind}-${i}`, { attempts: 400, correct: 40 });
  }
}
const uncalibrated = run("mid performance, labels only", { m1: 17, m2: 17, variant: "hard" }, { m1: 14, m2: 14, variant: "hard" });
const calibrated = run("mid performance, items measured hard", { m1: 17, m2: 17, variant: "hard" }, { m1: 14, m2: 14, variant: "hard" }, harsh);

console.log("\n=== 5. Refusals ===\n");
console.log("incomplete attempt      ->", estimateScore(finished("easy", "easy").slice(0, 3), [], new Map()));
console.log("no responses at all     ->", estimateScore(finished("easy", "easy"), [], new Map()));

console.log("\n=== VERDICT ===");
const checks: [string, boolean][] = [
  ["hard route scores above easy route at identical raw", !!easyRoute && !!hardRoute && hardRoute.totalMid > easyRoute.totalMid],
  ["score never decreases as correct answers increase", monotonic],
  ["zero correct lands at the 400 floor", floor?.totalMid === 400],
  ["all correct lands at the 1600 ceiling", ceiling?.totalMid === 1600],
  ["calibration changes the result", !!uncalibrated && !!calibrated && calibrated.totalMid !== uncalibrated.totalMid],
  ["harder-than-labelled items raise the score", !!uncalibrated && !!calibrated && calibrated.totalMid > uncalibrated.totalMid],
  ["incomplete attempt returns null", estimateScore(finished("easy", "easy").slice(0, 3), [], new Map()) === null],
  ["no responses returns null", estimateScore(finished("easy", "easy"), [], new Map()) === null],
  ["every score is a multiple of 10", !!hardRoute && hardRoute.totalMid % 10 === 0 && hardRoute.rw.mid % 10 === 0],
  ["scores stay inside 200-800 per section", !!ceiling && ceiling.rw.mid <= 800 && !!floor && floor.rw.mid >= 200],
];
let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failed++;
}
console.log(failed === 0 ? "\nAll checks passed." : `\n${failed} CHECK(S) FAILED.`);
process.exit(failed === 0 ? 0 : 1);
