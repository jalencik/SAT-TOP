import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ERROR_RATE_WINDOW_MS,
  MAX_ANONYMOUS_PER_WINDOW,
  MAX_SIGNED_IN_PER_WINDOW,
  alreadyRecorded,
  errorWindowStart,
  recordServerError,
  withinErrorBudget,
} from "@/instrumentation";

// The rules that keep the error recorder from becoming the outage.
//
// Every one of these was WRONG in the code shipped on 2026-09-06, and the two
// worst were introduced by the hardening pass itself:
//
//   * the cap on writes was ONE SHARED BUCKET of 60 rows a minute counted
//     across everybody. reportClientError is a "use server" export, so an
//     anonymous caller with the action id out of the public bundle could sit
//     on that ceiling permanently - writing ~60 rows a minute of its own text
//     while SILENCING every genuine report from every real student. The cap
//     became a denial of service on the feature it was protecting.
//   * the anonymous dedupe keyed on the message, which an anonymous caller
//     writes, so varying one character made every report "new" again.
//   * src/instrumentation.ts wrote a row per failing server request and
//     obeyed none of it - and it is triggerable by anyone who can make any
//     route throw.
//   * and it matched a digest across ALL of history, so a failure today
//     silently overwrote an unrelated row from weeks ago instead of being
//     recorded at all. Digests are stable per error, so old rows keep
//     matching forever; only a time bound stops that.
//
// These are real unit tests, not source-text assertions: src/instrumentation.ts
// is a plain module (that is half the reason the shared guard lives there
// rather than in the "use server" file), so it can be driven directly against
// a fake database and asked what it actually WRITES. The handful of assertions
// against client-errors.ts at the bottom are text-based only because a "use
// server" module cannot be imported under the react-server condition - see the
// same note in tests/dashboard.test.ts.

// ---------------------------------------------------------------- fake table

type ErrorRow = {
  id: string;
  user_id: string | null;
  path: string;
  message: string;
  boundary: string;
  digest: string | null;
  server_message: string | null;
  created_at: string;
};

type Filter =
  | { op: "eq" | "neq" | "gt" | "is"; column: string; value: unknown }
  | { op: "not"; column: string; operator: string; value: unknown };

type Query = {
  kind: "select" | "insert" | "update";
  counting: boolean;
  head: boolean;
  filters: Filter[];
  orderColumn?: string;
  ascending?: boolean;
  limit?: number;
  payload?: Record<string, unknown>;
};

type Result = { data: ErrorRow[] | null; count: number | null; error: { message: string } | null };

interface Builder extends PromiseLike<Result> {
  select(columns: string, options?: { count?: "exact"; head?: boolean }): Builder;
  eq(column: string, value: unknown): Builder;
  neq(column: string, value: unknown): Builder;
  is(column: string, value: unknown): Builder;
  not(column: string, operator: string, value: unknown): Builder;
  gt(column: string, value: unknown): Builder;
  order(column: string, options?: { ascending?: boolean }): Builder;
  limit(n: number): Builder;
}

function field(row: ErrorRow, column: string): unknown {
  return (row as unknown as Record<string, unknown>)[column];
}

function matches(row: ErrorRow, filter: Filter): boolean {
  const value = field(row, filter.column);
  switch (filter.op) {
    case "eq":
      return value === filter.value;
    case "neq":
      return value !== filter.value;
    case "gt":
      return String(value) > String(filter.value);
    case "is":
      return filter.value === null ? value === null || value === undefined : value === filter.value;
    case "not":
      // The only form the code under test uses: not("user_id", "is", null).
      return !(value === null || value === undefined);
  }
}

// A Supabase stand-in with just enough PostgREST behaviour to answer "what did
// this function write?". Deliberately a real little table rather than a set of
// call recorders: a test that only checked which methods were called would
// pass on code that filtered on the wrong column.
class FakeErrors {
  rows: ErrorRow[];
  private nextId = 1;
  // A fixed clock, so a row this fake inserts lands inside the same window the
  // test is asking about. With `new Date()` here the suite passed or failed
  // depending on the time of day the machine ran it.
  private readonly now: string;

  constructor(rows: ErrorRow[] = [], now: string = new Date(NOW).toISOString()) {
    this.rows = rows;
    this.now = now;
  }

