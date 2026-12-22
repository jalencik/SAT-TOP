import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { tashkentDayKey } from "../src/lib/tashkent-time";

// TODAY'S WORDS (src/lib/daily-words.ts): five words a day on the first tab of
// Vocabulary, the same five for everybody, taken out of the question bank.
//
// Nobody picks them and nobody looks after them, so nobody would notice if they
// went wrong: a different five on the next refresh, "dictated" with "past tense
// of dictate" as its meaning, or the same five for a week.
//
// The whole file runs here. It is transpiled and its four imports are handed in,
// because one of them reaches Clerk, which cannot be loaded under the
// react-server condition this runner imposes.

const ROOT = path.resolve(__dirname, "..");
const FILE = "src/lib/daily-words.ts";
const ME = "me";

type Row = Record<string, unknown>;
type DailyWords = typeof import("../src/lib/daily-words");

// A database that keeps only the rows it is asked for, so a read that lost one
// of its filters hands over rows that have no business on this page.
function database(tables: Record<string, Row[]>, down: string[] = []) {
  const reads: string[] = [];
  function from(table: string) {
    const filters: ((row: Row) => boolean)[] = [];
    const query = {
      select: () => query,
      order: () => query,
      limit: () => query,
      eq(column: string, value: unknown) {
        filters.push((row) => row[column] === value);
        return query;
      },
      in(column: string, values: unknown[]) {
        filters.push((row) => values.includes(row[column]));
        return query;
      },
      // "word.ilike.mitigate,word.ilike.bolster": any of them, in any case.
      or(list: string) {
        const any = list.split(",").map((one) => one.split("."));
        filters.push((row) =>
          any.some(([column, how, value]) => how === "ilike" && String(row[column]).toLowerCase() === value.toLowerCase())
        );
        return query;
      },
      then(done: (answer: { data: Row[] | null; error: Error | null }) => unknown, failed?: (reason: unknown) => unknown) {
        reads.push(table);
        const answer = down.includes(table)
          ? { data: null, error: new Error("canceling statement due to statement timeout") }
          : { data: (tables[table] ?? []).filter((row) => filters.every((keep) => keep(row))), error: null };
        return Promise.resolve(answer).then(done, failed);
      },
    };
    return query;
  }
  return { from, reads, down };
}

// One server with the file on it. Two of them share nothing but the source.
function server(db = database({})): DailyWords & { keptFor: unknown } {
  const js = ts.transpileModule(readFileSync(path.join(ROOT, FILE), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: FILE,
  }).outputText;
  let keptFor: unknown;
  const imports: Record<string, unknown> = {
    "server-only": {},
    "next/cache": {
      // Next's own rule: an answer is kept, and a read that threw is not.
      unstable_cache: (ask: () => Promise<unknown>, _name: string[], options: { revalidate: unknown }) => {
        keptFor = options.revalidate;
        let kept: unknown;
        return async () => (kept ??= await ask());
      },
    },
    "@/lib/current-user": { getCurrentUserId: async () => ME },
    "@/lib/supabase/server": { createServerSupabaseClient: () => db },
  };
  const exported = {} as DailyWords;
  const start = vm.runInThisContext(`(function (exports, require) {\n${js}\n})`, { filename: FILE }) as (
    exported: DailyWords,
    load: (name: string) => unknown
  ) => void;
  start(exported, (name) => {
    assert.ok(name in imports, `${FILE} imports ${name}, and this test has no stand-in for it`);
    return imports[name];
  });
  return { ...exported, keptFor };
}

const { wordsIn, wordsForDay, tashkentDay } = server();
const question = (...choices: (string | null)[]) => ({ choices: choices.map((html) => ({ html })) });

// Any day will do, but a real one: 23 December 2026, noon in Tashkent.
const NOON = Date.UTC(2026, 11, 23, 7);
const TODAY = tashkentDay(NOON);

