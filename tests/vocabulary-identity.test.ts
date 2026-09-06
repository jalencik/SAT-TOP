import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { isSameWord, likePatternForWord } from "../src/lib/vocabulary-identity";

// The one part of the vocabulary duplicate fix that can actually be RUN.
// src/lib/vocabulary.ts is "use server" and cannot be imported by the test
// runner, so everything else about that fix is pinned by reading its source
// text (tests/vocabulary.test.ts). The rule for "is this the same word?" is
// here instead, for the same reason src/lib/mock-liveness.ts exists.

describe("isSameWord agrees with the database's unique index", () => {
  // The index is on lower(word). If this function and that index ever disagree,
  // the app reports "you already have this" for words it does not, or lets an
  // insert through that Postgres then refuses - so these cases are the contract
  // between the two, not a style preference.

  test("case is not part of a word's identity", () => {
    // Remove .toLowerCase() and this fails: the student who saved "ubiquitous"
    // in Bank and later collects "Ubiquitous" mid-passage would get a second
    // card, and their practice history would split across the two.
    assert.equal(isSameWord("Ubiquitous", "ubiquitous"), true);
    assert.equal(isSameWord("LUCID", "lucid"), true);
  });

  test("surrounding whitespace is not part of a word's identity", () => {
    // Remove .trim() and this fails. insertWord trims before storing, so a
    // check that did not trim would look for a word that can never be there.
    assert.equal(isSameWord(" lucid ", "lucid"), true);
    assert.equal(isSameWord("lucid\n", "lucid"), true);
  });

  test("different words stay different", () => {
    // The failure mode in the other direction, and the more damaging one: a
    // rule too loose would tell a student they already have a word they do
    // not, and silently refuse to save it.
    assert.equal(isSameWord("lucid", "lucent"), false);
    assert.equal(isSameWord("ephemeral", "ephemera"), false);
    assert.equal(isSameWord("", "lucid"), false);
  });

  test("inner spacing still matters", () => {
    // Only the ends are trimmed. "ad hoc" and "adhoc" are two entries.
    assert.equal(isSameWord("ad hoc", "adhoc"), false);
  });
});

describe("likePatternForWord escapes wildcards without touching the word", () => {
  test("an ordinary word passes through completely unchanged", () => {
    // The hazard case first. An escape that mangles normal input would break
    // every add in the app while the wildcard tests below still passed, so
    // this asserts that not one character moves.
    for (const word of ["lucid", "ephemeral", "ad hoc", "naive", "Ubiquitous", "re-enter"]) {
      assert.equal(likePatternForWord(word), word, `"${word}" must survive untouched`);
    }
  });

  test("percent and underscore stop being wildcards", () => {
    // Unescaped, "%" is a LIKE pattern meaning "anything", so a student whose
    // word contained one would match every row in their own library. Before
    // the unique index existed, matching two rows made .maybeSingle() throw
    // and locked that word out of their library permanently.
    assert.equal(likePatternForWord("100%"), "100\\%");
    assert.equal(likePatternForWord("a_b"), "a\\_b");
    assert.equal(likePatternForWord("%"), "\\%");
  });

  test("a backslash is escaped before it can escape something else", () => {
    // Otherwise a trailing backslash would escape the closing quote of the
    // pattern rather than being one.
    assert.equal(likePatternForWord("a\\b"), "a\\\\b");
  });

  test("every wildcard in a word is escaped, not just the first", () => {
    // A non-global regex would pass the single-character cases above and still
    // leave the second wildcard live.
    assert.equal(likePatternForWord("%a%b%"), "\\%a\\%b\\%");
  });
});
