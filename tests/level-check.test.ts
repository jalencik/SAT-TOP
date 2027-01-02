import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVEL_QUESTIONS, levelLine, levelResult } from "../src/lib/level-check";

test("level check: five questions, each with four choices and an answer among them", () => {
  assert.equal(LEVEL_QUESTIONS.length, 5);
  for (const q of LEVEL_QUESTIONS) {
    assert.equal(q.choices.length, 4, q.id);
    assert.ok(q.answer >= 0 && q.answer < q.choices.length, q.id);
    assert.equal(new Set(q.choices).size, 4, `${q.id} has two equal choices`);
    assert.ok(q.why.length > 0, q.id);
    assert.ok(q.whyUz.length > 0, q.id);
  }
});

test("level check: none right is base camp, all right is near the summit", () => {
  const none = levelResult(LEVEL_QUESTIONS.map(() => null));
  assert.equal(none.correct, 0);
  assert.equal(none.stage, "base");
  const all = levelResult(LEVEL_QUESTIONS.map((q) => q.answer));
  assert.equal(all.correct, 5);
  assert.equal(all.stage, "summit");
  assert.ok(all.score > none.score);
});

test("level check: the band stays on the SAT scale and holds the middle", () => {
  for (let mask = 0; mask < 32; mask++) {
    const picks = LEVEL_QUESTIONS.map((q, i) => ((mask >> i) & 1 ? q.answer : (q.answer + 1) % 4));
    const r = levelResult(picks);
    assert.ok(r.low >= 400 && r.high <= 1600);
    assert.ok(r.low <= r.score && r.score <= r.high);
    assert.ok(r.height > 0 && r.height <= 1);
    assert.equal(r.score % 10, 0);
    assert.ok(levelLine(r).length > 0);
  }
});

test("level check: a harder right answer is worth more than an easier one", () => {
  const only = (i: number) => levelResult(LEVEL_QUESTIONS.map((q, j) => (j === i ? q.answer : null))).score;
  const easy = LEVEL_QUESTIONS.findIndex((q) => q.level === "easy");
  const hard = LEVEL_QUESTIONS.findIndex((q) => q.level === "hard");
  assert.ok(only(hard) > only(easy));
});
