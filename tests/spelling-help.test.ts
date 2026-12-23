import { test, describe, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as datamuse from "../src/lib/datamuse";
import { fetchAllRows } from "../src/lib/supabase/fetch-all";
import * as aiLimits from "../src/lib/ai-explain-limits";
import * as identity from "../src/lib/vocabulary-identity";
import type { QuickAddResult } from "../src/lib/vocabulary";

// A STUDENT TYPES A WORD MID-QUESTION, AND THE DICTIONARY IS DOWN.
//
// The word used to go into their library as it was typed, because a dictionary
// that does not answer is no evidence against a spelling. True, and it is how
// "extraaction" came to stay there for good: no meaning, and none to be found.
// The spelling list is another service and usually still answers, so it is asked
// first (correctionsFor in src/lib/datamuse.ts).
//
// Both ways of being wrong are held here: saving a slip, and telling a student
// that a word they spelled right does not exist.
//
// The real quickAddWord runs, with the real dictionary and spelling code under
// it. Only the network and the database are stand-ins. The files are transpiled
// and handed their imports, because a "use server" module that reaches Clerk
// cannot be loaded under the react-server condition this runner imposes.

const ROOT = path.resolve(__dirname, "..");
const ME = "me";

type Row = Record<string, unknown>;
type Reply = { status: number; body?: unknown } | "unreachable";

function appFile<T>(file: string, imports: Record<string, unknown>): T {
  const js = ts.transpileModule(readFileSync(path.join(ROOT, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: file,
  }).outputText;
  const exported = {} as T;
  const start = vm.runInThisContext(`(function (exports, require) {\n${js}\n})`, { filename: file }) as (
    exported: T,
    load: (name: string) => unknown
  ) => void;
  start(exported, (name) => {
    assert.ok(name in imports, `${file} imports ${name}, and this test has no stand-in for it`);
    return imports[name];
  });
  return exported;
}

// The services a word is asked at. Returns what was asked, so a test can say
// that nobody was. (An unexpected host is written down too, not thrown: the code
// under test catches whatever a request throws.)
const SERVICES: Record<string, "wiktionary" | "secondDictionary" | "spelling"> = {
  "en.wiktionary.org": "wiktionary",
  "api.dictionaryapi.dev": "secondDictionary",
  "api.datamuse.com": "spelling",
};
function internet(t: TestContext, replies: { [service in (typeof SERVICES)[string]]?: Reply }) {
  const asked: { at: string; url: URL }[] = [];
  t.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0]) => {
    const url = new URL(String(input));
    const service = SERVICES[url.host];
    asked.push({ at: service ?? url.host, url });
    const reply = replies[service] ?? "unreachable";
    if (reply === "unreachable") throw new TypeError("fetch failed");
    return new Response(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body ?? null), {
      status: reply.status,
    });
  });
  return asked;
}
const near = (...words: string[]): Reply => ({ status: 200, body: words.map((word) => ({ word, score: 100 })) });

// ------------------------------------------------------------ the spelling list

describe("the words offered instead of one that nobody spells that way", () => {
  const { correctionsFor, suggestSpelling } = datamuse;

  test("are the nearest, and no more than three", async (t) => {
    internet(t, { spelling: near("extraction", "extractions", "attraction", "extradition", "extrication") });
    assert.deepEqual(await correctionsFor("extraaction"), ["extraction", "extractions", "attraction"]);
  });

  test("are none for a word the list knows, wherever it stands in it and however it was typed", async (t) => {
    // Every real word has neighbours. Offering them would tell a student that
    // "wan" is a mistake for "want".
    internet(t, { spelling: near("want", "wane", "Wan", "wand", "war") });
    for (const typed of ["wan", "Wan", "WAN", "  wan "]) assert.deepEqual(await correctionsFor(typed), [], typed);
  });

  test("are none when the list does not answer: not knowing is no reason to doubt a spelling", async (t) => {
    const noAnswers: Reply[] = [
      "unreachable",
      { status: 500, body: [{ word: "extraction" }] },
      { status: 200, body: "<html>Sign in to this Wi-Fi</html>" },
      { status: 200, body: { error: "slow down" } },
      near(),
    ];
    for (const spelling of noAnswers) {
      internet(t, { spelling });
      assert.deepEqual(await correctionsFor("extraaction"), [], JSON.stringify(spelling));
      t.mock.restoreAll();
    }
  });

  test("are not waited for longer than two seconds", async (t) => {
    // The dictionary has been waited for before this, and the student is in the
    // middle of a question.
    t.mock.timers.enable({ apis: ["setTimeout"] });
    t.mock.method(
      globalThis,
      "fetch",
      (_url: unknown, { signal }: { signal: AbortSignal }) =>
        new Promise((_answer, giveUp) => signal.addEventListener("abort", () => giveUp(signal.reason)))
    );
    const corrections = correctionsFor("extraaction");
    t.mock.timers.tick(2000);
    const stillWaiting = new Promise((resolve) => setImmediate(resolve, "still waiting"));
    assert.deepEqual(await Promise.race([corrections, stillWaiting]), []);
  });

  test("are asked for with the whole word, whatever is in it", async (t) => {
    const asked = internet(t, { spelling: near() });
    await correctionsFor(" rock & roll?max=99#1 ");
    assert.equal(asked[0].url.searchParams.get("sp"), "rock & roll?max=99#1");
    assert.equal(asked[0].url.searchParams.get("max"), "5");
  });

  test("and an empty box asks nobody", async (t) => {
    const asked = internet(t, { spelling: near("a") });
    assert.deepEqual(await correctionsFor("   "), []);
    assert.deepEqual(await suggestSpelling(""), []);
    assert.deepEqual(asked, []);
  });

  test("a word that no dictionary has is never offered as its own correction", async (t) => {
    internet(t, { spelling: near("zugunruhe", "unruhe") });
    assert.deepEqual(await suggestSpelling("Zugunruhe"), ["unruhe"]);
  });
});

