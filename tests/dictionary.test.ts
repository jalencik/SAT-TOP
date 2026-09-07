import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  stripWikiMarkup,
  parseWiktionary,
  NEGATIVE_CACHE_TTL_MS,
} from "../src/lib/dictionary";

const ROOT = path.resolve(__dirname, "..");

// WHY THE DICTIONARY WAS BROKEN IN PRODUCTION, measured 2026-09-07 against the
// live api.dictionaryapi.dev:
//
//   ephemeral     HTTP 200    998ms      (edge-cached, the one fast case)
//   hi            HTTP 200  19,676ms
//   ubiquitous    HTTP 200  19,666ms
//   candid        HTTP 522  19,945ms
//   serendipity   HTTP 200  19,875ms
//   zzzznotaword  HTTP 522  19,666ms     <- not a 404
//   ameliorate    HTTP 522  19,870ms
//
// The client's ceiling is 12s, so every one of those except the edge-cached
// word aborted. That is why dictionary_entries had ZERO rows: no lookup ever
// succeeded, so nothing was ever cached, so every student paid the same
// timeout again. Raising the ceiling does not help - a 522 is Cloudflare
// saying the origin never answered, and waiting longer produces nothing.
//
// Worse for correctness: a nonsense word returned 522 rather than 404, so the
// service could not even tell "no such word" from "provider broken".
//
// The same nine words against Wikimedia's official Wiktionary REST API:
// 8 resolved, 1 correct 404, 0 failures, slowest 2,222ms, most under 700ms.
// So Wiktionary is the primary source and dictionaryapi.dev is the fallback,
// not the other way round.
describe("wiktionary definitions become plain text", () => {
  test("link markup is unwrapped, not shown to the student", () => {
    const raw =
      'Of <a rel="mw:WikiLink" href="/wiki/speech" title="speech">speech</a> or ' +
      '<a rel="mw:WikiLink" href="/wiki/writing" title="writing">writing</a>, using few words.';
    assert.equal(stripWikiMarkup(raw), "Of speech or writing, using few words.");
  });

  test("html comments are removed with their contents", () => {
    // Wiktionary carries editor notes inline; a student must never see them.
    const raw = "Communicating briefly.<!--whereas silence would also count-->";
    assert.equal(stripWikiMarkup(raw), "Communicating briefly.");
  });

  test("entities are decoded", () => {
    assert.equal(stripWikiMarkup("bread &amp; butter"), "bread & butter");
    assert.equal(stripWikiMarkup("a &quot;quoted&quot; word"), 'a "quoted" word');
    assert.equal(stripWikiMarkup("5 &lt; 6 &gt; 4"), "5 < 6 > 4");
    assert.equal(stripWikiMarkup("non&#8209;breaking &nbsp; space"), "non‑breaking space");
  });

  test("whitespace left behind by stripped tags is collapsed", () => {
    assert.equal(stripWikiMarkup("a <span>  </span>  b"), "a b");
  });

  test("a definition that is only markup becomes empty", () => {
    assert.equal(stripWikiMarkup('<span class="maintenance-line"></span>'), "");
  });
});

