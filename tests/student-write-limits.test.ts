import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE TWO STUDENT-CALLABLE WRITES THAT HAD NO CEILING, AND THE ONE THAT TOOK
// THE STUDENT'S WORD FOR WHAT THEY DID.
//
// A server action is a public HTTP endpoint: its id ships in the bundle, so
// anything a signed-in student can reach from the UI they can also reach from
// a loop in devtools. Every other write in this codebase already claims a slot
// first - bug-reports.ts, support.ts, community.ts, client-errors.ts - and
// three did not:
//
//   searchDictionary  spends a THIRD-PARTY quota (Wikimedia / dictionaryapi.dev
//                     and Datamuse) from the project's own egress, and each
//                     distinct miss also writes a negative-cache row into
//                     public.dictionary_entries, which is shared by every
//                     student and keyed only on the word.
//   quickAddWord      makes the same outbound lookup from the practice screen.
//   recordCheckpoint  wrote the numbers the CALLER handed it whenever the
//                     server could not derive the run itself - and its
//                     sessionId: null path matched no row in the partial unique
//                     index, so it could insert without limit.
//
// The Performance page adds those rows up. Numbers a client can choose are not
// a record of what a student did, and the owner cannot read code to tell a
// fabricated history from a real one when a student disputes it.
//
// These are source-text assertions: all three modules are "use server" and
// cannot be imported under --conditions=react-server (the house pattern, see
// tests/rate-limits.test.ts and tests/performance.test.ts). They pin the SHAPE
// that makes the guarantee possible, because neither the race nor the forged
// POST can be reproduced in a unit test.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf is true in this repo and src/lib/performance.ts is CRLF on
// disk while src/lib/vocabulary.ts is LF. A multi-line regex written against
// one would silently never match the other, so every source read is
// normalised before a single assertion looks at it.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
// These files explain themselves at length and the prose names the very
// identifiers being asserted on - "there is no budget guard on this path" sits
// three lines above the guard it is describing.
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const fnBody = (src: string, decl: string): string => {
  const start = src.indexOf(decl);
  assert.ok(start >= 0, `${decl} is not in this file any more`);
  const rest = src.slice(start + decl.length);
  const end = rest.indexOf("\nexport ");
  return rest.slice(0, end > 0 ? end : rest.length);
};

const constant = (src: string, name: string): number => {
  const m = src.match(new RegExp(`${name}\\s*=\\s*(\\d+)`));
  assert.ok(m, `${name} must be a named constant, not a number buried in a call`);
  return Number(m[1]);
};

const vocabulary = stripComments(read("src/lib/vocabulary.ts"));
const performance = stripComments(read("src/lib/performance.ts"));
const searchDictionary = fnBody(vocabulary, "export async function searchDictionary");
const quickAddWord = fnBody(vocabulary, "export async function quickAddWord");
const recordCheckpoint = fnBody(performance, "export async function recordCheckpoint");

describe("the dictionary lookup is metered before it spends someone else's quota", () => {
  test("searchDictionary claims a slot", () => {
    assert.ok(
      searchDictionary.includes("claim_rate_limit_slot"),
      "searchDictionary must claim a slot"
    );
  });

  test("it claims BEFORE either outbound call, not after", () => {
    // The whole point is the outbound request. A claim after lookupWord has
    // already fired protects nothing - the quota is spent by then, and on a
    // miss dictionary.ts has already written its negative-cache row.
    const claim = searchDictionary.indexOf("claim_rate_limit_slot");
    const lookup = searchDictionary.indexOf("lookupWord(");
    const suggest = searchDictionary.indexOf("suggestSpelling(");
    assert.ok(claim > 0 && claim < lookup, "the slot must be claimed before lookupWord");
    assert.ok(claim < suggest, "the slot must be claimed before suggestSpelling");
  });

  test("identity is still established first", () => {
    // The claim is keyed on the signed-in id (CLAUDE.md non-negotiable #3),
    // so getCurrentUserId has to have run before it - and the existing
    // ordering fix, which put identity above both outbound calls, must not be
    // undone by moving the claim above it.
    assert.ok(
      searchDictionary.indexOf("getCurrentUserId()") <
        searchDictionary.indexOf("claim_rate_limit_slot"),
      "the claim must be keyed on an id the server established"
    );
  });

  test("an empty search costs nothing", () => {
    // "" never reaches the dictionary, so it must never burn a slot either -
    // otherwise a student mashing the button on an empty box spends their own
    // budget on nothing.
    assert.ok(
      searchDictionary.indexOf('return { status: "empty" }') <
        searchDictionary.indexOf("claim_rate_limit_slot"),
      "the empty-input return must come before the claim"
    );
  });

  test("a refused claim returns a value the Bank screen already renders", () => {
    // BankResult is a closed union and BankSearch.tsx renders exactly three of
    // its members. A new status would render NOTHING - the student would watch
    // "Looking it up..." disappear and be left with a blank card.
    assert.match(
      searchDictionary,
      /claimed !== true[\s\S]{0,200}status: "error"/,
      "a refusal must come back as a status the screen draws"
    );
  });
});

