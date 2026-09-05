import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  daysUntilDeadline,
  daysUntilExam,
  deadlineHasPassed,
  examHasPassed,
} from "@/lib/exam-countdown";

// The public exam-dates page (/sat-imtihon-sanalari) used to compare against
// 00:00 Tashkent, so on exam day it said "o'tib ketdi" from midnight - eight
// hours before the 08:00 start, on the one morning a student is most likely
// to open the page. These pin the rules the page now renders from:
//
//   * an exam is past only once 08:00 Asia/Tashkent on its date has passed;
//   * days-left is a Tashkent calendar-day count, so exam day itself is 0
//     ("bugun"), never negative and never "1 kun qoldi" at 07:59;
//   * a registration deadline is past once its date has ENDED in Tashkent.
//
// Uzbekistan has no daylight saving (none since 1992), so +05:00 is a constant
// and every instant below is written against it explicitly.

const at = (iso: string) => Date.parse(iso);
const EXAM = "2026-10-03";

describe("examHasPassed", () => {
  test("not past at midnight Tashkent on exam day (the bug that shipped)", () => {
    assert.equal(examHasPassed(EXAM, at("2026-10-03T00:00:00+05:00")), false);
  });
  test("not past at 07:59:59 Tashkent on exam day", () => {
    assert.equal(examHasPassed(EXAM, at("2026-10-03T07:59:59+05:00")), false);
  });
  test("past from 08:00:00 Tashkent on exam day", () => {
    assert.equal(examHasPassed(EXAM, at("2026-10-03T08:00:00+05:00")), true);
  });
  test("past the next day", () => {
    assert.equal(examHasPassed(EXAM, at("2026-10-04T12:00:00+05:00")), true);
  });
  test("not past the day before, even late at night", () => {
    assert.equal(examHasPassed(EXAM, at("2026-10-02T23:59:59+05:00")), false);
  });
});

describe("daysUntilExam", () => {
  test("exam day is 0 all morning, so the page can render 'bugun'", () => {
    assert.equal(daysUntilExam(EXAM, at("2026-10-03T00:00:00+05:00")), 0);
    assert.equal(daysUntilExam(EXAM, at("2026-10-03T07:59:00+05:00")), 0);
  });
  test("the evening before is 1, not 0 and not 2", () => {
    assert.equal(daysUntilExam(EXAM, at("2026-10-02T23:30:00+05:00")), 1);
    assert.equal(daysUntilExam(EXAM, at("2026-10-02T00:10:00+05:00")), 1);
  });
  test("a week out is 7", () => {
    assert.equal(daysUntilExam(EXAM, at("2026-09-26T12:00:00+05:00")), 7);
  });
  test("counts Tashkent days, not UTC days", () => {
    // 21:00 UTC on Oct 1 is already 02:00 Oct 2 in Tashkent -> 1 day, not 2.
    assert.equal(daysUntilExam(EXAM, at("2026-10-01T21:00:00Z")), 1);
  });
  test("never negative once the exam is behind us", () => {
    assert.equal(daysUntilExam(EXAM, at("2026-10-05T12:00:00+05:00")), 0);
  });
});

describe("registration deadlines", () => {
  const DEADLINE = "2026-09-19";
  test("not past during the deadline day in Tashkent", () => {
    assert.equal(deadlineHasPassed(DEADLINE, at("2026-09-19T00:00:00+05:00")), false);
    assert.equal(deadlineHasPassed(DEADLINE, at("2026-09-19T23:59:59+05:00")), false);
  });
  test("past from 00:00 Tashkent the following day", () => {
    assert.equal(deadlineHasPassed(DEADLINE, at("2026-09-20T00:00:00+05:00")), true);
  });
  test("still open at 19:30 UTC on the deadline day (that is 00:30 next day Tashkent - closed)", () => {
    // Spelled out because this is exactly the trap the page warns students
    // about: the deadline ends in Tashkent before it ends in the US.
    assert.equal(deadlineHasPassed(DEADLINE, at("2026-09-19T19:30:00Z")), true);
    assert.equal(deadlineHasPassed(DEADLINE, at("2026-09-19T18:30:00Z")), false);
  });
  test("deadline day itself is 0 days left; the day before is 1", () => {
    assert.equal(daysUntilDeadline(DEADLINE, at("2026-09-19T15:00:00+05:00")), 0);
    assert.equal(daysUntilDeadline(DEADLINE, at("2026-09-18T15:00:00+05:00")), 1);
  });
  test("never negative once the deadline has ended", () => {
    assert.equal(daysUntilDeadline(DEADLINE, at("2026-09-25T15:00:00+05:00")), 0);
  });
});
