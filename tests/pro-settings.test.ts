import { test } from "node:test";
import assert from "node:assert/strict";
import { liveHourIsAhead, parseLiveHour, parseScorePromise } from "@/lib/pro-settings";
import { fromTashkentLocal, toTashkentLocal } from "@/lib/pro-time";
import { DRAFT_PROMISE_TERMS, promiseProgress } from "@/lib/score-promise";

test("a lesson time typed in Tashkent is the right instant, and comes back the same", () => {
  assert.equal(fromTashkentLocal("2027-01-09", "19:00"), "2027-01-09T14:00:00.000Z");
  assert.deepEqual(toTashkentLocal("2027-01-09T14:00:00.000Z"), { date: "2027-01-09", time: "19:00" });
  assert.equal(fromTashkentLocal("2027-01-09", ""), null);
  assert.deepEqual(toTashkentLocal(null), { date: "", time: "" });
});

test("a stored live lesson is read carefully: no link that is not https, no date that is not a date", () => {
  assert.deepEqual(parseLiveHour(null), { startsAt: null, topic: "", teacher: "", link: "" });
  const hour = parseLiveHour({ startsAt: "2027-01-09T14:00:00.000Z", topic: " Hard circles ", teacher: "Ulug'bek", link: "javascript:alert(1)" });
  assert.equal(hour.link, "");
  assert.equal(hour.topic, "Hard circles");
  assert.equal(parseLiveHour({ startsAt: "soon" }).startsAt, null);
});

test("the lesson shows until two hours after it starts", () => {
  const hour = parseLiveHour({ startsAt: "2027-01-09T14:00:00.000Z" });
  assert.equal(liveHourIsAhead(hour, Date.parse("2027-01-09T15:59:00Z")), true);
  assert.equal(liveHourIsAhead(hour, Date.parse("2027-01-09T16:01:00Z")), false);
  assert.equal(liveHourIsAhead(parseLiveHour({}), Date.now()), false);
});

test("the promise is off unless it says on, and the draft says it is a draft", () => {
  assert.deepEqual(parseScorePromise(null), { on: false, terms: "" });
  assert.equal(parseScorePromise({ on: "yes" }).on, false);
  assert.match(DRAFT_PROMISE_TERMS, /^DRAFT/);
});

test("the promise tracker counts the climb and every mock, first and latest score in time order", () => {
  const mocks = [
    { title: "Mock 2", lastResultSessionId: "b", lastScore: 1250, lastFinishedAt: "2027-02-01T10:00:00Z" },
    { title: "Mock 1", lastResultSessionId: "a", lastScore: 1180, lastFinishedAt: "2027-01-01T10:00:00Z" },
    { title: "Mock 3", lastResultSessionId: null, lastScore: null, lastFinishedAt: null },
  ];
  const p = promiseProgress({ streakDays: 12, practicedToday: true, mocks });
  assert.deepEqual(
    { climbDone: p.climbDone, mocksDone: p.mocksDone, mocksTotal: p.mocksTotal, first: p.firstScore, last: p.lastScore, all: p.allDone },
    { climbDone: 12, mocksDone: 2, mocksTotal: 3, first: 1180, last: 1250, all: false }
  );
  assert.equal(promiseProgress({ streakDays: 30, practicedToday: true, mocks: mocks.slice(0, 2) }).allDone, true);
});
