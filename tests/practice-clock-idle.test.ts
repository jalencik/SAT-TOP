import { test } from "node:test";
import assert from "node:assert/strict";
import { elapsedSecondsSince } from "../src/lib/practice-elapsed";

// The owner's screenshot, Dec 26: a Question Bank set read "45h" on its clock.
test("a run left open for two days does not resume two days in", () => {
  const start = "2026-12-24T10:00:00Z";
  const lastMove = "2026-12-24T10:20:00Z";
  const now = Date.parse("2026-12-26T09:00:00Z");
  assert.equal(elapsedSecondsSince(start, 0, lastMove, now), 20 * 60);
});

test("a run being worked on keeps counting to now", () => {
  const start = "2026-12-26T08:00:00Z";
  const lastMove = "2026-12-26T08:58:00Z";
  const now = Date.parse("2026-12-26T09:00:00Z");
  assert.equal(elapsedSecondsSince(start, 0, lastMove, now), 60 * 60);
});

test("no last move on the row falls back to the wall clock", () => {
  const now = Date.parse("2026-12-26T09:00:00Z");
  assert.equal(elapsedSecondsSince("2026-12-26T08:30:00Z", 0, null, now), 30 * 60);
});
