import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pickLastFinished, type MockSessionRef } from "../src/lib/mock-history";

// THE RESULT OF A 2h14m EXAM SURVIVES PRESSING "TAKE AGAIN".
//
// listMocks surfaces exactly ONE session per mock and lets an in_progress
// attempt win it, so the card can always offer "Resume". That is right for the
// button. It was wrong for the result: the "View results" link on the card is
// shown only when the surfaced session is finished, so the moment a student
// pressed "Take again" - which inserts a new in_progress session - their
// previous score stopped being reachable from anywhere in the application.
//
// The score was never deleted. It sat in the database with no route to it, and
// the student had no way to know that. Now that a finished score is banked and
// no longer drifts (migration 20260908120000), losing the route to it is the
// only thing still standing between a student and their own history.
//
// This picks which finished attempt the card should link to, independently of
// which attempt owns the button.

const ref = (id: string, status: MockSessionRef["status"], started_at: string | null): MockSessionRef => ({
  id,
  status,
  started_at,
});

describe("choosing the result a mock card should link to", () => {
  test("a student who has never finished this mock has nothing to link to", () => {
    assert.equal(pickLastFinished([]), null);
    assert.equal(pickLastFinished([ref("a", "in_progress", null)]), null);
  });

  test("a single finished attempt is the one", () => {
    const done = ref("a", "submitted", "2026-09-01T10:00:00.000Z");
    assert.equal(pickLastFinished([done]), done);
  });

  // The bug, stated as a test: this is exactly the shape of the rows after a
  // student presses "Take again".
  test("a finished attempt is still found while a newer attempt is running", () => {
    const done = ref("old", "submitted", "2026-09-01T10:00:00.000Z");
    const running = ref("new", "in_progress", null);
    assert.equal(pickLastFinished([running, done])?.id, "old");
  });

  // The same shape once the student has actually pressed Start on the retake,
  // so the running attempt carries a started_at NEWER than the finished one.
  // This is the case that fails if in_progress is merely sorted rather than
  // excluded, and it is the one production will see most.
  test("a running attempt never wins the link, even when it is the newest row", () => {
    const done = ref("old", "submitted", "2026-09-01T10:00:00.000Z");
    const running = ref("new", "in_progress", "2026-09-07T10:00:00.000Z");
    assert.equal(pickLastFinished([done, running])?.id, "old");
    assert.equal(pickLastFinished([running, done])?.id, "old");
  });

  test("the most recent finished attempt wins, whatever order the rows arrive in", () => {
    const first = ref("first", "submitted", "2026-09-01T10:00:00.000Z");
    const second = ref("second", "submitted", "2026-09-05T10:00:00.000Z");
    const third = ref("third", "expired", "2026-09-03T10:00:00.000Z");
    assert.equal(pickLastFinished([first, second, third])?.id, "second");
    assert.equal(pickLastFinished([third, second, first])?.id, "second");
    assert.equal(pickLastFinished([second, first, third])?.id, "second");
  });

  // An attempt ended by the expiry sweep without ever starting a module has no
  // started_at at all. It is a real row and it is finished, so it is linkable -
  // but it is the OLDEST thing there, never the newest, or a student's real
  // result would be hidden behind an empty one.
  test("an attempt that never started sorts oldest rather than newest", () => {
    const real = ref("real", "submitted", "2026-09-01T10:00:00.000Z");
    const neverStarted = ref("empty", "expired", null);
    assert.equal(pickLastFinished([neverStarted, real])?.id, "real");
    assert.equal(pickLastFinished([real, neverStarted])?.id, "real");
  });

  test("an attempt that never started is still better than no link at all", () => {
    const neverStarted = ref("empty", "expired", null);
    assert.equal(pickLastFinished([neverStarted])?.id, "empty");
  });

  // Not a claim that ids carry time - uuids do not. It is a claim that the
  // same rows always produce the same link, so a card cannot flip between two
  // results across reloads.
  test("two attempts with identical timestamps resolve the same way every time", () => {
    const a = ref("aaa", "submitted", "2026-09-01T10:00:00.000Z");
    const b = ref("bbb", "submitted", "2026-09-01T10:00:00.000Z");
    const forwards = pickLastFinished([a, b])?.id;
    const backwards = pickLastFinished([b, a])?.id;
    assert.equal(forwards, backwards);
  });

  test("the input array is not reordered underneath the caller", () => {
    const rows = [
      ref("first", "submitted", "2026-09-01T10:00:00.000Z"),
      ref("second", "submitted", "2026-09-05T10:00:00.000Z"),
    ];
    const before = rows.map((r) => r.id).join(",");
    pickLastFinished(rows);
    assert.equal(rows.map((r) => r.id).join(","), before);
  });
});
