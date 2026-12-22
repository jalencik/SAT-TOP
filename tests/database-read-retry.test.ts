import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { patientFetch } from "@/lib/supabase/patient-fetch";

// A read the database's gateway gave up on is asked once more; a write never
// is. See src/lib/supabase/patient-fetch.ts for the nine failures behind it.

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

// Answers each request with the next status in the list, and keeps what was sent.
function answering(...statuses: number[]) {
  const sent: { url: string; method: string; headers: Headers }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), method: init?.method ?? "GET", headers: new Headers(init?.headers) });
    return new Response(null, { status: statuses[sent.length - 1] });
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
