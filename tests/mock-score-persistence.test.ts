import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseStoredEstimate, shouldBankEstimate, type ScoreEstimate } from "../src/lib/score-estimate";

const ROOT_DIR = path.resolve(__dirname, "..");

// A SCORE, ONCE SHOWN, MUST NOT MOVE.
//
// The mock result screen recomputed its scaled score from scratch on every
// view, and one of its inputs - question_item_stats - is an aggregate over
// every student on the platform. That aggregate changes daily by design; it
// is what makes the estimate self-calibrating.
//
// The consequence, measured against the live model: the SAME answer sheet
// scored 1140 against an early stats table and 1240 once more students had
// answered the same items. Nothing about the student changed. They would open
// their result a week later and find a different number, with no explanation
// available to them and none available to the owner either.
//
// So the estimate is computed once, banked, and read back thereafter. The
// banked copy lives in a jsonb column, which means it can contain ANYTHING -
// a partial write, an older shape, a hand-edited row - and the results screen
// must survive all of that rather than throwing on a student who did nothing
// wrong. parseStoredEstimate is that gate: it either hands back a complete
// estimate or says no, and "no" simply means the score is computed and banked
// again.

const REAL: ScoreEstimate = {
  rw: { section: "rw", raw: 21, rawMax: 54, low: 540, high: 620, mid: 580, ability: 0.31 },
  math: { section: "math", raw: 30, rawMax: 44, low: 620, high: 700, mid: 660, ability: 0.88 },
  totalLow: 1160,
  totalHigh: 1320,
  totalMid: 1240,
  calibratedItems: 61,
  totalItems: 98,
};

describe("reading a banked score estimate back out of jsonb", () => {
  test("a complete estimate survives the round trip unchanged", () => {
    const stored = JSON.parse(JSON.stringify(REAL));
    assert.deepEqual(parseStoredEstimate(stored), REAL);
  });

  test("nothing banked yet is not an error, it is just nothing", () => {
    assert.equal(parseStoredEstimate(null), null);
    assert.equal(parseStoredEstimate(undefined), null);
  });

  test("a value that is not an object is rejected rather than trusted", () => {
    for (const junk of [0, 1240, "1240", true, [], "null"]) {
      assert.equal(parseStoredEstimate(junk), null, `accepted ${JSON.stringify(junk)}`);
    }
  });

  // The failure that would otherwise reach a student: a row missing one branch
  // renders a results screen that reads "NaN" or crashes on .mid of undefined.
  test("an estimate missing a section is rejected", () => {
    const noMath = { ...REAL } as Record<string, unknown>;
    delete noMath.math;
    assert.equal(parseStoredEstimate(noMath), null);
  });

  test("an estimate whose numbers are not numbers is rejected", () => {
    const stringy = JSON.parse(JSON.stringify(REAL));
    stringy.totalMid = "1240";
    assert.equal(parseStoredEstimate(stringy), null);

    const stringySection = JSON.parse(JSON.stringify(REAL));
    stringySection.rw.mid = null;
    assert.equal(parseStoredEstimate(stringySection), null);
  });

  // The two sections carry different score curves and different rawMax values,
  // so a blob whose branches were swapped would report Math's ability under
  // Reading and Writing. Each branch states which section it is; if it does
  // not say the expected one, the blob is not trusted.
  test("an estimate whose sections are mislabelled is rejected", () => {
    const swapped = JSON.parse(JSON.stringify(REAL));
    [swapped.rw, swapped.math] = [swapped.math, swapped.rw];
    assert.equal(parseStoredEstimate(swapped), null);

    const untagged = JSON.parse(JSON.stringify(REAL));
    delete untagged.math.section;
    assert.equal(parseStoredEstimate(untagged), null);
  });

  test("an estimate carrying a non-finite number is rejected", () => {
    // JSON cannot hold NaN, but jsonb reached by any other route can, and a
    // NaN total would render as "NaN" on the results screen.
    const broken = JSON.parse(JSON.stringify(REAL)) as ScoreEstimate;
    (broken as unknown as Record<string, unknown>).totalMid = Number.NaN;
    assert.equal(parseStoredEstimate(broken), null);
  });
});