  private run(query: Query): Result {
    const matched = this.rows.filter((row) => query.filters.every((f) => matches(row, f)));
    if (query.kind === "select") {
      if (query.orderColumn) {
        const column = query.orderColumn;
        matched.sort((a, b) => String(field(a, column)).localeCompare(String(field(b, column))));
        if (query.ascending === false) matched.reverse();
      }
      const limited = query.limit === undefined ? matched : matched.slice(0, query.limit);
      return { data: query.head ? null : limited, count: query.counting ? matched.length : null, error: null };
    }
    if (query.kind === "update") {
      for (const row of matched) Object.assign(row, query.payload);
      return { data: null, count: null, error: null };
    }
    this.rows.push({
      id: `generated-${this.nextId++}`,
      created_at: this.now,
      user_id: null,
      path: "",
      message: "",
      boundary: "root",
      digest: null,
      server_message: null,
      ...(query.payload as Partial<ErrorRow>),
    });
    return { data: null, count: null, error: null };
  }

  // Arrow functions throughout, so `this` stays the instance without aliasing
  // it to a local (which the lint rules reject, and rightly).
  private builder(query: Query): Builder {
    const builder: Builder = {
      select: (columns, options) => {
        query.counting = options?.count === "exact";
        query.head = options?.head === true;
        return builder;
      },
      eq: (column, value) => {
        query.filters.push({ op: "eq", column, value });
        return builder;
      },
      neq: (column, value) => {
        query.filters.push({ op: "neq", column, value });
        return builder;
      },
      is: (column, value) => {
        query.filters.push({ op: "is", column, value });
        return builder;
      },
      not: (column, operator, value) => {
        query.filters.push({ op: "not", column, operator, value });
        return builder;
      },
      gt: (column, value) => {
        query.filters.push({ op: "gt", column, value });
        return builder;
      },
      order: (column, options) => {
        query.orderColumn = column;
        query.ascending = options?.ascending;
        return builder;
      },
      limit: (n) => {
        query.limit = n;
        return builder;
      },
      then: (onFulfilled, onRejected) => Promise.resolve(this.run(query)).then(onFulfilled, onRejected),
    };
    return builder;
  }

  get client(): SupabaseClient {
    return {
      // THE CLAIM, MODELLED RATHER THAN COUNTED.
      //
      // withinErrorBudget no longer counts rows - it claims a slot through
      // claim_rate_limit_slot, so the ceiling is enforced by Postgres and
      // cannot be raced. This fake stands in for that: it grants unless the
      // rows already in the table have reached the ceiling being claimed
      // against, which keeps every test in this file that is ABOUT something
      // else (dedupe, which row is written, what is recorded) working exactly
      // as it did, and keeps the one test that is about the budget honest.
      rpc: (fn: string, args: Record<string, unknown>) => {
        assert.equal(fn, "claim_rate_limit_slot", "the budget is claimed, never counted");
        const anon = args.p_kind === "client_error_anon";
        const inWindow = this.rows.filter(
          (r) => (anon ? r.user_id === null : r.user_id !== null)
        );
        const ceiling = Number(args.p_max_in_short);
        return Promise.resolve({ data: inWindow.length < ceiling, error: null });
      },
      from: (table: string) => {
        assert.equal(table, "client_errors", "these helpers only ever touch client_errors");
        return {
          select: (columns: string, options?: { count?: "exact"; head?: boolean }) =>
            this.builder({ kind: "select", counting: false, head: false, filters: [] }).select(columns, options),
          insert: (payload: Record<string, unknown>) =>
            this.builder({ kind: "insert", counting: false, head: false, filters: [], payload }),
          update: (payload: Record<string, unknown>) =>
            this.builder({ kind: "update", counting: false, head: false, filters: [], payload }),
        };
      },
    } as unknown as SupabaseClient;
  }
}

const NOW = Date.parse("2026-09-06T12:00:00.000Z");
const SINCE = errorWindowStart(NOW);
const secondsAgo = (n: number) => new Date(NOW - n * 1000).toISOString();

function row(overrides: Partial<ErrorRow>): ErrorRow {
  return {
    id: `row-${Math.random().toString(36).slice(2)}`,
    user_id: null,
    path: "/",
    message: "Something broke",
    boundary: "root",
    digest: null,
    server_message: null,
    created_at: secondsAgo(5),
    ...overrides,
  };
}