// ------------------------------------------------------------ "Add a word"

// The student's library, as far as adding a word needs it. A word goes in once:
// the unique index on lower(word) refuses a second active row, with 23505.
function library(words: Row[] = [], slot: { data: unknown; error: unknown } = { data: true, error: null }) {
  const slots: string[] = [];
  const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase();
  function from(table: string) {
    const rows = table === "vocabulary_words" ? words : [];
    const filters: ((row: Row) => boolean)[] = [];
    const query = {
      select: () => query,
      order: () => query,
      limit: () => query,
      eq(column: string, value: unknown) {
        filters.push((row) => row[column] === value);
        return query;
      },
      ilike(column: string, pattern: string) {
        filters.push((row) => same(row[column], pattern.replace(/\\(.)/g, "$1")));
        return query;
      },
      maybeSingle: async () => ({ data: null, error: null }),
      upsert: async () => ({ error: null }),
      insert: async (row: Row) => {
        const taken = rows.some((r) => r.user_id === row.user_id && r.status === "active" && same(r.word, row.word));
        if (taken) return { error: { code: "23505", message: "duplicate key value violates unique constraint" } };
        rows.push({ id: `row-${rows.length + 1}`, status: "active", ...row });
        return { error: null };
      },
      then: (done: (answer: { data: Row[]; error: null }) => unknown, failed?: (reason: unknown) => unknown) =>
        Promise.resolve({ data: rows.filter((row) => filters.every((keep) => keep(row))), error: null }).then(done, failed),
    };
    return query;
  }
  const rpc = async (name: string) => {
    slots.push(name);
    return slot;
  };
  return { from, rpc, words, slots };
}

function addWordsTo(db: ReturnType<typeof library>) {
  const supabase = { createServerSupabaseClient: () => db };
  const notHere = () => assert.fail("adding a word has no business here");
  return appFile<{ quickAddWord: (word: string, skipLookup?: boolean) => Promise<QuickAddResult> }>("src/lib/vocabulary.ts", {
    "next/cache": { revalidatePath: notHere },
    "@/lib/supabase/server": supabase,
    "@/lib/current-user": { getCurrentUserId: async () => ME },
    "@/lib/supabase/fetch-all": { fetchAllRows },
    "@/lib/dictionary": appFile("src/lib/dictionary.ts", {
      "@/lib/site-url": { SITE_URL: "https://example.test" },
      "@/lib/supabase/server": supabase,
    }),
    "@/lib/datamuse": datamuse,
    "@/lib/groq": { groqChat: notHere },
    "@/lib/ai-budget": { consumeAiBudget: notHere, logAiRefusal: notHere },
    "@/lib/ai-explain-limits": aiLimits,
    "@/lib/vocabulary-identity": identity,
  }).quickAddWord;
}

const mine = (word: string, definition = "") => ({ user_id: ME, word, definition, example: null });
const stored = (db: ReturnType<typeof library>) =>
  db.words.map(({ user_id, word, definition, example }) => ({ user_id, word, definition, example }));

// The dictionaries as they fail: with an error of their own, or not at all.
const DOWN: { [how: string]: { wiktionary: Reply; secondDictionary: Reply } } = {
  "answering with errors": { wiktionary: { status: 503 }, secondDictionary: { status: 522 } },
  "not answering": { wiktionary: "unreachable", secondDictionary: "unreachable" },
};