describe("the results screen prefers the banked score over a fresh one", () => {
  const source = readFileSync(path.join(ROOT_DIR, "src/lib/mock-session.ts"), "utf8");

  test("mock-session reads the banked estimate before computing one", () => {
    assert.ok(
      source.includes("parseStoredEstimate"),
      "getExamState must consult the banked estimate, not recompute unconditionally"
    );
  });

  test("the banked estimate is read without being able to break a session read", () => {
    // SESSION_COLUMNS is what every single session read selects. Putting
    // score_estimate in there would make EVERY mock fail with a PostgREST
    // "column does not exist" until the migration is applied by hand - the
    // exact class of outage this release cannot afford. It is read separately
    // and softly instead.
    const columns = source.match(/const SESSION_COLUMNS = "[^"]*"/);
    assert.ok(columns, "SESSION_COLUMNS not found");
    assert.doesNotMatch(columns[0], /score_estimate/);
  });

  test("banking a score never overwrites one already banked", () => {
    assert.ok(
      /\.is\("score_estimate",\s*null\)/.test(source),
      "the persist write must be guarded so the first banked score wins"
    );
  });
});

// ---------------------------------------------------------------------------
// A DEGRADED SCORE MAY BE SHOWN. IT MAY NOT BE BANKED.
//
// readScoreInputs calls the question_item_stats RPC for calibration and then
// ignores statRows.error entirely. On any failure the stats Map is empty and
// estimateScore falls back to each question's published difficulty LABEL.
//
// That was the right trade while the score was recomputed on every view: a
// hiccup made today's number less precise, and tomorrow's view corrected it.
// Banking changed the stakes completely. The same hiccup now freezes the
// degraded number permanently, on the one screen a student plans their year
// around, with no re-score tool anywhere in the app and nothing on screen
// admitting it happened.
//
// So the two decisions are separated. SHOWING a score is unconditional - a
// student who finished a 2h14m exam is never told "no score, come back later".
// BANKING it requires the calibration input to have actually arrived.
//
// The failure is self-healing: nothing is banked, so the next view recomputes,
// and the first view with a healthy stats read is the one that sticks.

describe("what may be banked, and what may only be shown", () => {
  const ESTIMATE: ScoreEstimate = {
    rw: { section: "rw", raw: 33, rawMax: 54, low: 540, high: 560, mid: 550, ability: 0.62 },
    math: { section: "math", raw: 27, rawMax: 44, low: 500, high: 530, mid: 510, ability: 0.14 },
    totalLow: 1040,
    totalHigh: 1090,
    totalMid: 1060,
    calibratedItems: 3,
    totalItems: 98,
  };

  test("a healthy estimate is banked", () => {
    assert.equal(shouldBankEstimate(ESTIMATE, true), true);
  });

  test("an estimate computed without calibration is NOT banked", () => {
    // The student still sees it - that is the caller's job, not this
    // function's. This only refuses to make it permanent.
    assert.equal(shouldBankEstimate(ESTIMATE, false), false);
  });

  test("nothing is banked when there is no estimate", () => {
    // estimateScore returns null when it refuses to guess. Banking a refusal
    // would freeze the refusal in place.
    assert.equal(shouldBankEstimate(null, true), false);
    assert.equal(shouldBankEstimate(null, false), false);
  });
});

describe("the stats read is checked before its result is trusted", () => {
  const source = readFileSync(path.join(ROOT_DIR, "src/lib/mock-session.ts"), "utf8");

  test("question_item_stats errors are inspected, not discarded", () => {
    // The bug was `(statRows.data ?? [])` with statRows.error never read, so a
    // failed RPC was indistinguishable from "no question has five attempts yet".
    assert.ok(
      source.includes("statRows.error"),
      "the stats RPC error must be inspected before the estimate is banked"
    );
  });

  test("banking goes through shouldBankEstimate rather than a bare null check", () => {
    assert.ok(
      source.includes("shouldBankEstimate"),
      "resolveScoreEstimate must ask whether this estimate is bankable"
    );
  });
});