describe("parsing a Wiktionary response", () => {
  const payload = {
    en: [
      {
        partOfSpeech: "Adjective",
        language: "English",
        definitions: [
          { definition: 'Using <a href="/wiki/few">few</a> words.' },
          { definition: "Terse." },
        ],
      },
      {
        partOfSpeech: "Noun",
        language: "English",
        definitions: [{ definition: "A brief person." }],
      },
    ],
  };

  test("english definitions are flattened with their part of speech", () => {
    const entry = parseWiktionary(payload, "laconic");
    assert.ok(entry);
    assert.equal(entry!.word, "laconic");
    assert.equal(entry!.definitions.length, 3);
    assert.deepEqual(entry!.definitions[0], {
      partOfSpeech: "Adjective",
      definition: "Using few words.",
      example: null,
    });
    assert.equal(entry!.definitions[2].partOfSpeech, "Noun");
  });

  test("only the English block is used", () => {
    // The endpoint returns every language that spells the word this way.
    // "ro" on the real /laconic response is Romanian, and a student looking up
    // an SAT word must not be shown it.
    const multi = {
      ...payload,
      ro: [{ partOfSpeech: "Adjectiv", language: "Romanian", definitions: [{ definition: "laconic" }] }],
    };
    const entry = parseWiktionary(multi, "laconic");
    assert.equal(entry!.definitions.length, 3);
    assert.ok(!entry!.definitions.some((d) => d.partOfSpeech === "Adjectiv"));
  });

  test("maintenance and request-for-verification senses are dropped", () => {
    const noisy = {
      en: [
        {
          partOfSpeech: "Adjective",
          definitions: [
            { definition: "A real sense." },
            {
              definition:
                '<span class="maintenance-line">(Can we <a href="/wiki/x">verify</a> this sense?)</span>',
            },
          ],
        },
      ],
    };
    const entry = parseWiktionary(noisy, "laconic");
    assert.equal(entry!.definitions.length, 1, "the verification notice is not a definition");
  });

  test("a response with no usable English sense is null, not an empty entry", () => {
    // null means "we learned nothing", which must NOT be cached as a miss.
    assert.equal(parseWiktionary({ ro: [] }, "x"), null);
    assert.equal(parseWiktionary({ en: [] }, "x"), null);
    assert.equal(parseWiktionary({}, "x"), null);
  });

  test("definitions are capped so one word cannot flood the panel", () => {
    const many = {
      en: [
        {
          partOfSpeech: "Noun",
          definitions: Array.from({ length: 40 }, (_, i) => ({ definition: `sense ${i}` })),
        },
      ],
    };
    const entry = parseWiktionary(many, "set");
    assert.ok(entry!.definitions.length <= 12, "an unbounded list is a wall of text on a phone");
  });
});

describe("what may and may not be remembered as a miss", () => {
  const src = readFileSync(path.join(ROOT, "src/lib/dictionary.ts"), "utf8");

  test("a remembered miss expires", () => {
    // A permanent negative entry means a word Wiktionary adds later, or a word
    // missed during an outage, is wrong for ever.
    assert.ok(NEGATIVE_CACHE_TTL_MS > 0, "negative entries must expire");
    assert.ok(
      NEGATIVE_CACHE_TTL_MS <= 90 * 24 * 60 * 60 * 1000,
      "a miss remembered for more than 90 days is effectively permanent",
    );
    assert.match(src, /NEGATIVE_CACHE_TTL_MS/, "the TTL is not applied on read");
  });

  test("only an authoritative 404 is written as a miss", () => {
    // A timeout, a 5xx, or a body we could not parse are all the provider
    // having a bad minute. Caching any of them teaches the app that a real
    // word does not exist - and dictionaryapi.dev returns 522 for a nonsense
    // word, so it cannot be trusted to say "not found" at all.
    const fn = src.slice(src.indexOf("export async function lookupWord"));
    const writes = fn.match(/writeCachedEntry\([^)]*null\)/g) ?? [];
    assert.equal(
      writes.length,
      1,
      "exactly one place may record a miss, and it must be the 404 branch",
    );
    const before = fn.slice(0, fn.indexOf("writeCachedEntry(key, null)"));
    assert.match(
      before.slice(-300),
      /primary\.kind === "gone"/,
      "the only miss-write must sit in the authoritative not-found branch",
    );
    // And "gone" may only ever be produced by a real 404.
    const wiktionary = src.slice(src.indexOf("async function lookupWiktionary"));
    const wikBody = wiktionary.slice(0, wiktionary.indexOf("\nasync function "));
    assert.match(wikBody, /status === 404\) return \{ kind: "gone" \}/);
    assert.equal(
      (wikBody.match(/kind: "gone"/g) ?? []).length,
      1,
      "only the 404 branch may report an authoritative not-found",
    );
    // The legacy provider returns 522 for a nonsense word, so it must never
    // be able to report one at all.
    const legacy = src.slice(src.indexOf("async function lookupFreeDictionary"));
    const legBody = legacy.slice(0, legacy.indexOf("\nexport async function "));
    assert.doesNotMatch(
      legBody,
      /kind: "gone"/,
      "dictionaryapi.dev answered 522 for a nonsense word; it cannot be trusted to say not-found",
    );
  });

  test("wiktionary is the primary source and is tried before the slow one", () => {
    const fn = src.slice(src.indexOf("export async function lookupWord"));
    const wiki = fn.indexOf("lookupWiktionary");
    const legacy = fn.indexOf("lookupFreeDictionary");
    assert.notEqual(wiki, -1, "Wiktionary is not wired in");
    assert.notEqual(legacy, -1, "the original provider is no longer available as a fallback");
    assert.ok(wiki < legacy, "the 19-second provider must not be tried first");
  });

  test("the cache is still consulted before any network call", () => {
    const fn = src.slice(src.indexOf("export async function lookupWord"));
    const cache = fn.indexOf("readCachedEntry");
    const wiki = fn.indexOf("lookupWiktionary");
    assert.ok(cache !== -1 && cache < wiki, "a cached word must never touch the network");
  });
});

