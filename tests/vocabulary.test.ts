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
    const eligible = body.indexOf('.neq("definition", "")');
    const limited = body.indexOf(".limit(limit)");
    assert.ok(eligible !== -1, "blank definitions must be excluded in the query, not after it");
    assert.ok(limited !== -1);
    assert.ok(
      eligible < limited,
      "the limit must be applied to rows that can actually become cards"
    );
  });

  test("the window is restricted to those words", () => {
    const fn = vocab.slice(vocab.indexOf("export async function getPracticeQueue"));
    const body = fn.slice(0, fn.indexOf("\nexport "));
    assert.match(body, /\.in\(\s*"word_id",/, "the due-rows query must be scoped to the eligible ids");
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
    const reads = vocab.match(/\.eq\("status", "active"\)/g) ?? [];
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
