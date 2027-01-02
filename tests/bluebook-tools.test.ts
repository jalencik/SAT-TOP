import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// Bluebook's tools that the mock gained on Jan 2 2027: the five-minute alert,
// the line reader, the section's directions and the test-day note on Check
// your work. What each is for is written beside it; this holds the wiring.
const read = (p: string) => readFileSync(path.join(__dirname, "..", p), "utf8");
const screen = read("src/components/mock/ExamScreen.tsx");
const menu = read("src/components/practice/MoreMenu.tsx");
const reader = read("src/components/mock/LineReader.tsx");

test("the mock's More menu offers Directions and the line reader, and practice's does not", () => {
  assert.match(screen, /onDirections=\{\(\) => setDirectionsOpen\(true\)\}/);
  assert.match(screen, /lineReader=\{\{ on: lineReaderOn/);
  assert.match(menu, /\{onDirections && \(/);
  assert.match(menu, /\{lineReader && \(/);
});

test("the five-minute alert is said once, when the last five minutes start, and goes by itself", () => {
  assert.match(screen, /onLastMinutes=\{\(\) => setFiveMinuteAlert\(true\)\}/);
  assert.match(screen, /if \(lastMinutes && !startedInLastMinutes\.current\)/);
  assert.match(screen, /setTimeout\(\(\) => setFiveMinuteAlert\(false\), FIVE_MINUTE_ALERT_MS\)/);
});

test("the line reader's controls are 44px, and the dimmed parts take no taps", () => {
  assert.equal((reader.match(/h-11 w-11/g) ?? []).length, 2);
  assert.match(reader, /pointer-events-none fixed inset-0/);
});

test("Check your work says what test day does differently", () => {
  assert.match(screen, /On test day, you cannot move on to the next module until its time is up\./);
});
