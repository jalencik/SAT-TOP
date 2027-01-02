import { test } from "node:test";
import assert from "node:assert/strict";
import { climbDay } from "@/lib/climb-day";

test("a student with no practice yet is on day 1, with nothing done", () => {
  assert.deepEqual(climbDay(0, false), { day: 1, done: 0, todayDone: false, summit: false });
});

test("practice today finishes today: day {streak}, and that many days done", () => {
  assert.deepEqual(climbDay(1, true), { day: 1, done: 1, todayDone: true, summit: false });
  assert.deepEqual(climbDay(17, true), { day: 17, done: 17, todayDone: true, summit: false });
});

test("not yet today: today is the next day, still to do", () => {
  assert.deepEqual(climbDay(16, false), { day: 17, done: 16, todayDone: false, summit: false });
});

test("the climb ends on the summit, and stays there while the streak runs", () => {
  assert.deepEqual(climbDay(30, true), { day: 30, done: 30, todayDone: true, summit: true });
  assert.deepEqual(climbDay(45, false), { day: 30, done: 30, todayDone: false, summit: true });
});

test("a count that could not be read is a fresh start, not a crash", () => {
  assert.deepEqual(climbDay(Number.NaN, false).day, 1);
  assert.deepEqual(climbDay(-3, false).day, 1);
});