describe("which answers of the bank count as a word", () => {
  test("one word on its own does, whatever markup it came in", () => {
    assert.deepEqual(wordsIn([question("<p>mitigate</p>", " Bolster ", '<p class="x"><em>undermine</em></p>', "tentative")]), [
      "mitigate",
      "bolster",
      "undermine",
      "tentative",
    ]);
  });

  test("a phrase, a number and half a word do not", () => {
    assert.deepEqual(wordsIn([question("in contrast", "well-known", "3.14159265", "1,000,000", "author's", "")]), []);
  });

  test("a word a student already knows does not: nothing under six letters", () => {
    assert.deepEqual(wordsIn([question("vague", "novel", "find", "subtle")]), ["subtle"]);
  });

  test('a form of a word does not, or the dictionary explains it with "past tense of"', () => {
    assert.deepEqual(wordsIn([question("dictated", "dictating", "dictates", "dictate")]), ["dictate"]);
  });

  test("a word that stands in two questions is one word", () => {
    assert.deepEqual(wordsIn([question("mitigate", "bolster"), question("<p>Mitigate</p>", "advocate")]), [
      "mitigate",
      "bolster",
      "advocate",
    ]);
  });

  test("a question with nothing to choose from is passed over, not fallen over", () => {
    // Student-produced answers have no choices at all, and a picture has no text.
    assert.deepEqual(wordsIn([{ choices: null }, { choices: [] }, question(null), { choices: [{}] }, question("advocate")]), [
      "advocate",
    ]);
    assert.deepEqual(wordsIn([]), []);
  });
});

describe("the five words of a day", () => {
  // Made up, so that the alphabet and the pool's own order are both known.
  const LETTERS = "abcdefghijklmnopqrstuvwxyz";
  const poolOf = (size: number) =>
    Array.from({ length: size }, (_, i) => `${LETTERS[Math.floor(i / 26)]}${LETTERS[i % 26]}ordly`);

  test("are the same five for everybody, on whichever server they land", () => {
    const pool = poolOf(60);
    const mine = wordsForDay(pool, TODAY);
    assert.equal(mine.length, 5);
    assert.deepEqual(wordsForDay(pool, TODAY), mine, "a refresh of the page changed them");
    assert.deepEqual(server().wordsForDay(pool, TODAY), mine, "another server picked other words");
    // The database promises no order for good, so the words may not depend on it.
    assert.deepEqual(wordsForDay([...pool].reverse(), TODAY), mine, "they changed with the order the rows came in");
  });

  test("are five others the next day, with not one of them back", () => {
    for (const size of [10, 11, 24, 60, 137]) {
      const pool = poolOf(size);
      for (let day = TODAY; day < TODAY + size; day++) {
        const today = wordsForDay(pool, day);
        assert.equal(new Set(today).size, 5, `${size} words, day ${day}: one of them twice`);
        const again = wordsForDay(pool, day + 1).filter((word) => today.includes(word));
        assert.deepEqual(again, [], `${size} words: ${again.join(", ")} on day ${day} and on the day after`);
      }
    }
  });

  test("come round in turn: every word has as many days as any other", () => {
    for (const size of [6, 10, 23, 60]) {
      const days = new Map<string, number>();
      for (let day = TODAY; day < TODAY + size; day++) {
        for (const word of wordsForDay(poolOf(size), day)) days.set(word, (days.get(word) ?? 0) + 1);
      }
      assert.deepEqual([...days.values()], Array.from({ length: size }, () => 5), `${size} words over ${size} days`);
    }
  });

  test("do not come out of the alphabet in a row, or a week of them begins with one letter", () => {
    const pool = poolOf(60);
    for (let day = TODAY; day < TODAY + 12; day++) {
      const places = wordsForDay(pool, day).map((word) => pool.indexOf(word));
      const wide = Math.max(...places) - Math.min(...places);
      assert.ok(wide > 4, `day ${day}: five neighbours, ${wordsForDay(pool, day).join(", ")}`);
    }
  });

  test("are all there are when the bank has no more than five", () => {
    for (const size of [0, 1, 5]) assert.deepEqual(wordsForDay(poolOf(size), TODAY), poolOf(size));
  });
});

