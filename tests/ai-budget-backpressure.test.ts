import { test, describe, after } from "node:test";
import assert from "node:assert/strict";

// THE OUTAGE THAT COULD BE TAPPED THROUGH.
//
// All four AI ceilings are enforced by COUNTING rows in ai_explain_requests
// (src/lib/ai-budget.ts). One row is written before the provider is called, and
// the count of rows around it decides whether that call is allowed. So a row
// that is not there is a call that never happened, as far as every ceiling in
// this app is concerned.
//
// Until this test existed, a FAILED provider call deleted its own row. Read
// that with the numbers next to it:
//
//   * src/lib/groq.ts's own note puts the free tier at roughly TWO concurrent
//     students, and calls 429 "the expected failure at this scale".
//   * the owner is inviting up to 300 students (see AI_GLOBAL_PER_DAY's note).
//   * AI_GLOBAL_PER_MINUTE, the platform burst guard, exists precisely to turn
//     that spike into a calm refusal with the official rationale still on
//     screen, instead of an unpredictable provider failure that also takes
//     Vocabulary's Activate grading down with it.
//
// Put together: the moment Groq starts refusing, 300 students tap "Try again",
// every attempt hands its row straight back, the burst guard counts zero, and
// every single tap goes upstream to a provider that is already refusing. The
// one brake in the building released itself at the exact moment it was needed.
// That is the behaviour these tests pin down.
//
// These are real tests, not source-text assertions: ai-budget.ts is driven
// against a fake PostgREST answering over fetch, so what is asserted is what
// the module actually WRITES and DELETES - the same approach
// tests/client-errors.test.ts takes with the error recorder.

// ------------------------------------------------- a fake database over fetch

// Frozen so the minute window cannot move underneath the test. ai-budget.ts
// asks Date.now() which minute it is, and a run that happened to straddle :59
// would drop rows out of that window for reasons that have nothing to do with
// the behaviour under test.
const FROZEN_NOW = Date.parse("2026-09-08T09:30:20.000Z");
const realDateNow = Date.now;
Date.now = () => FROZEN_NOW;

type LedgerRow = {
  id: string;
  user_id: string;
  question_id: string | null;
  requested_at: string;
};

const ledger: LedgerRow[] = [];
const refusals: { user_id: string; reason: string }[] = [];
let nextRowId = 1;
// Each insert lands a millisecond after the last, which is what a real table
// does and what makes "how many rows were filed at or before mine?" answer
// 1, 2, 3... instead of collapsing every row into one tie.
let insertOffsetMs = 0;

function matchesFilters(row: LedgerRow, url: URL): boolean {
  for (const [column, expression] of url.searchParams) {
    if (column === "select") continue;
    const value = String((row as unknown as Record<string, unknown>)[column] ?? "");
    if (expression.startsWith("eq.")) {
      if (value !== expression.slice(3)) return false;
    } else if (expression.startsWith("gte.")) {
      if (value < expression.slice(4)) return false;
    } else if (expression.startsWith("lte.")) {
      if (value > expression.slice(4)) return false;
    } else {
      throw new Error(`the fake database does not know the filter ${column}=${expression}`);
    }
  }
  return true;
}

const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const href =
    typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
  const url = new URL(href);
  const method = (init?.method ?? "GET").toUpperCase();
  const table = url.pathname.replace("/rest/v1/", "");

  if (table === "ai_refusals" && method === "POST") {
    refusals.push(JSON.parse(String(init?.body)));
    return new Response(null, { status: 201 });
  }
  if (table !== "ai_explain_requests") {
    throw new Error(`the fake database was asked for an unexpected table: ${table}`);
  }

  if (method === "POST") {
    const body = JSON.parse(String(init?.body)) as { user_id: string; question_id: string | null };
    const row: LedgerRow = {
      id: `row-${nextRowId++}`,
      user_id: body.user_id,
      question_id: body.question_id,
      requested_at: new Date(FROZEN_NOW + insertOffsetMs++).toISOString(),
    };
    ledger.push(row);
    return new Response(JSON.stringify({ id: row.id, requested_at: row.requested_at }), {
      status: 201,
      headers: { "content-type": "application/json" },
    });
  }

  // head:true - PostgREST answers the count in a header and sends no body.
  if (method === "HEAD") {
    const count = ledger.filter((row) => matchesFilters(row, url)).length;
    return new Response(null, { status: 200, headers: { "content-range": `*/${count}` } });
  }

  if (method === "DELETE") {
    for (let i = ledger.length - 1; i >= 0; i -= 1) {
      if (matchesFilters(ledger[i], url)) ledger.splice(i, 1);
    }
    return new Response(null, { status: 204 });
  }

  throw new Error(`the fake database does not handle ${method}`);
}) as typeof fetch;

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fake-project.supabase.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key-that-never-leaves-this-test";

