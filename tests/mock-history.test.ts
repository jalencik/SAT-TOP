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

const ref = (id: string, status: MockSessionRef["status"], finishedAt: string | null): MockSessionRef => ({
  id,
  status,
  finishedAt,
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

  // An attempt ended by the expiry sweep without ever submitting a module has no
  // finish time at all. It is a real row and it is finished, so it is linkable -
  // but it is the OLDEST thing there, never the newest, or a student's real
  // result would be hidden behind an empty one.
  test("an attempt that never finished a module sorts oldest rather than newest", () => {
    const real = ref("real", "submitted", "2026-09-01T10:00:00.000Z");
    const neverStarted = ref("empty", "expired", null);
    assert.equal(pickLastFinished([neverStarted, real])?.id, "real");
    assert.equal(pickLastFinished([real, neverStarted])?.id, "real");
  });

  test("an attempt with no finish time is still better than no link at all", () => {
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

// ---------------------------------------------------------------------------
// THE ORDERING FIELD HAS TO BE A FIELD THAT IS ACTUALLY WRITTEN.
//
// The first version of this ordered finished attempts by mock_sessions.started_at.
// Measured on the live database on 2026-09-08:
//
//     status        rows   with started_at
//     in_progress     11         7
//     submitted       22         0        <-- every finished attempt
//
// Nothing writes started_at when a session is closed, so EVERY finished attempt
// tied at "no timestamp" and the answer fell through to the id tie-break - which
// compares uuids, and uuids carry no time. "View last result" therefore pointed
// at whichever of a student's attempts happened to have the largest uuid.
//
// That was not theoretical: seven students on the live database already have two
// or three finished attempts at the SAME mock.
//
// The original test suite passed anyway, because it asserted only that the
// tie-break was STABLE - the same rows always resolving the same way - and a
// stable wrong answer is still wrong. These tests assert the answer is RIGHT.
//
// The real finish time is max(mock_session_modules.submitted_at), which is
// populated on every finished attempt, and is what listMocks now supplies.

describe("ordering uses the time an attempt actually finished", () => {
  test("the most recent FINISH wins, not the largest id", () => {
    // Ids deliberately ordered opposite to the timestamps: if the tie-break is
    // deciding this, "zzz" wins and the test fails.
    const older = ref("zzz", "submitted", "2026-09-01T10:00:00.000Z");
    const newer = ref("aaa", "submitted", "2026-09-06T15:56:21.925Z");
    assert.equal(pickLastFinished([older, newer])?.id, "aaa");
    assert.equal(pickLastFinished([newer, older])?.id, "aaa");
  });

  test("three attempts at one mock resolve to the genuinely latest", () => {
    // The exact shape of user_3HfTDHNJvCJwNrTOjAPJhJ63gXz on the live database:
    // three finished attempts at mock 72fb0dc9.
    const first = ref("f9e1", "submitted", "2026-09-02T14:24:51.946Z");
    const second = ref("a505", "submitted", "2026-09-04T17:27:06.128Z");
    const third = ref("0679", "submitted", "2026-09-06T15:52:48.911Z");
    assert.equal(pickLastFinished([first, second, third])?.id, "0679");
    assert.equal(pickLastFinished([third, first, second])?.id, "0679");
    assert.equal(pickLastFinished([second, third, first])?.id, "0679");
  });

  test("a real finish always beats an attempt that has no finish time", () => {
    const real = ref("aaa", "submitted", "2026-09-01T10:00:00.000Z");
    const empty = ref("zzz", "expired", null);
    assert.equal(pickLastFinished([empty, real])?.id, "aaa");
    assert.equal(pickLastFinished([real, empty])?.id, "aaa");
  });
});
