// The item-calibration grader, and the tie between its two copies.
//
// WHY THIS FILE EXISTS
// The mock score estimate is fed by public.question_item_stats(), which asks
// "of the students who met this item, how many got it right?". Answering that
// means grading, and the database was grading student-produced responses (SPR)
// by comparing the typed text to the stored answer text - the exact rule
// src/lib/answer-check.ts was rewritten to replace. Measured against the live
// bank on 2026-09-06: 84 of the 407 SPR questions have at least one entry that
// answer-check marks right and the old SQL text rule marked wrong (".25"
// against a row stored "0.25 or 1/4", "2/8" for a quarter, "0.5" against a row
// stored ".5 or 1/2"). Every one of those was a correct student counted as a
// wrong one inside the difficulty estimate that sets someone's score.
//
// The fix teaches the SQL the numeric rule, which means the rule now exists in
// two places. That is exactly the shape that rotted the first time - the old
// migration's comment said "if that function ever changes, this must change
// with it", and then answer-check.ts changed and the SQL did not. A comment
// cannot enforce that. This file can:
//
//   1. It pins the grading cases themselves against answer-check.ts, so the
//      cases the SQL has to satisfy are written down and checked.
//   2. It reads the migration's SQL and fails if the database is still text-
//      matching, if it stopped counting one response per student, or if
//      answer-check.ts has learned a number word the SQL has never heard of.
//
// The SQL cannot be executed from here (no database in the test run), so (2)
// asserts against the migration source the way tests/seo.test.ts and
// tests/strike-policy.test.ts assert page-level facts from source text.

import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { isAnswerCorrect } from "../src/lib/answer-check";

const MIGRATION = "supabase/migrations/20260906180000_item_stats_grade_spr_numerically.sql";
const migrationSql = readFileSync(MIGRATION, "utf8");
const answerCheckSource = readFileSync("src/lib/answer-check.ts", "utf8");
// The grader itself was written again on 2026-12-22, and the database runs the
// last one. The word tables and question_item_stats are still the first file's.
const newestGrader = readdirSync("supabase/migrations")
  .sort()
  .map((name) => readFileSync(`supabase/migrations/${name}`, "utf8").replace(/^\s*--.*$/gm, ""))
  .flatMap((sql) => sql.match(/create or replace function public\.spr_answer_is_correct[\s\S]*?\$fn\$;/g) ?? [])
  .at(-1);

// ---------------------------------------------------------------------------
// 1. The rule itself
// ---------------------------------------------------------------------------

// Real rows from the bank, and the entries a student actually types into the
// answer box. `true` means the exam would accept it, so both graders must.
// The `sqlTextRuleWouldSay` column records what the OLD database rule returned
// for the same pair - every row where the two columns differ is a score the
// old calibration got wrong.
const SPR_CASES: { given: string; stored: string; correct: boolean; sqlTextRuleWouldSay: boolean }[] = [
  // Leading zero, either direction. The bank is inconsistent about it and the
  // exam does not care.
  { given: ".25", stored: "0.25 or 1/4", correct: true, sqlTextRuleWouldSay: false },
  { given: "0.5", stored: ".5 or 1/2", correct: true, sqlTextRuleWouldSay: false },
  // Trailing zero.
  { given: "7.50", stored: "7.5 or 15/2", correct: true, sqlTextRuleWouldSay: false },
  // Fractions need not be reduced.
  { given: "2/8", stored: "0.25 or 1/4", correct: true, sqlTextRuleWouldSay: false },
  { given: "30/4", stored: "7.5 or 15/2", correct: true, sqlTextRuleWouldSay: false },
  // A fraction answered as its decimal, truncated or rounded at four digits.
  { given: ".2857", stored: "2/7", correct: true, sqlTextRuleWouldSay: false },
  { given: ".2858", stored: "2/7", correct: false, sqlTextRuleWouldSay: false },
  { given: "0.1765", stored: "3/17", correct: true, sqlTextRuleWouldSay: false },
  // Fewer than four digits has to be exact - .18 is wrong for 3/17 on the
  // real exam too.
  { given: ".18", stored: "3/17", correct: false, sqlTextRuleWouldSay: false },
  // The zero in front of the point is one of the four digits. The directions
  // printed on the exam accept 0.667 for 2/3 and refuse .667.
  { given: "0.667", stored: "2/3", correct: true, sqlTextRuleWouldSay: false },
  { given: ".667", stored: "2/3", correct: false, sqlTextRuleWouldSay: false },
  { given: "97.33", stored: "292/3", correct: true, sqlTextRuleWouldSay: false },
  { given: "97.3", stored: "292/3", correct: false, sqlTextRuleWouldSay: false },
  // Symbols are formatting, not meaning.
  { given: "$12", stored: "12", correct: true, sqlTextRuleWouldSay: false },
  { given: "3,540", stored: "3540", correct: true, sqlTextRuleWouldSay: false },
  { given: "1 / 2", stored: "0.5", correct: true, sqlTextRuleWouldSay: false },
  // English words in the bank. A typed number can never match these as text,
  // which is why eleven questions used to be unwinnable.
  { given: "1.1667", stored: "7 over 6", correct: true, sqlTextRuleWouldSay: false },
  { given: "7/6", stored: "7 over 6", correct: true, sqlTextRuleWouldSay: false },
  { given: "5/7", stored: "five sevenths", correct: true, sqlTextRuleWouldSay: false },
  { given: ".7143", stored: "five sevenths", correct: true, sqlTextRuleWouldSay: false },
  { given: "0.5", stored: "one half", correct: true, sqlTextRuleWouldSay: false },
  { given: "1/3", stored: "the fraction 1 over 3", correct: true, sqlTextRuleWouldSay: false },
  // Comma-separated alternative lists.
  { given: "8", stored: "7, 8, or 13", correct: true, sqlTextRuleWouldSay: false },
  { given: "9", stored: "7, 8, or 13", correct: false, sqlTextRuleWouldSay: false },
  // Plainly wrong answers stay wrong - the numeric rule must not be generous.
  { given: "5", stored: "7 over 6", correct: false, sqlTextRuleWouldSay: false },
  { given: "12", stored: "25.4", correct: false, sqlTextRuleWouldSay: false },
  { given: "", stored: "4", correct: false, sqlTextRuleWouldSay: false },
  // The pairs the old rule DID get right: identical text.
  { given: "22.4", stored: "22.4", correct: true, sqlTextRuleWouldSay: true },
  { given: "23", stored: "23", correct: true, sqlTextRuleWouldSay: true },
];

