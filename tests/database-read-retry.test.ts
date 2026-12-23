import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  FUNCTIONS_THAT_READ,
  FUNCTIONS_THAT_WRITE,
  patientFetch,
} from "@/lib/supabase/patient-fetch";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// A read the database's gateway gave up on is asked once more; a write never
// is. See src/lib/supabase/patient-fetch.ts for the nine failures behind it.

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

// Answers each request with the next status in the list, and keeps what was
// sent. "dropped" is a connection that broke: Node's fetch throws exactly this.
function answering(...answers: (number | "dropped")[]) {
  const sent: { url: string; method: string; headers: Headers; body: unknown }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: init?.body,
    });
    const answer = answers[sent.length - 1];
    if (answer === "dropped") throw new TypeError("fetch failed");
    return new Response(null, { status: answer });
  }) as typeof fetch;
  return sent;
}

const URL_READ = "https://db.example.test/rest/v1/questions?select=id";
const headers = { apikey: "test-key", Accept: "application/json" };

describe("a database read that timed out at the gateway", () => {
  for (const status of [502, 504]) {
    test(`${status} is asked once more, and the student gets the second answer`, async () => {
      const sent = answering(status, 200);
      assert.equal((await patientFetch(URL_READ, { method: "GET", headers })).status, 200);
      assert.equal(sent.length, 2);
      assert.equal(sent[1].url, sent[0].url);
      assert.equal(sent[1].headers.get("apikey"), "test-key", "the second try lost its credentials");
      // Next answers two identical GETs in one render from one stored reply.
      assert.notDeepEqual([...sent[1].headers], [...sent[0].headers], "Next would hand the same failure back");
    });
  }

  test("a second failure is handed back as it is, after two tries and no more", async () => {
    const sent = answering(504, 504, 200);
    assert.equal((await patientFetch(URL_READ, { headers })).status, 504);
    assert.equal(sent.length, 2);
  });

  test("a write is never sent twice", async () => {
    for (const method of ["POST", "PATCH", "PUT", "DELETE", "post"]) {
      const sent = answering(504, 200);
      assert.equal((await patientFetch(URL_READ, { method, headers })).status, 504, method);
      assert.equal(sent.length, 1, `${method} was sent again`);
    }
  });

  test("every other answer is passed straight through", async () => {
    for (const status of [200, 404, 406, 416, 500, 503, 520]) {
      const sent = answering(status, 200);
      assert.equal((await patientFetch(URL_READ, { headers })).status, status);
      assert.equal(sent.length, 1, `${status} was asked again`);
    }
  });

  test("the site's one database client uses it", () => {
    const server = readFileSync(path.resolve(__dirname, "../src/lib/supabase/server.ts"), "utf8");
    assert.match(server, /global: \{ fetch: patientFetch \}/);
  });
});

// THE SAME PATIENCE FOR A READ THAT GOES THROUGH A DATABASE FUNCTION. Home, the
// question filter, Mistakes, Past Papers and Performance all read that way, and
// the library sends a function as a POST, exactly like a write. So a timed-out
// Home was thrown away as if it had been a student's answer. Only the
// function's name tells the two apart.
describe("a read made through a database function", () => {
  const FAILURES = [502, 503, 504, 520, "dropped"] as const;
  const ask = (name: string, init?: RequestInit) =>
    patientFetch(`https://db.example.test/rest/v1/rpc/${name}`, {
      method: "POST",
      headers,
      body: '{"p_user_id":"user_one"}',
      ...init,
    });

  for (const failure of FAILURES) {
    test(`${failure} is asked once more, word for word`, async () => {
      const sent = answering(failure, 200);
      assert.equal((await ask("dashboard_stats")).status, 200);
      assert.equal(sent.length, 2);
      assert.equal(sent[1].url, sent[0].url);
      assert.equal(sent[1].method, "POST");
      assert.equal(sent[1].body, sent[0].body, "the second try asked about somebody else");
      assert.equal(sent[1].headers.get("apikey"), "test-key", "the second try lost its credentials");
    });
  }

  test("a list that is also sorted and paged is still recognised", async () => {
    const sent = answering(504, 200);
    assert.equal((await ask("mock_attempt_history?select=id&order=id.asc&offset=0&limit=1000")).status, 200);
    assert.equal(sent.length, 2);
  });

  test("a second failure is handed back as it is, after two tries and no more", async () => {
    const sent = answering(504, 503, 200);
    assert.equal((await ask("dashboard_stats")).status, 503);
    assert.equal(sent.length, 2);

    const dropped = answering("dropped", "dropped", 200);
    await assert.rejects(ask("dashboard_stats"), /fetch failed/);
    assert.equal(dropped.length, 2);
  });

  test("a function that writes is never sent twice, and neither is one nobody listed", async () => {
    for (const name of [...FUNCTIONS_THAT_WRITE, "a_function_added_later"]) {
      for (const failure of FAILURES) {
        const sent = answering(failure, 200);
        if (failure === "dropped") await assert.rejects(ask(name), /fetch failed/);
        else assert.equal((await ask(name)).status, failure);
        assert.equal(sent.length, 1, `${name} was sent again after ${failure}`);
      }
    }
  });

  test("a table that happens to carry a function's name is still a write", async () => {
    const sent = answering(504, 200);
    const reply = await patientFetch("https://db.example.test/rest/v1/dashboard_stats", { method: "POST", headers });
    assert.equal(reply.status, 504);
    assert.equal(sent.length, 1);
  });

  test("an answer is an answer, and a request that was called off stays called off", async () => {
    for (const status of [200, 400, 404, 500]) {
      const sent = answering(status, 200);
      assert.equal((await ask("dashboard_stats")).status, status);
      assert.equal(sent.length, 1, `${status} was asked again`);
    }
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      throw new DOMException("This operation was aborted", "AbortError");
    }) as typeof fetch;
    await assert.rejects(ask("dashboard_stats"), /aborted/);
    assert.equal(calls, 1);
  });

  // The addresses above are written by hand. This one goes through the site's
  // own client, so a library that starts to send its functions in another shape
  // is noticed here and not by a student.
  test("through the site's own client, Home survives a timeout and an answer is sent once", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
    const db = createServerSupabaseClient();

    const read = answering(504, 200);
    assert.equal((await db.rpc("dashboard_stats", { p_user_id: "user_one" })).error, null);
    assert.equal(read.length, 2, "Home was not asked again");
    assert.equal(read[1].body, read[0].body);

    const write = answering(504, 200);
    assert.ok((await db.rpc("record_question_answer", { p_user_id: "user_one" })).error);
    assert.equal(write.length, 1, "an answer was sent twice");
  });
});

