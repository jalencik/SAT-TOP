import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
// These files explain themselves at length, and the comments name the very
// identifiers being asserted on. Counting occurrences without stripping them
// counts the prose too.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// A RATE LIMIT THAT COUNTS FIRST AND INSERTS AFTERWARDS IS NOT A RATE LIMIT.
//
// submitBugReport used to SELECT count(*) of the student's recent rows, compare
// it to a ceiling, and then INSERT - with nothing in between. Requests that
// arrive together all read the same pre-insert count, all pass, and all write.
//
// The stakes are not "some junk rows". Every accepted bug report sends one
// email through Resend, into the ONE inbox the owner uses to find out that the
// site is broken - and he cannot read code to work out why it filled up. A few
// hundred parallel requests from a single signed-in account turned a
// 20-per-day ceiling into a few hundred emails.
//
// The fix is claim_rate_limit_slot (migration 20260908140000): a single
// INSERT ... ON CONFLICT DO UPDATE with both ceilings in the WHERE clause. The
// conflict path takes a row lock on that student's row, so concurrent calls
// serialise rather than race, and a refusal writes nothing.
//
// Measured against the live database on 2026-09-08, before and after:
//   50 simultaneous claims, spacing 1 per 60s  -> granted 1,  refused 49
//   60 simultaneous claims, ceiling 20 per day -> granted 20
//   after the short window expired             -> granted again
//
// These tests pin the SHAPE that makes that possible, because the race itself
// cannot be reproduced in a unit test.

describe("the bug-report limit is claimed atomically, not counted then written", () => {
  const src = stripComments(read("src/lib/bug-reports.ts"));
  const fn = src.slice(src.indexOf("export async function submitBugReport"));
  const body = fn.slice(0, fn.indexOf("\nexport ") > 0 ? fn.indexOf("\nexport ") : fn.length);

  test("it claims a slot before writing", () => {
    assert.ok(body.includes("claim_rate_limit_slot"), "submitBugReport must claim a slot");
  });

  test("it no longer counts its own table to decide", () => {
    // The exact shape of the bug: a head:true count of bug_reports used as a
    // gate. Any reappearance of that is the race coming back.
    const counts = body.match(/from\("bug_reports"\)[\s\S]{0,160}?count:\s*"exact"/g) || [];
    assert.equal(counts.length, 0, "the ceiling must not be decided by counting bug_reports");
  });

  test("a failed claim refuses rather than proceeding", () => {
    // Fail-closed. The limit guards a paid email channel and the owner's only
    // diagnostic inbox; an unreadable claim must not be read as permission.
    assert.ok(body.includes("claimError"), "the claim error must be handled");
    assert.ok(
      /if \(claimError\)[\s\S]{0,200}?ok:\s*false/.test(body),
      "a claim error must return ok:false, not fall through"
    );
  });

  test("both ceilings are claimed in one call", () => {
    // Two separate claims would let a request refused by the daily ceiling
    // consume the spacing slot first, so a student already over their daily
    // limit would ALSO be told to wait a minute.
    assert.equal((body.match(/claim_rate_limit_slot/g) || []).length, 1);
    assert.ok(body.includes("p_max_in_short"));
    assert.ok(body.includes("p_max_in_day"));
  });
});

describe("the claim function is server-only", () => {
  const migration = read("supabase/migrations/20260908140000_rate_limits_that_cannot_be_raced.sql");

  test("anon and authenticated cannot call it", () => {
    // Being able to burn your own limit is pointless; being able to burn
    // someone else's by passing their id is not.
    assert.match(migration, /revoke all on function public\.claim_rate_limit_slot/);
    assert.match(migration, /grant execute on function public\.claim_rate_limit_slot[\s\S]{0,80}to service_role/);
  });

  test("the table itself is revoked too", () => {
    assert.match(migration, /revoke all on table public\.rate_limit_slots from public, anon, authenticated/);
  });

  test("both windows are evaluated in the same WHERE", () => {
    const where = migration.slice(migration.indexOf("where (s.short_window_started_at"));
    assert.ok(where.includes("used_in_short_window < p_max_in_short"));
    assert.ok(where.includes("used_in_day_window < p_max_in_day"));
  });
});
