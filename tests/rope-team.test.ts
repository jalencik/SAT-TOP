import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CODE_LETTERS, makeCode, readCode, togetherDays } from "../src/lib/rope-math";

test("rope team: days together are the overlap of two streaks", () => {
  // Both practised today, 5 and 3 days in a row: 3 together.
  assert.equal(togetherDays({ streakDays: 5, practicedToday: true }, { streakDays: 3, practicedToday: true }), 3);
  // One is not done yet today: together counts up to yesterday.
  assert.equal(togetherDays({ streakDays: 5, practicedToday: true }, { streakDays: 3, practicedToday: false }), 3);
  assert.equal(togetherDays({ streakDays: 4, practicedToday: true }, { streakDays: 4, practicedToday: false }), 3);
  // A new rope: nobody has a streak.
  assert.equal(togetherDays({ streakDays: 0, practicedToday: false }, { streakDays: 0, practicedToday: false }), 0);
  // Both only today.
  assert.equal(togetherDays({ streakDays: 1, practicedToday: true }, { streakDays: 1, practicedToday: true }), 1);
  // Bad numbers do not go below zero.
  assert.equal(togetherDays({ streakDays: Number.NaN, practicedToday: true }, { streakDays: -3, practicedToday: true }), 1);
});

test("rope team: codes are six easy-to-read letters, and typing is forgiving", () => {
  for (let i = 0; i < 200; i++) {
    const code = makeCode();
    assert.match(code, /^[A-Z2-9]{6}$/);
    assert.ok([...code].every((ch) => CODE_LETTERS.includes(ch)));
    assert.equal(readCode(code.toLowerCase()), code);
    assert.equal(readCode(` ${code.slice(0, 3)}-${code.slice(3)} `), code);
  }
  assert.equal(readCode("ABC"), null);
  assert.equal(readCode("ABCDE0"), null); // 0 is never in a code
});

test("rope team: the tables are closed to everyone but the server", () => {
  const sql = readFileSync("supabase/migrations/20270102180000_a_rope_team_of_two.sql", "utf8");
  assert.match(sql, /revoke all on table public\.rope_teams from public, anon, authenticated/);
  assert.match(sql, /revoke all on table public\.rope_members from public, anon, authenticated/);
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.doesNotMatch(code, /\bgrant\b/i);
});

test("rope team: every read starts from the signed-in student's own row", () => {
  const src = readFileSync("src/lib/rope-team.ts", "utf8");
  assert.match(src, /\.eq\("user_id", me\)/);
  assert.match(src, /import "server-only"/);
});
