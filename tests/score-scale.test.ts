import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { scoreScale } from "../src/components/climb/score-scale";

// THE LINES BEHIND THE SCORES ON PERFORMANCE.
//
// A score that falls outside them is drawn outside the card, and two lines on
// the same height divide by zero, so both are tried for every pair of scores
// the SAT can give.

const steps = (lines: number[]) => lines.slice(1).map((line, i) => line - lines[i]);

describe("the lines behind the scores", () => {
  test("every two scores there can be stand inside them", () => {
    for (let low = 400; low <= 1600; low += 10) {
      for (let high = low; high <= 1600; high += 10) {
        const lines = scoreScale([high, low], null);
        const what = `${low} and ${high}: ${lines.join(", ")}`;
        assert.ok(lines[0] <= low && lines[lines.length - 1] >= high, `a score is outside the lines, ${what}`);
        assert.ok(lines[0] >= 400 && lines[lines.length - 1] <= 1600, `a line is no SAT score, ${what}`);
        assert.ok(lines.length >= 3 && lines.length <= 5, `too few or too many lines, ${what}`);
        assert.equal(new Set(steps(lines)).size, 1, `the lines are not evenly spaced, ${what}`);
        assert.ok([50, 100, 200, 400].includes(lines[1] - lines[0]), `not a round step, ${what}`);
      }
    }
  });

  test("the target is inside them too, above the scores or below", () => {
    assert.deepEqual(scoreScale([960, 1020, 1120], 1400), [800, 1000, 1200, 1400]);
    assert.deepEqual(scoreScale([1500], 1300), [1300, 1350, 1400, 1450, 1500]);
  });

  test("a small gain is a slope, not a flat line", () => {
    // On a scale from 400 to 1600, thirty points are two hundredths of it.
    const lines = scoreScale([1100, 1130], null);
    assert.ok(30 / (lines[lines.length - 1] - lines[0]) >= 0.25, `30 points on ${lines.join(", ")}`);
  });
});
