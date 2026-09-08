import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { lookupWiktionary } from "../src/lib/dictionary";

const ROOT = path.resolve(__dirname, "..");

// WHY THIS FILE EXISTS, measured against the live Wiktionary REST endpoint on
// 2026-09-08 with the same User-Agent the app sends:
//
//   /orwellian     404  0.80s        /Orwellian     200  0.59s
//   /kafkaesque    404  0.85s        /Kafkaesque    200  0.66s
//   /mccarthyism   404  0.79s        /McCarthyism   200  0.73s
//   /ubiquitous    200  -            /Ubiquitous    404  -
//   /zzzznotaword  404  1.15s        /Zzzznotaword  404  0.93s
//
// The endpoint is case-sensitive per page title and does not redirect one
// casing to another. lookupWord lowercases the word before asking - it has to,
// because the shared cache is keyed by the lowercased word - so every word
// that only exists under a capital letter came back 404.
//
// A 404 from Wiktionary is the ONE answer this app trusts as "no such word",
// and it writes that into the SHARED dictionary_entries table for 30 days. So
// one student looking up "Orwellian" once told every other student on the
// platform, for a month, that the word does not exist. That is the defect
// these tests pin shut: a 404 on the lowercased spelling alone is not an
// answer, it is one spelling not being found.

const realFetch = globalThis.fetch;

type Reply = { status: number; body?: unknown };

// Stands in for Wiktionary. `replies` is keyed by the page title asked for, so
// a test can say "this word exists ONLY under a capital letter" - which is
// exactly the situation the live measurements above describe. Anything not
// listed answers 404, the way the real endpoint does for a missing title.
// Returns the list of titles actually requested, so a test can also prove that
// the retry does NOT happen when there is nothing to retry.
function stubWiktionary(replies: Record<string, Reply>): string[] {
  const asked: string[] = [];
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
    const url = String(input);
    const title = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
    asked.push(title);
    const reply = replies[title] ?? { status: 404 };
    return {
      status: reply.status,
      ok: reply.status >= 200 && reply.status < 300,
      json: async () => reply.body,
    } as unknown as Response;
  }) as typeof fetch;
  return asked;
}

// A real (trimmed) shape of what /Orwellian returns.
const ORWELLIAN = {
  en: [
    {
      partOfSpeech: "Adjective",
      language: "English",
      definitions: [
        {
          definition:
            'Resembling the <a rel="mw:WikiLink" href="/wiki/totalitarian">totalitarian</a> methods of George Orwell&#39;s novels.',
        },
      ],
    },
  ],
};

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("a capitalised headword must not be remembered as a missing word", () => {
  test("a word that exists only under a capital letter is found", async () => {
    // The whole defect in one assertion. Before the fix this returned the
    // authoritative not-found, which lookupWord then wrote into the shared
    // cache as "Orwellian does not exist" for thirty days.
    const asked = stubWiktionary({ Orwellian: { status: 200, body: ORWELLIAN } });
    const outcome = await lookupWiktionary("orwellian");
    assert.equal(outcome.kind, "entry", "a 404 on one spelling is not proof the word is missing");
    assert.deepEqual(asked, ["orwellian", "Orwellian"], "the normalised spelling is still asked first");
  });

  test("a 404 on the lowercased spelling alone never produces a not-found", async () => {
    // Stated the other way round, because this is the property that protects
    // the cache: the lowercased 404 on its own may not decide anything.
    stubWiktionary({ Kafkaesque: { status: 200, body: ORWELLIAN } });
    const outcome = await lookupWiktionary("kafkaesque");
    assert.notEqual(outcome.kind, "gone");
  });

  test("the definition really comes back, not just a non-missing verdict", async () => {
    stubWiktionary({ Orwellian: { status: 200, body: ORWELLIAN } });
    const outcome = await lookupWiktionary("orwellian");
    assert.equal(outcome.kind, "entry");
    if (outcome.kind !== "entry") return;
    assert.match(outcome.entry.definitions[0].definition, /totalitarian methods of George Orwell/);
    // The headword stays the NORMALISED spelling on purpose. It is what the
    // student's saved card is stored under and what the duplicate check in
    // vocabulary.ts compares, so changing it here would quietly change which
    // cards count as the same word.
    assert.equal(outcome.entry.word, "orwellian");
  });

  test("only when every spelling is missing is the word really missing", async () => {
    // Wiktionary genuinely does not have this one - /zzzznotaword and
    // /Zzzznotaword both 404 - so the miss is still remembered, which is what
    // stops a nonsense word costing a lookup every time it is typed.
    const asked = stubWiktionary({});
    const outcome = await lookupWiktionary("zzzznotaword");
    assert.equal(outcome.kind, "gone", "a word missing under every spelling is genuinely missing");
    assert.deepEqual(asked, ["zzzznotaword", "Zzzznotaword"]);
  });
});