const anonRows = (n: number) => Array.from({ length: n }, () => row({ user_id: null }));
const signedInRows = (n: number) => Array.from({ length: n }, (_, i) => row({ user_id: `user_${i}` }));

// ---------------------------------------------------------- the two budgets

describe("an anonymous flood cannot silence a real student's error reports", () => {
  // THE ENFORCEMENT MOVED INTO POSTGRES, so these tests changed shape.
  //
  // withinErrorBudget used to SELECT count(*) of the recent rows and let the
  // caller insert afterwards, with nothing in between - so reports arriving
  // together all read the same pre-insert count, all passed, and all wrote. On
  // the one endpoint that needs no account, anyone able to make a route throw
  // could walk straight past the ceiling.
  //
  // It now claims a slot through claim_rate_limit_slot (migration
  // 20260908140000): one INSERT ... ON CONFLICT DO UPDATE whose conflict path
  // takes a row lock, so concurrent callers serialise. The ceiling, the window
  // and the partition between the two budgets are therefore enforced by the
  // database, and were measured there directly on 2026-09-08:
  //
  //     50 simultaneous claims against a ceiling of 1   -> exactly 1 granted
  //     60 simultaneous claims against a ceiling of 20  -> exactly 20 granted
  //     once the window expired                         -> granted again
  //
  // What is left for a unit test is what this function still decides: which
  // budget it is spending, which ceiling that budget gets, and what it does
  // when the claim cannot be read at all. Those are asserted below. Simulating
  // a count here would now be testing a fake rather than the rule.
  function fakeRpc(reply: { data: unknown; error: { message: string } | null }) {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const client = {
      rpc: (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        return Promise.resolve(reply);
      },
    } as unknown as SupabaseClient;
    return { client, calls };
  }

  test("a budget full of the OTHER kind of row is still open", async () => {
    // The partition, exercised through the fake's own accounting: a table full
    // of signed-in rows must not close the anonymous budget, or a real
    // student's errors could be silenced by their own.
    const signedHeavy = new FakeErrors(signedInRows(MAX_SIGNED_IN_PER_WINDOW + MAX_ANONYMOUS_PER_WINDOW));
    assert.equal(await withinErrorBudget(signedHeavy.client, "anonymous"), true);
    const anonHeavy = new FakeErrors(anonRows(MAX_SIGNED_IN_PER_WINDOW + MAX_ANONYMOUS_PER_WINDOW));
    assert.equal(await withinErrorBudget(anonHeavy.client, "signed-in"), true);
  });

  test("each budget claims its own slot, so one cannot spend the other's allowance", async () => {
    const anon = fakeRpc({ data: true, error: null });
    await withinErrorBudget(anon.client, "anonymous");
    const signed = fakeRpc({ data: true, error: null });
    await withinErrorBudget(signed.client, "signed-in");

    assert.equal(anon.calls[0].fn, "claim_rate_limit_slot");
    assert.notEqual(
      anon.calls[0].args.p_kind,
      signed.calls[0].args.p_kind,
      "a shared kind would let a signed-out flood consume a real student's allowance"
    );
  });

  test("each budget claims against its own ceiling", async () => {
    const anon = fakeRpc({ data: true, error: null });
    await withinErrorBudget(anon.client, "anonymous");
    const signed = fakeRpc({ data: true, error: null });
    await withinErrorBudget(signed.client, "signed-in");
    assert.equal(anon.calls[0].args.p_max_in_short, MAX_ANONYMOUS_PER_WINDOW);
    assert.equal(signed.calls[0].args.p_max_in_short, MAX_SIGNED_IN_PER_WINDOW);
  });

  test("the window it claims against is the window this file declares", async () => {
    // Two clocks for one window is how the count and the insert disagreed in
    // the first place; the database now owns it, computed from this constant.
    const anon = fakeRpc({ data: true, error: null });
    await withinErrorBudget(anon.client, "anonymous");
    assert.equal(anon.calls[0].args.p_short_window_secs, Math.round(ERROR_RATE_WINDOW_MS / 1000));
  });

  test("a refused claim is a spent budget", async () => {
    const refused = fakeRpc({ data: false, error: null });
    assert.equal(await withinErrorBudget(refused.client, "anonymous"), false);
  });

  test("a budget that cannot be measured is a budget that is spent", async () => {
    // Fails closed on purpose: this is the only thing between a public
    // endpoint and an unbounded table, so an unreadable claim must not be
    // read as "plenty of room".
    const broken = fakeRpc({ data: null, error: { message: "boom" } });
    assert.equal(await withinErrorBudget(broken.client, "anonymous"), false);
    const broken2 = fakeRpc({ data: null, error: { message: "boom" } });
    assert.equal(await withinErrorBudget(broken2.client, "signed-in"), false);
  });
});

