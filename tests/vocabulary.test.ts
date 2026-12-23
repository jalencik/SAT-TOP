import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// Three vocabulary defects found by the pre-launch sweep on 2026-09-06, all of
// which a student would have hit and none of which they could have explained.
//
// Source-text assertions, the house pattern: vocabulary.ts is "use server" and
// the two components are client components, so neither can be imported under
// --conditions=react-server. See tests/dashboard.test.ts.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const vocab = stripComments(read("src/lib/vocabulary.ts"));
const addModal = stripComments(read("src/components/practice/AddVocabWordModal.tsx"));
const activate = stripComments(read("src/components/vocabulary/ActivateSession.tsx"));

describe('"It\'s a real word - add it anyway" actually adds it', () => {
  // WHAT IT DID. The button exists for exactly the case where the dictionary
  // has no headword: a proper noun, an archaic or British form, an SAT
  // coinage. Pressing it called quickAddWord again, which ran the SAME lookup,
  // got the same not-found and returned "invalid" without inserting. The modal
  // treated that as success - green tick, "Added 'X' - defining it now",
  // auto-close after 1.4s - and nothing was written. The student was told
  // their word was saved and it was not.

  test("quickAddWord takes a bypass", () => {
    assert.match(
      vocab,
      /export async function quickAddWord\(\s*word: string,\s*skipLookup = false\s*\)/,
      "the bypass the modal has always claimed to use must exist"
    );
  });

  test("the bypass inserts instead of looking up again", () => {
    const fn = vocab.slice(vocab.indexOf("export async function quickAddWord"));
    const body = fn.slice(0, fn.indexOf("\nexport "));
    const guard = body.indexOf("if (skipLookup)");
    const lookup = body.indexOf("await lookupWord(");
    assert.ok(guard !== -1, "expected an early skipLookup branch");
    assert.ok(lookup !== -1);
    assert.ok(guard < lookup, "the bypass must return before the lookup it is bypassing");
    assert.match(
      body.slice(guard, lookup),
      /insertWord\(userId, \{ word: trimmed, definition: "" \}\)/,
      "it must write the word, which is the entire point of the button"
    );
  });

  test("the modal asks for the bypass", () => {
    const fn = addModal.slice(addModal.indexOf("async function addAnyway"));
    assert.match(fn.slice(0, 400), /quickAddWord\(rawWord, true\)/);
  });

  test("and a still-invalid result is no longer reported as success", () => {
    // This is the half that made it silent. The branch called finishAdded(),
    // so the failure path and the success path rendered identically.
    const fn = addModal.slice(addModal.indexOf("async function addAnyway"));
    const body = fn.slice(0, fn.indexOf("\n  }"));
    // Just the if-block, bounded at its own closing brace. Slicing a fixed
    // number of characters instead runs past it and catches the legitimate
    // finishAdded on the success path below - which is what my first version
    // of this test did.
    const from = body.indexOf('if (result.status === "invalid")');
    assert.notEqual(from, -1, "expected the invalid branch");
    const branch = body.slice(from, body.indexOf("\n    }", from));
    assert.doesNotMatch(
      branch,
      /finishAdded\(/,
      "a word that was not saved must never show the Added confirmation"
    );
    assert.match(branch, /setInvalid\(/, "it must tell the student instead");
  });
});

describe("Activate's queue is not squatted by definition-less words", () => {
  // WHAT IT DID. The 20-card window was taken from vocabulary_progress FIRST
  // and the blank-definition words dropped afterwards, in JS. Those blanks are
  // ordinary - quickAddWord's outage branch stores definition "" whenever
  // dictionaryapi.dev is down, and dictionary.ts's own comment says "it is a
  // free third-party service and it does" hang.
  //
  // A blank word can never leave the front of that window: next_review_at only
  // moves in rateWord, rateWord is only reachable from Activate, and Activate
  // is precisely what skips it. Every rated word is pushed into the future, so
  // the blanks stay permanently oldest. With k blanks the session is capped at
  // 20 - k cards; at k >= 20 Activate is empty for ever while My library shows
  // a full shelf.

  test("eligible words are selected before the window is taken", () => {
    const fn = vocab.slice(vocab.indexOf("export async function getPracticeQueue"));
    const body = fn.slice(0, fn.indexOf("\nexport "));
    const eligible = body.indexOf('.neq("vocabulary_words.definition", "")');
    const limited = body.indexOf(".limit(limit)");
    assert.ok(eligible !== -1, "blank definitions must be excluded in the query, not after it");
    assert.ok(limited !== -1);
    assert.ok(
      eligible < limited,
      "the limit must be applied to rows that can actually become cards"
    );
  });

  test("the window is restricted to those words, and not by a list of their ids", () => {
    // It was a list, and from about 400 saved words it made the address of the
    // request too long: Activate stopped opening for good. What the join gives
    // back is run in tests/fewer-round-trips.test.ts.
    const fn = vocab.slice(vocab.indexOf("export async function getPracticeQueue"));
    const body = fn.slice(0, fn.indexOf("\nexport "));
    assert.match(body, /vocabulary_words!inner\(/, "a plain embed empties the word and keeps its place in the window");
    assert.doesNotMatch(body, /\.in\(/, "the ids of a whole library do not fit into one address");
  });
});

describe('"Never show again" does not destroy the word', () => {
  // WHAT IT DID. It called deleteWordForever straight from the onClick, no
  // confirmation. The four rating buttons sit in one flex-wrap row at
  // basis-[45%], so at 375px they lay out two by two and the delete lands
  // directly beside "Easy" - the button pressed most. A mis-tap destroyed the
  // word, its definition, its example and its whole rating history, with
  // vocabulary_progress cascading behind it. No confirm, no undo.

  test("Activate archives rather than deletes", () => {
    assert.match(activate, /await archiveWord\(wordId\)/);
    assert.doesNotMatch(activate, /deleteWordForever/, "a mis-tappable button must not hard delete");
  });

  test("archiveWord is a status change, not a delete", () => {
    const fn = vocab.slice(vocab.indexOf("export async function archiveWord"));
    const body = fn.slice(0, fn.indexOf("\nexport "));
    assert.match(body, /\.update\(\{ status: "archived" \}\)/);
    assert.doesNotMatch(body, /\.delete\(/);
    // CLAUDE.md non-negotiable #3: every write scoped to the signed-in user.
    assert.match(body, /\.eq\("user_id", userId\)/);
  });

  test("archived words fall out of every read on their own", () => {
    // The archive is only honest if nothing still serves them. Every read in
    // this file already filters status = 'active', which is what makes a
    // status flip a complete implementation of "never show again".
    const reads = vocab.match(/\.eq\("(?:vocabulary_words\.)?status", "active"\)/g) ?? [];
    assert.ok(reads.length >= 4, `expected the reads to filter on active status, found ${reads.length}`);
  });

  test("the real delete keeps its confirmation, and keeps existing", () => {
    // WordCard's two-step "Delete 'X' for good?" is a delete the student asks
    // for. Removing it would be a different bug; this fix is about the button
    // that never meant to delete anything.
    const wordCard = read("src/components/vocabulary/WordCard.tsx");
    assert.match(wordCard, /deleteWordForever/);
    assert.match(wordCard, /confirmingDelete/);
    assert.match(vocab, /export async function deleteWordForever/);
  });
});

// ---------------------------------------------------------------------------
// One active card per word, per student (2026-09-06).
//
// FOUND IN PRODUCTION, NOT IN REVIEW. On the live database:
//
//   "lucid"     x3 for one student, created 17:02:36.797, :37.934, :39.534
//   "ephemeral" x6 for another,     created 19:13:16.856 through :21.336
//
// 7 of the 23 active rows in the entire table were duplicates. All three add
// paths did a read-then-write with nothing behind them, so two taps that land
// inside one round trip both read "not there" and both insert.
//
// Two things broke. The student's practice history split across the copies -
// that first student rated one copy "hard" and another "medium", so the word
// kept coming back and the ratings never stuck. And findActiveWordId ended in
// .maybeSingle(), which PostgREST answers with an ERROR when the filter
// matches two rows, so from the second duplicate on, that word could never be
// added, found or collected again. Ever.

describe("a word cannot become two cards", () => {
  test("findActiveWordId cannot throw just because a duplicate exists", () => {
    const fn = vocab.slice(
      vocab.indexOf("async function findActiveWordId"),
      vocab.indexOf("export type InsertOutcome")
    );
    // The bug in one line. .maybeSingle() is an error, not an empty result,
    // when two rows match - so the one function every add path calls first
    // threw for exactly the students who already had the problem.
    assert.doesNotMatch(
      fn,
      /maybeSingle/,
      "maybeSingle() errors on multiple rows; this read must survive a duplicate"
    );
    assert.match(fn, /\.limit\(/, "the read must be a bounded list, not a single-row demand");
  });

  test("the insert treats a lost race as a duplicate, not as an error", () => {
    const fn = vocab.slice(vocab.indexOf("async function insertWord"), vocab.indexOf("export async function quickAddWord"));
    // This is the line that actually stops the double-tap. The read above it
    // cannot: both requests read before either commits.
    assert.match(fn, /23505/, "the unique_violation from the index must be handled");
    assert.match(
      fn,
      /return "duplicate"/,
      "losing the race is not an error to show a student - they asked for the word to be saved, and it is"
    );
  });

  test("renaming onto an existing word answers, instead of throwing", () => {
    const fn = vocab.slice(vocab.indexOf("export async function updateWord"), vocab.indexOf("export type DifficultyFilter"));
    assert.match(fn, /23505/);
    assert.match(fn, /status: "duplicate"/);
    // A thrown server action reaches the browser as React's masked digest, so
    // the form must never print the thrown message as if it were a sentence.
    const wordCard = read("src/components/vocabulary/WordCard.tsx");
    assert.doesNotMatch(
      wordCard.slice(wordCard.indexOf("updateWord(formData)")),
      /e instanceof Error \? e\.message/,
      "a thrown server action has no readable message in production"
    );
  });

  test("the database is what actually enforces it", () => {
    const migration = read(
      "supabase/migrations/20260906230000_one_active_vocabulary_word_per_student.sql"
    );
    assert.match(migration, /create unique index/i);
    assert.match(migration, /\(user_id, lower\(word\)\)/i, "case-insensitive, as the app always meant");
    assert.match(
      migration,
      /where status = 'active'/i,
      "partial - archiving is how a word is removed, so an archived copy must not block re-adding it"
    );
    // The index cannot be created while duplicates exist, so the migration has
    // to resolve the live ones. Archiving, never deleting: the rows and their
    // vocabulary_progress history survive and the choice stays reversible.
    assert.match(migration, /set status = 'archived'/i);
    assert.doesNotMatch(migration, /delete from public\.vocabulary_words/i);
  });
});

describe("Activate does not score a good definition 0%", () => {
  // clampPercent matched /-?\d+/, which STOPS at a decimal point. A model
  // answering "0.85" - a plausible drift for a free-tier model asked for an
  // integer 0-100, and groq.ts chains three different candidates - parsed as
  // "0" and the student who wrote a genuinely good definition was told 0%
  // match, in red. Worse than the "wrong number parsed from garbage" the
  // function's own comment says it exists to prevent, because 0% looks like a
  // real verdict rather than an error.
  //
  // Behaviour verified directly against the implementation, all 14 cases:
  //   "85" -> 85      "0.85" -> 85     "1" -> 1        "1.0" -> 100
  //   "0" -> 0        "100" -> 100     "0.5" -> 50     "  92  " -> 92
  //   "about 73%" -> 73               "-5" -> 0        "250" -> 100
  //   "nonsense" -> null              "0.999" -> 100   "12.4" -> 12
  const fn = vocab.slice(vocab.indexOf("function clampPercent"), vocab.indexOf("function clampPercent") + 700);

  test("a decimal reply is read, not truncated at the point", () => {
    // Asserted as a literal substring rather than a regex: matching a regex's
    // own source with another regex is two layers of escaping, and that is a
    // test that passes for the wrong reason.
    assert.ok(fn.includes("(?:\\.\\d+)?"), "the match must not stop at the decimal point");
  });

  test("a 0-to-1 fraction is understood as a fraction", () => {
    // The whole point: 0.85 means 85%, not 0%. Guarded on the decimal point so
    // a genuine integer 1 still means 1%.
    assert.match(fn, /includes\("\."\) && value > 0 && value <= 1 \? value \* 100 : value/);
  });

  test("it still refuses to invent a number from nothing", () => {
    assert.match(fn, /if \(!match\) return null/);
    assert.match(fn, /Number\.isFinite\(value\)/);
  });
});

describe("the add-a-word sheet cannot close itself over a new word", () => {
  const modal = stripComments(read("src/components/practice/AddVocabWordModal.tsx"));

  test("the auto-close timer is held, so it can be cancelled", () => {
    // Both call sites mount this component unconditionally - `open` only gates
    // what it renders - so the instance never unmounts and a bare setTimeout
    // outlived every close.
    assert.match(modal, /closeTimer = useRef/);
    assert.match(modal, /closeTimer\.current = setTimeout/);
  });

  test("every way out of the sheet cancels it and resets", () => {
    // A student who added a word, saw "Added", and tapped close before the
    // 1.4s elapsed reopened to the STALE success screen - and then the
    // leftover timer shut the sheet again underneath them, mid-typing.
    assert.match(modal, /function closeAndReset\(\)/);
    assert.match(modal, /clearTimeout\(closeTimer\.current\)/);
    assert.doesNotMatch(modal, /onClick=\{onClose\}/);
    assert.match(modal, /onClose: closeAndReset/);
  });
});

describe("the Vocab bank stops depending on a 20-second third party", () => {
  // WHAT THE OWNER SAW: "The dictionary service is not responding right now"
  // for the word "Hi", on production, on a good connection.
  //
  // dictionaryapi.dev was not down - it is degraded, unevenly. Four
  // consecutive live lookups on 2026-09-06:
  //
  //   ephemeral   HTTP 200   0.57s
  //   hi          HTTP 200  20.21s
  //   ubiquitous  HTTP 200  20.31s
  //   candid      HTTP 522  20.26s     (Cloudflare: upstream timed out)
  //
  // The timeout was 4000ms, so three of those four failed.
  const dictionary = stripComments(read("src/lib/dictionary.ts"));

  test("a word is looked up once, for everybody, for ever", () => {
    // SAT vocabulary is a bounded, heavily repeated set. One successful
    // lookup of "ubiquitous" should serve every student who ever wants it.
    assert.match(dictionary, /readCachedEntry/);
    assert.match(dictionary, /writeCachedEntry/);
    assert.match(dictionary, /from\("dictionary_entries"\)/);
  });

  test("the cache is consulted before either provider, not after", () => {
    // The fetches moved into lookupWiktionary/lookupFreeDictionary when
    // Wiktionary became the primary source on 2026-09-07, so this checks the
    // order of the provider calls rather than the position of a literal fetch.
    const fn = dictionary.slice(dictionary.indexOf("export async function lookupWord"));
    const cacheAt = fn.indexOf("readCachedEntry");
    const providerAt = fn.indexOf("lookupWiktionary(");
    assert.ok(cacheAt !== -1, "the cache is no longer read");
    assert.ok(providerAt !== -1, "no provider is called");
    assert.ok(cacheAt < providerAt, "asking ourselves has to come first, or it saves nobody any time");
  });

  test("a definite miss is remembered; a bad minute is not", () => {
    // Caching 404 is what makes a misspelling instant instead of a 20-second
    // failure every time. Caching a 5xx or a timeout would teach the app a lie
    // about a word that does exist.
    // Restructured 2026-09-07: only Wiktionary's 404 is authoritative, because
    // dictionaryapi.dev was measured returning 522 for a nonsense word. A
    // provider that cannot reliably say "no such word" may not record a miss.
    assert.match(dictionary, /if \(res\.status === 404\) return \{ kind: "gone" \};/);
    assert.match(dictionary, /if \(primary\.kind === "gone"\)/);
    assert.equal(
      (dictionary.match(/writeCachedEntry\(key, null\)/g) ?? []).length,
      1,
      "exactly one place may record a miss"
    );
    const legacyStart = dictionary.indexOf("async function lookupFreeDictionary");
    const legacy = dictionary.slice(
      legacyStart,
      dictionary.indexOf("export async function lookupWord", legacyStart)
    );
    assert.doesNotMatch(
      legacy,
      /kind: "gone"/,
      "the unreliable provider must never be able to declare a word missing"
    );
  });

  test("neither half of the cache can break a lookup", () => {
    // A cache that cannot be read must not stop a student; a cache that cannot
    // be written must not throw away an answer already in hand.
    const read_ = dictionary.slice(dictionary.indexOf("async function readCachedEntry"));
    assert.match(read_.slice(0, 900), /catch \{\s*\n\s*return \{ hit: false \};/);
    const write_ = dictionary.slice(dictionary.indexOf("async function writeCachedEntry"));
    assert.match(write_.slice(0, 700), /catch \{/);
  });

  test("the timeout is no longer shorter than the service", () => {
    assert.match(dictionary, /const TIMEOUT_MS = 12_000;/);
  });
});

describe("a target score is a score that exists", () => {
  // The owner's own account held 1523. Each SAT section is scored 200-800 in
  // steps of ten, so a total is a multiple of ten by construction - 1523 is
  // not a score. The input carries step={10} and it has never done anything:
  // the form is noValidate, which switches off every native constraint.
  const card = stripComments(read("src/components/app/TargetScoreCard.tsx"));
  const profile = stripComments(read("src/lib/profile.ts"));
  const migration = read("supabase/migrations/20260906280000_target_scores_end_in_zero.sql");

  test("the card refuses it in words", () => {
    assert.match(card, /parsed % 10 !== 0/);
    assert.match(card, /SAT scores go up in tens/);
  });

  test("the server refuses it too", () => {
    // setTargetScore is a server action and therefore a public endpoint: the
    // card is what a student sees, this is what is actually true. 1523 got in
    // through the gap between the two.
    const fn = profile.slice(profile.indexOf("export async function setTargetScore"));
    assert.match(fn.slice(0, 1200), /targetScore % 10 !== 0/);
  });

  test("and the database refuses it last", () => {
    assert.match(migration, /profiles_target_score_step/);
    assert.match(migration, /target_score % 10 = 0/);
  });

  test("the two real students' scores were rounded, not wiped", () => {
    // They picked a goal. The nearest real score is what they meant; deleting
    // it would silently throw away something they set on purpose.
    assert.match(migration, /round\(target_score \/ 10\.0\) \* 10/);
    assert.doesNotMatch(migration, /set target_score = null/);
  });
});