describe("what the retry must not cost and must not swallow", () => {
  test("a word found first time costs exactly one request", async () => {
    // Almost every lookup lands here. The retry is a 404-only path and must
    // never add a second round trip to a word that was found.
    const asked = stubWiktionary({ ubiquitous: { status: 200, body: ORWELLIAN } });
    const outcome = await lookupWiktionary("ubiquitous");
    assert.equal(outcome.kind, "entry");
    assert.deepEqual(asked, ["ubiquitous"], "a found word must not touch the network twice");
  });

  test("a 5xx is still a provider failure, and is not retried into a not-found", async () => {
    // The distinction this module is built on: a service having a bad minute
    // must never be remembered as a word that does not exist. It also must not
    // fan out into extra requests - the service is already struggling.
    const asked = stubWiktionary({ orwellian: { status: 503 } });
    const outcome = await lookupWiktionary("orwellian");
    assert.equal(outcome.kind, "failed");
    assert.deepEqual(asked, ["orwellian"]);
  });

  test("a network error is a failure, not a missing word", async () => {
    globalThis.fetch = (async () => {
      throw new Error("timed out");
    }) as typeof fetch;
    const outcome = await lookupWiktionary("orwellian");
    assert.equal(outcome.kind, "failed");
  });

  test("a 200 we cannot read is a failure, even on the retried spelling", async () => {
    // A body with no English sense is the provider's problem. "nasa" is the
    // real example: /nasa answers 200 with a Basque entry and no English one.
    const asked = stubWiktionary({ nasa: { status: 200, body: { eu: [] } } });
    const outcome = await lookupWiktionary("nasa");
    assert.equal(outcome.kind, "failed", "an unreadable 200 must never be remembered as a miss");
    assert.deepEqual(asked, ["nasa"], "a 200 is an answer; only a 404 is retried");
  });

  test("a word with no capital form of its own is not asked for twice", async () => {
    // lookupWord lowercases before it gets here, so the two spellings are
    // normally different - but not for a word that starts with a digit or a
    // symbol, and students do look up "1984" and "e.g.". Capitalising those
    // changes nothing, and asking the same page twice is a wasted round trip
    // on a slow connection and a wasted request against Wikimedia's rate
    // limit. Only the 404 path can expose this: a found word returns before
    // the second attempt either way.
    const asked = stubWiktionary({});
    const outcome = await lookupWiktionary("1984");
    assert.equal(outcome.kind, "gone");
    assert.deepEqual(asked, ["1984"], "the same title must not be requested twice");
  });
});

describe("the cache key does not move with the spelling", () => {
  const src = readFileSync(path.join(ROOT, "src/lib/dictionary.ts"), "utf8");

  test("everything is remembered under the lowercased word", () => {
    // The retry changes which page we ask for, and NOTHING else. If an entry
    // found under "Orwellian" were cached under "Orwellian", the next student
    // typing "orwellian" would miss the cache and pay the lookup again - and
    // the two spellings would slowly fill the table with duplicate rows.
    const fn = src.slice(src.indexOf("export async function lookupWord"));
    const writes = fn.match(/writeCachedEntry\([^,]+,/g) ?? [];
    assert.ok(writes.length > 0, "lookupWord no longer writes to the cache at all");
    for (const write of writes) {
      assert.equal(write, "writeCachedEntry(key,", "the cache is keyed by the lowercased word only");
    }
    assert.match(
      fn,
      /const key = trimmed\.toLowerCase\(\)/,
      "the key must stay the lowercased word - the whole cache is shared on it",
    );
  });
});