for (const [how, dictionaries] of Object.entries(DOWN)) {
  describe(`a word collected while the dictionaries are ${how}`, () => {
    test("a slip of the finger is caught, and does not go into the library", async (t) => {
      const db = library();
      internet(t, { ...dictionaries, spelling: near("extraction", "extractions", "attraction", "extradition") });
      assert.deepEqual(await addWordsTo(db)("extraaction"), {
        status: "invalid",
        word: "extraaction",
        suggestions: ["extraction", "extractions", "attraction"],
      });
      assert.deepEqual(stored(db), []);
    });

    test("a word that is spelled right goes in, and nobody promises a meaning", async (t) => {
      const db = library();
      internet(t, { ...dictionaries, spelling: near("laconic", "laconia", "iconic") });
      assert.deepEqual(await addWordsTo(db)(" laconic "), { status: "added", word: "laconic", defined: false });
      assert.deepEqual(stored(db), [mine("laconic")]);
    });

    test("with the spelling list down as well, the student is believed", async (t) => {
      const db = library();
      internet(t, { ...dictionaries, spelling: "unreachable" });
      assert.deepEqual(await addWordsTo(db)("extraaction"), { status: "added", word: "extraaction", defined: false });
      assert.deepEqual(stored(db), [mine("extraaction")]);
    });

    test("a word I have already is not added again, and I am told so", async (t) => {
      const db = library([{ id: "1", status: "active", ...mine("Laconic", "using few words") }]);
      internet(t, { ...dictionaries, spelling: near("laconic") });
      assert.deepEqual(await addWordsTo(db)("laconic"), { status: "duplicate", word: "laconic" });
      assert.equal(db.words.length, 1);
    });
  });
}

describe("the rest of what Add a word answers", () => {
  const LACONIC = {
    en: [{ partOfSpeech: "Adjective", language: "English", definitions: [{ definition: "Using <b>few</b> words." }] }],
  };

  test("a word of somebody else, or one I took out, is no reason to refuse it", async (t) => {
    const db = library([
      { id: "1", status: "active", ...mine("laconic"), user_id: "somebody else" },
      { id: "2", status: "archived", ...mine("laconic") },
    ]);
    internet(t, { spelling: near("laconic") });
    assert.deepEqual(await addWordsTo(db)("laconic"), { status: "added", word: "laconic", defined: false });
    assert.equal(db.words.length, 3);
  });

  test("two taps on Add leave one word, and neither is an error", async (t) => {
    // Both look before either has written, so it is the index that decides.
    const db = library();
    internet(t, { spelling: near("laconic") });
    const quickAddWord = addWordsTo(db);
    const answers = await Promise.all([quickAddWord("laconic"), quickAddWord("laconic")]);
    assert.deepEqual(answers.map((a) => a.status).sort(), ["added", "duplicate"]);
    assert.equal(db.words.length, 1);
  });

  test("with the dictionary up it is the dictionary that decides, and nobody else is asked", async (t) => {
    const db = library();
    const asked = internet(t, { wiktionary: { status: 200, body: LACONIC }, spelling: near("iconic") });
    assert.deepEqual(await addWordsTo(db)("laconic"), { status: "added", word: "laconic", defined: true });
    assert.deepEqual(stored(db), [mine("laconic", "Using few words.")]);
    assert.deepEqual(asked.map(({ at }) => at), ["wiktionary"]);
  });

  test("a word the dictionary does not have is not saved, with or without anything to offer instead", async (t) => {
    for (const spelling of [near("extraction"), "unreachable"] as Reply[]) {
      const db = library();
      internet(t, { wiktionary: { status: 404 }, spelling });
      assert.deepEqual(await addWordsTo(db)("extraaction"), {
        status: "invalid",
        word: "extraaction",
        suggestions: spelling === "unreachable" ? [] : ["extraction"],
      });
      assert.deepEqual(stored(db), []);
      t.mock.restoreAll();
    }
  });

  test('"It\'s a real word - add it anyway" asks nobody, and costs none of the day\'s lookups', async (t) => {
    const db = library();
    const asked = internet(t, { wiktionary: { status: 404 }, spelling: near("extraction") });
    assert.deepEqual(await addWordsTo(db)("extraaction", true), { status: "added", word: "extraaction", defined: false });
    assert.deepEqual(stored(db), [mine("extraaction")]);
    assert.deepEqual([asked, db.slots], [[], []]);
  });

  test("past the limit of lookups the word is kept, and no service hears of it", async (t) => {
    t.mock.method(console, "error", () => {});
    for (const slot of [{ data: false, error: null }, { data: null, error: { message: "timeout" } }]) {
      const db = library([], slot);
      const asked = internet(t, { wiktionary: { status: 200, body: LACONIC }, spelling: near("extraction") });
      assert.deepEqual(await addWordsTo(db)("laconic"), { status: "added", word: "laconic", defined: false });
      assert.deepEqual(stored(db), [mine("laconic")]);
      assert.deepEqual(asked, []);
    }
  });

  test("nothing typed is nothing asked and nothing saved", async (t) => {
    const db = library();
    const asked = internet(t, {});
    assert.deepEqual(await addWordsTo(db)("   "), { status: "empty" });
    assert.deepEqual([asked, db.slots, db.words], [[], [], []]);
  });
});