// ------------------------------------------------------------- the dedupe

describe("a signed-out caller cannot multiply rows by changing the message", () => {
  test("a second anonymous report of the same page is a duplicate however it is worded", async () => {
    const db = new FakeErrors([row({ user_id: null, path: "/sat-mavzulari", boundary: "root", message: "A" })]);
    assert.equal(
      await alreadyRecorded(db.client, {
        path: "/sat-mavzulari",
        boundary: "root",
        message: "totally different text",
        userId: null,
        sinceIso: SINCE,
      }),
      true
    );
  });

  test("a different page or a different boundary is still a different report", async () => {
    const db = new FakeErrors([row({ user_id: null, path: "/sat-mavzulari", boundary: "root", message: "A" })]);
    assert.equal(
      await alreadyRecorded(db.client, { path: "/other", boundary: "root", message: "A", userId: null, sinceIso: SINCE }),
      false
    );
    assert.equal(
      await alreadyRecorded(db.client, {
        path: "/sat-mavzulari",
        boundary: "global",
        message: "A",
        userId: null,
        sinceIso: SINCE,
      }),
      false
    );
  });

  test("a signed-in student keeps the message in the key - two real failures on one page are two rows", async () => {
    const db = new FakeErrors([row({ user_id: "user_1", path: "/app", boundary: "app", message: "A" })]);
    assert.equal(
      await alreadyRecorded(db.client, { path: "/app", boundary: "app", message: "A", userId: "user_1", sinceIso: SINCE }),
      true
    );
    assert.equal(
      await alreadyRecorded(db.client, { path: "/app", boundary: "app", message: "B", userId: "user_1", sinceIso: SINCE }),
      false
    );
  });

  test("one student's report never suppresses another's, or an anonymous one", async () => {
    const db = new FakeErrors([
      row({ user_id: "user_1", path: "/app", boundary: "app", message: "A" }),
      row({ user_id: null, path: "/app", boundary: "app", message: "A" }),
    ]);
    assert.equal(
      await alreadyRecorded(db.client, { path: "/app", boundary: "app", message: "A", userId: "user_2", sinceIso: SINCE }),
      false
    );
  });
});

// ------------------------------------------------- the server-side recorder