describe("the practice screen's word collector is metered too", () => {
  test("quickAddWord claims a slot before its lookup", () => {
    assert.ok(quickAddWord.includes("claim_rate_limit_slot"), "quickAddWord must claim a slot");
    assert.ok(
      quickAddWord.indexOf("claim_rate_limit_slot") < quickAddWord.indexOf("lookupWord("),
      "the slot must be claimed before lookupWord"
    );
  });

  test("the 'add it anyway' bypass is not caught by the dictionary limit", () => {
    // skipLookup makes no outbound call at all - it is a blind insert into the
    // student's own library, the same one the My-library form already does
    // unmetered. Gating it would take away the escape hatch a student needs
    // exactly when the dictionary path has just refused them.
    assert.ok(
      quickAddWord.indexOf("skipLookup") < quickAddWord.indexOf("claim_rate_limit_slot"),
      "the skipLookup bypass must return before the dictionary claim"
    );
  });

  test("a refusal still keeps the student's word", () => {
    // The collect-word modal has no refusal state: every result that is not
    // "invalid" goes to finishAdded, which prints a green tick. So the refusal
    // takes the branch that is already true of it - stored, not defined - and
    // never claims a definition arrived.
    assert.match(
      quickAddWord,
      /claimed !== true\)[\s\S]{0,120}insertWord\(userId, \{ word: trimmed, definition: "" \}\)/,
      "a refusal must still store the word rather than losing it"
    );
  });
});

describe("each endpoint spends its own budget", () => {
  const kindOf = (body: string) => {
    const m = body.match(/p_kind:\s*"([a-z_]+)"/);
    assert.ok(m, "the claim must name a kind");
    return m[1];
  };

  test("the three kinds are distinct", () => {
    const kinds = [kindOf(searchDictionary), kindOf(quickAddWord), kindOf(recordCheckpoint)];
    assert.equal(
      new Set(kinds).size,
      3,
      `one endpoint's refusals must not eat another's budget: ${kinds.join(", ")}`
    );
  });

  test("none of them borrows an existing kind", () => {
    // rate_limit_slots is keyed on (user_id, kind). Reusing "bug_report" here
    // would mean a student who looked up ten words could no longer tell the
    // owner the site is broken.
    const taken = ["bug_report", "bug_report_attachment", "support_post", "support_thread"];
    for (const body of [searchDictionary, quickAddWord, recordCheckpoint]) {
      assert.ok(!taken.includes(kindOf(body)), `${kindOf(body)} is already another endpoint's budget`);
    }
  });

  test("both ceilings are claimed in one call, per endpoint", () => {
    // Two separate claims would let a request refused by the daily ceiling
    // consume the spacing slot first, so a student already over their daily
    // limit would ALSO be told to wait a minute.
    for (const [name, body] of [
      ["searchDictionary", searchDictionary],
      ["quickAddWord", quickAddWord],
      ["recordCheckpoint", recordCheckpoint],
    ] as const) {
      assert.equal(
        (body.match(/claim_rate_limit_slot/g) || []).length,
        1,
        `${name} must claim once, with both windows`
      );
      assert.ok(body.includes("p_max_in_short"), `${name} needs a short window`);
      assert.ok(body.includes("p_max_in_day"), `${name} needs a daily ceiling`);
    }
  });

  test("an unreadable claim refuses rather than falling through", () => {
    // Fails closed, like every other limit here. What is being protected is a
    // third-party quota nobody at SAT TOP controls and a table shared by every
    // student, so an unreadable claim is not permission.
    //
    // Asserted by POSITION rather than by branch shape: whatever the claim
    // failure does, the function must have returned before it reaches the
    // operation the claim exists to guard.
    for (const [name, body, guarded] of [
      ["searchDictionary", searchDictionary, "lookupWord("],
      ["quickAddWord", quickAddWord, "lookupWord("],
      // recordCheckpoint now READS its own rows alongside the claim (one wave
      // instead of three), so the thing the claim guards is the first WRITE.
      ["recordCheckpoint", recordCheckpoint, ".update(payload)"],
    ] as const) {
      assert.ok(body.includes("claimError"), `${name} must handle a failed claim`);
      const decided = body.indexOf("claimError");
      const guardedAt = body.indexOf(guarded);
      assert.ok(guardedAt > decided, `${name} must claim before ${guarded}`);
      assert.match(
        body.slice(decided, guardedAt),
        /\breturn\b/,
        `${name} must return on a failed claim, not carry on to ${guarded}`
      );
    }
  });
});