// FOUR DEFECTS THE HOSTILE PASS FOUND IN THIS MODULE, all introduced with the
// Wiktionary switch and all confirmed against the live API on 2026-09-08.
describe("what Wiktionary actually returns, and what a student may see", () => {
  test("the lookup is normalised, or one capitalised word poisons the shared cache", () => {
    // THE WORST OF THE FOUR. The cache key is lowercased but the LOOKUP used
    // the raw text, and Wiktionary is case-sensitive:
    //   GET /page/definition/ubiquitous   -> 200
    //   GET /page/definition/Ubiquitous   -> 404
    // A phone keyboard auto-capitalises the first letter of a text field by
    // default. So a student typing "Ubiquitous" got a 404, which this module
    // treats as authoritative and writes as a remembered MISS under the
    // lowercased key - telling EVERY student for the next 30 days that
    // "ubiquitous" is not a real word.
    const src = readFileSync(path.join(ROOT, "src/lib/dictionary.ts"), "utf8");
    const fn = src.slice(src.indexOf("export async function lookupWord"));
    assert.match(
      fn,
      /lookupWiktionary\(key\)/,
      "the lookup must use the same normalised key the cache is written under",
    );
    assert.doesNotMatch(
      fn.slice(0, fn.indexOf("lookupFreeDictionary")),
      /lookupWiktionary\(trimmed\)/,
      "looking up the raw text is what caused the poisoning",
    );
  });

  test("a <style> block is removed with its contents, not just its tags", () => {
    // Real output for "abate" before this: "To lessen (something) in force or
    // intensity; to moderate. .mw-parser-output .defdate{font-size:smaller}"
    // - raw CSS shown on the card, saved as the student's definition, and read
    // aloud by a screen reader.
    const raw =
      'To moderate.<style data-mw-deduplicate="x">.mw-parser-output .defdate{font-size:smaller}</style>';
    assert.equal(stripWikiMarkup(raw), "To moderate.");
  });

  test("only English blocks are used, not Translingual ones", () => {
    // Real output for "arc" before this: the FIRST definition was "ISO 639-2 &
    // ISO 639-3 language code for Aramaic." The endpoint keys blocks by
    // language CODE, so Translingual symbols arrive under "en" and led.
    const payload = {
      en: [
        { partOfSpeech: "Symbol", language: "Translingual", definitions: [{ definition: "ISO 639-3 code for Aramaic." }] },
        { partOfSpeech: "Noun", language: "English", definitions: [{ definition: "Part of a circle." }] },
      ],
    };
    const entry = parseWiktionary(payload, "arc");
    assert.equal(entry!.definitions.length, 1);
    assert.equal(entry!.definitions[0].definition, "Part of a circle.");
    assert.equal(entry!.definitions[0].partOfSpeech, "Noun");
  });

  test("a block with no language stated is still accepted", () => {
    // Defensive: the field is not guaranteed. Dropping unlabelled blocks would
    // silently empty entries rather than fix them.
    const entry = parseWiktionary(
      { en: [{ partOfSpeech: "Noun", definitions: [{ definition: "A thing." }] }] },
      "x",
    );
    assert.equal(entry!.definitions.length, 1);
  });

  test("identical definitions are not repeated", () => {
    // "abate" returned the same sense twice, from two blocks.
    const payload = {
      en: [
        { partOfSpeech: "Verb", language: "English", definitions: [{ definition: "To moderate." }] },
        { partOfSpeech: "Verb", language: "English", definitions: [{ definition: "To moderate." }, { definition: "To reduce." }] },
      ],
    };
    const entry = parseWiktionary(payload, "abate");
    assert.deepEqual(entry!.definitions.map((d) => d.definition), ["To moderate.", "To reduce."]);
  });
});