describe("which database functions may be asked twice", () => {
  const ROOT = path.resolve(__dirname, "..");
  const code = ["src", "scripts"].flatMap((folder) =>
    (readdirSync(path.join(ROOT, folder), { recursive: true }) as string[])
      .filter((name) => /\.[cm]?[jt]sx?$/.test(name))
      .map((name) => path.join(folder, name))
  );

  test("every function the site or a script calls is on one of the two lists, and only one", () => {
    const calls = code.flatMap((file) =>
      [...readFileSync(path.join(ROOT, file), "utf8").matchAll(/\.rpc\s*(?:<[^>]*>)?\s*\(\s*([^\s,)]*)/g)].map(
        (found) => ({ file, written: found[1] })
      )
    );
    assert.ok(calls.length > 25, "the search for .rpc( calls found almost nothing, so it proves nothing");

    for (const { file, written } of calls) {
      const name = /^"([a-z0-9_]+)"$/.exec(written)?.[1];
      assert.ok(name, `${file} calls a database function by a name that is not written out: ${written}`);
      assert.ok(
        FUNCTIONS_THAT_READ.has(name) || FUNCTIONS_THAT_WRITE.has(name),
        `${file} calls ${name}, which is on neither list in src/lib/supabase/patient-fetch.ts. If it only reads, add it to FUNCTIONS_THAT_READ; if it can change a row, to FUNCTIONS_THAT_WRITE.`
      );
    }

    const called = new Set(calls.map((call) => call.written.replaceAll('"', "")));
    for (const name of [...FUNCTIONS_THAT_READ, ...FUNCTIONS_THAT_WRITE]) {
      assert.ok(called.has(name), `${name} is on a list but nothing calls it any more`);
      assert.ok(!(FUNCTIONS_THAT_READ.has(name) && FUNCTIONS_THAT_WRITE.has(name)), `${name} is on both lists`);
    }
  });

  // "stable" is not a label here but a lock: Postgres refuses an insert, an
  // update and a delete inside such a function. So the word in the newest
  // migration is the proof that asking twice can change nothing.
  test("the database itself keeps every function on the reading list from writing", () => {
    const folder = path.join(ROOT, "supabase", "migrations");
    const migrations = readdirSync(folder)
      .sort()
      .map((file) => readFileSync(path.join(folder, file), "utf8").replace(/--[^\n]*/g, ""));
    const locked = (name: string) => {
      const heads = migrations.flatMap((sql) => [
        ...sql.matchAll(
          new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?${name}\\s*\\(([\\s\\S]*?)\\bas\\s+\\$`, "gi")
        ),
      ]);
      assert.ok(heads.length > 0, `no migration makes ${name}`);
      return /\b(?:stable|immutable)\b/i.test(heads[heads.length - 1][1]);
    };

    for (const name of FUNCTIONS_THAT_READ) {
      assert.ok(locked(name), `${name} may write since its newest migration, so it must never be asked twice`);
    }
    for (const name of FUNCTIONS_THAT_WRITE) {
      assert.ok(!locked(name), `${name} cannot write any more: move it to FUNCTIONS_THAT_READ`);
    }
    for (const sql of migrations) {
      assert.doesNotMatch(sql, /alter\s+function[^;]*\bvolatile\b/i, "a function was unlocked outside its definition");
    }
  });
});