describe("the ceilings are numbers real work never reaches", () => {
  // A limit that fires during honest use is a worse bug than the one it fixes.
  // A student looking words up while reading a passage is legitimately fast,
  // and typing a word into the Bank box takes seconds, so per-minute ceilings
  // are set an order of magnitude above what a person can physically do.
  test("dictionary lookups: fast enough for a reader, slow enough for a loop", () => {
    const perMinute = constant(vocabulary, "MAX_DICTIONARY_LOOKUPS_PER_MINUTE");
    const perDay = constant(vocabulary, "MAX_DICTIONARY_LOOKUPS_PER_DAY");
    assert.ok(perMinute >= 30, `${perMinute}/minute could interrupt a fast reader`);
    assert.ok(perMinute <= 60, `${perMinute}/minute is one per second - not a ceiling`);
    assert.ok(perDay >= 500, `${perDay}/day could cut off a heavy vocabulary day`);
    assert.ok(perDay <= 2000, `${perDay}/day leaves the shared quota wide open`);
  });

  test("collected words: above any real session, below a script", () => {
    const perMinute = constant(vocabulary, "MAX_QUICK_ADDS_PER_MINUTE");
    const perDay = constant(vocabulary, "MAX_QUICK_ADDS_PER_DAY");
    assert.ok(perMinute >= 20, `${perMinute}/minute could interrupt a student collecting words`);
    assert.ok(perMinute <= 60, `${perMinute}/minute is not a ceiling`);
    assert.ok(perDay >= 200, `${perDay}/day is reachable in a long study day`);
    assert.ok(perDay <= 1000, `${perDay}/day is too loose to matter`);
  });

  test("checkpoints: one per finished batch, and nobody finishes twenty a minute", () => {
    const perMinute = constant(performance, "MAX_CHECKPOINTS_PER_MINUTE");
    const perDay = constant(performance, "MAX_CHECKPOINTS_PER_DAY");
    assert.ok(perMinute >= 10, `${perMinute}/minute is close to a real Endless run`);
    assert.ok(perMinute <= 60, `${perMinute}/minute is not a ceiling`);
    assert.ok(perDay >= 200, `${perDay}/day could cut off a student practising all day`);
    assert.ok(perDay <= 2000, `${perDay}/day is too loose to matter`);
  });
});

describe("a checkpoint records what the server saw, not what the client said", () => {
  test("no session id, no checkpoint", () => {
    // The unique index is partial - `where session_id is not null` - so in
    // Postgres a NULL session_id conflicts with nothing and that path could
    // insert for ever. The only caller always passes one
    // (QuestionScreen.handleAdvance, inside `else if (session?.id)`), so
    // closing it costs no legitimate flow anything.
    assert.match(
      recordCheckpoint,
      /if \(!sessionId\) return false;/,
      "a checkpoint with no session must be refused"
    );
  });

  test("the refusal happens before anything is written or read", () => {
    const guard = recordCheckpoint.indexOf("if (!sessionId) return false;");
    assert.ok(guard >= 0, "the guard must exist before it can come first");
    assert.ok(
      guard < recordCheckpoint.indexOf('.from("practice_checkpoints")'),
      "the guard must come before the write"
    );
    assert.ok(
      guard < recordCheckpoint.indexOf("entriesFromSession("),
      "the guard must come before the session read"
    );
  });

  test("a session that is not this student's records nothing", () => {
    // A forged POST naming a random UUID used to fall through to the caller's
    // array, which is the same hole as sessionId: null with an extra step.
    assert.match(
      recordCheckpoint,
      /unknown-session[\s\S]{0,160}return false/,
      "a session the server cannot attribute to this student must record nothing"
    );
  });

  test("the client's array no longer wins over a server account of zero", () => {
    // `fromServer && fromServer.length > 0 ? fromServer : entries` meant that a
    // run the server sees as empty was recorded from the browser's numbers.
    assert.doesNotMatch(
      recordCheckpoint,
      /fromServer\s*&&\s*fromServer\.length\s*>\s*0\s*\?\s*fromServer\s*:\s*entries/,
      "an empty server account must record nothing, not the client's claim"
    );
  });

  test("the client's array survives only as a transient-failure fallback", () => {
    // Deleting it outright would lose a real checkpoint whenever the session
    // read has a bad moment, and the answers themselves are already safe on
    // the server (CLAUDE.md #5) - so the fallback stays, reachable only when
    // the read genuinely errored, which a caller cannot induce.
    assert.match(
      recordCheckpoint,
      /unreadable/,
      "the fallback must be reachable only from a failed read"
    );
    assert.ok(recordCheckpoint.includes("entries"), "the caller's array is still the last resort");
  });

  test("user_id is still the server's, never the caller's", () => {
    // The one thing that was never wrong here, and must stay that way.
    assert.match(performance, /const userId = await getCurrentUserId\(\);/);
    assert.match(
      recordCheckpoint,
      /\.insert\(\{ user_id: userId, session_id: sessionId, \.\.\.payload \}\)/
    );
  });
});
