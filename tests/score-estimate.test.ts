import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { estimateScore, scoreTier } from "@/lib/score-estimate";
import type { FinishedModule } from "@/lib/mock-session";

// The score a student plans their year around. estimateScore has a deep
// harness in scripts/verify-score-model.ts; these tests pin only the two
// contracts everything else relies on - the tier boundaries the dashboard
// colours by, and the refusal to estimate from an incomplete attempt.

describe("scoreTier", () => {
  test("section boundaries at 350, 500 and 650", () => {
    assert.equal(scoreTier(349).tier, "red");
    assert.equal(scoreTier(350).tier, "orange");
    assert.equal(scoreTier(499).tier, "orange");
    assert.equal(scoreTier(500).tier, "yellow");
    assert.equal(scoreTier(649).tier, "yellow");
    assert.equal(scoreTier(650).tier, "green");
    assert.equal(scoreTier(800).tier, "green");
  });

  test("total boundaries are exactly double", () => {
    assert.equal(scoreTier(699, "total").tier, "red");
    assert.equal(scoreTier(700, "total").tier, "orange");
    assert.equal(scoreTier(1000, "total").tier, "yellow");
    assert.equal(scoreTier(1300, "total").tier, "green");
  });
});

describe("estimateScore refuses incomplete attempts", () => {
  const mod = (section: "rw" | "math", moduleNo: 1 | 2): FinishedModule =>
    ({ section, moduleNo } as unknown as FinishedModule);

  test("null when a module is missing", () => {
    const three = [mod("rw", 1), mod("rw", 2), mod("math", 1)];
    assert.equal(estimateScore(three, [], new Map()), null);
  });

  test("null when a section has no responses at all", () => {
    const four = [mod("rw", 1), mod("rw", 2), mod("math", 1), mod("math", 2)];
    assert.equal(estimateScore(four, [], new Map()), null);
  });
});