describe("the day changes at midnight in Tashkent", () => {
  test("a second to midnight is still today, and midnight is tomorrow", () => {
    // 19:00 in UTC, which is the clock the server has.
    const midnight = Date.UTC(2026, 11, 23, 19);
    assert.equal(tashkentDay(midnight - 1), TODAY);
    assert.equal(tashkentDay(midnight), TODAY + 1);
    assert.equal(tashkentDay(midnight + 24 * 60 * 60 * 1000 - 1), TODAY + 1);
  });

  test("and at no other time: not at five in the morning, when the server's own day begins", () => {
    const five = Date.UTC(2026, 11, 23);
    assert.equal(tashkentDay(five - 1), tashkentDay(five));
  });

  test("it is the same day every other date on the site is in", () => {
    const quarter = 15 * 60 * 1000;
    const key = (time: number) => tashkentDayKey(new Date(time).toISOString());
    // Over the new year, where a mistake in counting would show.
    for (let time = Date.UTC(2026, 11, 28); time < Date.UTC(2027, 0, 4); time += quarter) {
      const turned = tashkentDay(time) - tashkentDay(time - quarter);
      assert.equal(turned, key(time) === key(time - quarter) ? 0 : 1, new Date(time).toISOString());
    }
  });
});

describe("what the Word bank is given", () => {
  const WORDS = ["mitigate", "bolster", "undermine", "tentative", "advocate", "plausible", "redundant", "skeptical", "reconcile", "lucrative"];
  const asked = (skill: string, difficulty: string, ...words: string[]) => ({ skill, difficulty, ...question(...words) });
  const saved = (user_id: string, word: string, status = "active") => ({ user_id, word, status });
  const bank = [
    asked("Words in Context", "M", ...WORDS.slice(0, 4)),
    asked("Words in Context", "H", ...WORDS.slice(4, 8)),
    asked("Words in Context", "H", ...WORDS.slice(8), "vague", "in contrast"),
    asked("Words in Context", "E", "purchase", "discover", "important", "beautiful"),
    asked("Transitions", "H", "however", "therefore", "similarly", "likewise"),
  ];

  test("the words of the medium and the hard Words in Context questions, and no others", async (t) => {
    const seen = new Set<string>();
    const { getDailyWords } = server(database({ questions: bank }));
    let now = NOON;
    t.mock.method(Date, "now", () => now);
    for (let day = 0; day < 2; day++, now += 24 * 60 * 60 * 1000) {
      for (const daily of await getDailyWords()) {
        // The word and its mark. Never the question it stood in.
        assert.deepEqual(Object.keys(daily).sort(), ["saved", "word"]);
        seen.add(daily.word);
      }
    }
    assert.deepEqual([...seen].sort(), [...WORDS].sort());
  });

  test("a word in my library says so, however I typed it, and nobody else's does", async (t) => {
    t.mock.method(Date, "now", () => NOON);
    const today = wordsForDay(WORDS, TODAY);
    const capital = today[0][0].toUpperCase() + today[0].slice(1);
    const { getDailyWords } = server(
      database({
        questions: bank,
        vocabulary_words: [saved(ME, capital), saved(ME, today[1], "archived"), saved("somebody else", today[2])],
      })
    );
    assert.deepEqual(
      await getDailyWords(),
      today.map((word, i) => ({ word, saved: i === 0 }))
    );
  });

  test("the bank is read once, not for every student who opens the page", async () => {
    const db = database({ questions: bank });
    const { getDailyWords, keptFor } = server(db);
    await getDailyWords();
    await getDailyWords();
    assert.equal(db.reads.filter((table) => table === "questions").length, 1);
    assert.equal(keptFor, 24 * 60 * 60, "seconds in a day");
  });

  test("with the database down there are no words, and the dictionary above them still opens", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    for (const table of ["questions", "vocabulary_words"]) {
      const { getDailyWords } = server(database({ questions: bank }, [table]));
      assert.deepEqual(await getDailyWords(), [], `${table} did not answer`);
    }
    assert.equal(log.mock.callCount(), 2, "a failure nobody hears about");
  });

  test("and that nothing is not kept until tomorrow", async (t) => {
    t.mock.method(console, "error", () => {});
    const db = database({ questions: bank }, ["questions"]);
    const { getDailyWords } = server(db);
    assert.deepEqual(await getDailyWords(), []);
    db.down.length = 0;
    assert.equal((await getDailyWords()).length, 5);
  });
});