describe("a server failure is recorded once, against the right row", () => {
  test("it fills in the browser's row for the same failure rather than adding one", async () => {
    const clientRow = row({ digest: "d1", message: "Server render failed (real message captured server-side)" });
    const db = new FakeErrors([clientRow]);
    await recordServerError(db.client, {
      digest: "d1",
      message: "profiles read timed out",
      path: "/app/mocks/[sessionId]",
      sinceIso: SINCE,
    });
    assert.equal(db.rows.length, 1, "filling in a message must not also insert a row");
    assert.equal(db.rows[0].server_message, "profiles read timed out");
  });

  test("an OLD row with the same digest is never overwritten - the failure is recorded as its own", async () => {
    // The bug this pins: the match ran across all of history with
    // `server_message is null`, and a digest is stable per error, so a
    // failure in September silently rewrote a row from August and left no
    // record that it had happened at all.
    const ancient = row({
      digest: "d1",
      created_at: new Date(NOW - 30 * 24 * 60 * 60 * 1000).toISOString(),
      server_message: null,
    });
    const db = new FakeErrors([ancient]);
    await recordServerError(db.client, {
      digest: "d1",
      message: "todays failure",
      path: "/app",
      sinceIso: SINCE,
    });
    assert.equal(ancient.server_message, null, "a row from weeks ago must be left exactly as it was");
    assert.equal(db.rows.length, 2, "todays failure must be recorded, not swallowed by an old row");
    assert.equal(db.rows[1].server_message, "todays failure");
    assert.equal(db.rows[1].digest, "d1");
  });

  test("with no matching row at all it records the failure nobody saw", async () => {
    const db = new FakeErrors([]);
    await recordServerError(db.client, { digest: "d9", message: "boom", path: "/app/x", sinceIso: SINCE });
    assert.equal(db.rows.length, 1);
    assert.equal(db.rows[0].path, "/app/x");
    assert.equal(db.rows[0].user_id, null);
  });

  test("the same route throwing over and over is one row for the window, not one per request", async () => {
    const db = new FakeErrors([]);
    for (let i = 0; i < 25; i++) {
      await recordServerError(db.client, { digest: "d2", message: "same failure", path: "/app", sinceIso: SINCE });
    }
    assert.equal(db.rows.length, 1, "25 requests to one broken route wrote 25 uncapped rows before this");
  });

  test("it spends the anonymous budget, so it can no longer bypass every cap", async () => {
    // It is anonymously triggerable: any request to any route that throws
    // reaches it, with no session and no cookie.
    const db = new FakeErrors(anonRows(MAX_ANONYMOUS_PER_WINDOW));
    await recordServerError(db.client, { digest: "fresh", message: "boom", path: "/app", sinceIso: SINCE });
    assert.equal(db.rows.length, MAX_ANONYMOUS_PER_WINDOW, "no row may be inserted once the budget is gone");
  });

  test("but filling in a message it already has a row for is never charged to the budget", async () => {
    // The whole reason this file exists is that React hides the real message
    // from the browser. Losing it because the table was busy would be the
    // wrong saving - and it adds no row.
    const rows = anonRows(MAX_ANONYMOUS_PER_WINDOW);
    rows[0] = row({ user_id: null, digest: "d3", server_message: null });
    const db = new FakeErrors(rows);
    await recordServerError(db.client, { digest: "d3", message: "the real one", path: "/app", sinceIso: SINCE });
    assert.equal(db.rows.length, MAX_ANONYMOUS_PER_WINDOW);
    assert.equal(db.rows[0].server_message, "the real one");
  });
});

// ------------------------------------------- the caller, asserted from text

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("both writers to client_errors go through the same guard", () => {
  const clientErrors = stripComments(read("src/lib/client-errors.ts"));

  test("reportClientError asks the shared budget before it writes", () => {
    // Not a shape assertion for its own sake: this module cannot be imported
    // under the react-server condition (it is "use server"), and a second,
    // private copy of the cap is exactly the drift that let instrumentation.ts
    // bypass every limit for a day.
    assert.match(clientErrors, /withinErrorBudget\(\s*supabase\s*,\s*userId\s*\?\s*"signed-in"\s*:\s*"anonymous"/);
    assert.match(clientErrors, /alreadyRecorded\(/);
    assert.doesNotMatch(
      clientErrors,
      /MAX_PER_WINDOW_GLOBAL/,
      "the single shared ceiling is gone; the split budgets live in src/instrumentation.ts"
    );
  });

  test("the insert stores the message the dedupe was run against", () => {
    // A signed-out caller's text is truncated harder than a student's. If the
    // row stored one string while the duplicate check asked about another,
    // every anonymous report would look new to the next one.
    assert.match(clientErrors, /message:\s*stored/);
    assert.match(clientErrors, /alreadyRecorded\(supabase,\s*\{[^}]*message:\s*stored/);
  });
});

// T3: "Gateway timeout" and "upstream request timeout" are the database being
// slow for a moment. A read is asked twice before a student sees anything
// (tests/database-read-retry.test.ts); if both fail, the browser is not told
// why, so every error page has to say what is nearly always true: this passes.
describe("a page that did not load says it is short, and Try again asks the server", () => {
  for (const file of ["src/app/app/error.tsx", "src/app/error.tsx", "src/app/global-error.tsx"]) {
    test(file, () => {
      const page = read(file).replace(/\s+/g, " ");
      assert.match(page, /This is usually a short problem on our side, not yours\. Wait a moment and try again\./);
      // reset() would draw the same failed answer once more.
      assert.match(page, /onClick=\{\(\) => startRetry\(\(\) => retry\(\)\)\}/);
      assert.doesNotMatch(page, /\breset\(\)\)/);
      assert.match(page, /disabled=\{retrying\}/);
    });
  }
});