test("answer-check grades every SPR case the way the exam does", () => {
  for (const c of SPR_CASES) {
    assert.equal(
      isAnswerCorrect("spr", c.given, c.stored),
      c.correct,
      `"${c.given}" against "${c.stored}" should be ${c.correct ? "accepted" : "rejected"}`
    );
  }
});

test("the old SQL text rule disagreed with the exam on most of these", () => {
  // Not a test of the fix - a record of the damage, so nobody is tempted to
  // reintroduce text matching on the grounds that it is "close enough".
  const wrongUnderTextRule = SPR_CASES.filter((c) => c.correct !== c.sqlTextRuleWouldSay);
  assert.ok(
    wrongUnderTextRule.length >= 15,
    `expected the text rule to be wrong on many cases, it was wrong on ${wrongUnderTextRule.length}`
  );
  // Specifically: it never marked a correct-but-differently-written answer right.
  const correctButTextWrong = wrongUnderTextRule.filter((c) => c.correct);
  assert.ok(correctButTextWrong.length >= 15, "the damage is correct answers counted as wrong");
});

// ---------------------------------------------------------------------------
// 2. The tie to the database copy
// ---------------------------------------------------------------------------

test("the database no longer grades SPR answers by comparing text", () => {
  // The exact expression from 20260902070000 that this migration replaces.
  assert.ok(
    !/string_to_array\(\s*lower\(q\.correct_answer\)/.test(migrationSql),
    "question_item_stats is still splitting the stored answer as text to compare it"
  );
  assert.match(
    migrationSql,
    /public\.spr_answer_is_correct\(\s*ma\.choice\s*,\s*q\.correct_answer\s*\)/,
    "the mock branch must grade through the shared SQL grader"
  );
});

test("the database counts the digits of an answer the way answer-check does", () => {
  // The two used to agree with each other and not with the exam: both asked for
  // four digits AFTER the point, so 0.667 and 97.33 were marked wrong.
  assert.ok(newestGrader, "expected the grader's body");
  assert.match(newestGrader, /length\(regexp_replace\(r\.raw, '\\D', '', 'g'\)\)/, "it no longer counts every digit typed");
  assert.match(newestGrader, /s\.digits >= 4 and/);
  assert.doesNotMatch(newestGrader, /s\.decimals >= 4/, "the old rule is back");
  assert.match(answerCheckSource, /digits: s\.replace\(\/\\D\/g, ""\)\.length/, "answer-check counts something else now");
  assert.match(answerCheckSource, /student\.digits >= 4 &&/);
});

test("item stats count one response per student, not one per row", () => {
  // QB-02: a single student's repeated mock attempts used to be counted as
  // independent responses, so the five-response floor could be cleared by one
  // person and an item could be "calibrated" on an audience of one.
  assert.match(
    migrationSql,
    /distinct on \(\s*r\.question_id\s*,\s*r\.user_id\s*\)/,
    "the responses must be reduced to one row per (question, student)"
  );
  assert.match(migrationSql, /join mock_sessions ms on ms\.id = ma\.session_id/, "mock rows need their student");
});

test("the SQL grader knows every number word answer-check knows", () => {
  // The drift guard. If someone teaches answer-check.ts a new word, this fails
  // until the SQL learns it too - which is the enforcement the old "keep these
  // in step" comment could not provide.
  const block = (name: string): string => {
    const match = answerCheckSource.match(new RegExp(`${name}: Record<string, number> = \\{([\\s\\S]*?)\\};`));
    assert.ok(match, `could not find ${name} in src/lib/answer-check.ts`);
    return match![1];
  };
  const words = [...block("NUMBER_WORDS").matchAll(/([a-z]+):/g)].map((m) => m[1]);
  const ordinals = [...block("ORDINAL_WORDS").matchAll(/([a-z]+):/g)].map((m) => m[1]);

  assert.ok(words.length >= 25 && ordinals.length >= 20, "the word tables were not parsed");
  for (const w of [...words, ...ordinals]) {
    assert.ok(migrationSql.includes(`('${w}'`), `the SQL word tables are missing "${w}"`);
  }
});

test("the new functions are service_role only, like every other RPC", () => {
  // Same lockdown as 20260905120000: these take no session and check none, so
  // anon and authenticated must not be able to call them through PostgREST.
  for (const fn of [
    "public.spr_number_word(text)",
    "public.spr_ordinal_word(text)",
    "public.spr_answer_is_correct(text, text)",
    "public.question_item_stats(text[])",
  ]) {
    assert.ok(
      migrationSql.includes(`revoke all on function ${fn} from public, anon, authenticated;`),
      `${fn} is not revoked from anon/authenticated`
    );
    assert.ok(
      migrationSql.includes(`grant execute on function ${fn} to service_role;`),
      `${fn} is not granted to service_role`
    );
  }
});