after(() => {
  Date.now = realDateNow;
  globalThis.fetch = realFetch;
});

function reset(): void {
  ledger.length = 0;
  refusals.length = 0;
  insertOffsetMs = 0;
}

// Imported below the fake on purpose. The Supabase client is built on first
// use rather than at import time, so installing the fake first is what puts it
// in front of every query this module makes.
import { consumeAiBudget } from "@/lib/ai-budget";
import { AI_GLOBAL_PER_MINUTE } from "@/lib/ai-explain-limits";

describe("the platform burst guard survives the outage it exists for", () => {
  test("a call that reached Groq and failed still counts toward the minute", async () => {
    reset();

    // Thirty different students, one call each, inside one minute - so no
    // per-student ceiling can be what refuses anybody here. Every call fails
    // AT THE PROVIDER, and says so, exactly the way src/lib/ai-explain.ts now
    // does: grant.release(result.reason).
    //
    // Passing the real reason is the whole point of this test. An earlier
    // version called a bare grant.release() and passed - but that only pinned
    // what an OMITTED outcome does, which is deliberately the forgiving case
    // (a caller that has not been told what happened must not be able to
    // charge anyone). Charging is reserved for a caller that knows a request
    // reached Groq, so the test has to be that caller.
    const PROVIDER_FAILURES = ["rate_limited", "upstream", "network", "empty"] as const;
    for (let i = 0; i < AI_GLOBAL_PER_MINUTE; i += 1) {
      const grant = await consumeAiBudget({
        userId: `student-${i}`,
        feature: "explain",
        questionId: "q-1",
      });
      assert.equal(
        grant.allowed,
        true,
        `call ${i + 1} of ${AI_GLOBAL_PER_MINUTE} was refused before the ceiling was reached`
      );
      // Rotated through every failure mode groq.ts can report after the
      // request has gone out, so no single reason can be the one that happens
      // to work.
      if (grant.allowed) await grant.release(PROVIDER_FAILURES[i % PROVIDER_FAILURES.length]);
    }

    assert.equal(
      ledger.length,
      AI_GLOBAL_PER_MINUTE,
      "each of these calls reached Groq and spent real account capacity, so each must leave " +
        "its row behind - a deleted row is a call the burst guard cannot see"
    );

    // The 31st student in the same minute. WE must be the ones who refuse
    // them, calmly, rather than Groq refusing them unpredictably.
    const overTheEdge = await consumeAiBudget({
      userId: "student-late",
      feature: "explain",
      questionId: "q-1",
    });
    assert.equal(
      overTheEdge.allowed,
      false,
      "the platform is already 30-for-30 in this minute and every one of them failed upstream; " +
        "letting a 31st through is the stampede this ceiling was built to stop"
    );
    if (!overTheEdge.allowed) {
      assert.equal(
        overTheEdge.reason,
        "global_minute",
        "the platform is busy - telling this student they personally asked too often is a lie"
      );
    }

    // A REFUSED call sends nothing, so it must not leave a row of its own -
    // otherwise one refusal would seed the next and the minute would never
    // recover.
    assert.equal(
      ledger.length,
      AI_GLOBAL_PER_MINUTE,
      "the refused call never left the server, so it must hand its own row straight back"
    );
  });

  test("a stop before the request is built still hands the allowance back", async () => {
    reset();

    const grant = await consumeAiBudget({
      userId: "student-a",
      feature: "explain",
      questionId: "q-1",
    });
    assert.equal(grant.allowed, true);
    // No API key configured, so groq.ts returns before it builds a request:
    // nothing was sent, nothing was spent, nobody is charged.
    if (grant.allowed) await grant.release("not_configured");

    assert.equal(
      ledger.length,
      0,
      "nothing left this server, so this student must not be charged for it"
    );
  });

  test("releasing twice hands back one allowance, not two", async () => {
    reset();

    const grant = await consumeAiBudget({
      userId: "student-b",
      feature: "ask",
      questionId: "q-2",
    });
    assert.equal(grant.allowed, true);
    if (grant.allowed) {
      await grant.release("no_rationale");
      await grant.release("no_rationale");
    }

    const second = await consumeAiBudget({
      userId: "student-b",
      feature: "ask",
      questionId: "q-2",
    });
    assert.equal(second.allowed, true, "the second attempt is still inside every ceiling");
    assert.equal(ledger.length, 1, "a double release must not delete a row it did not write");
  });
});
