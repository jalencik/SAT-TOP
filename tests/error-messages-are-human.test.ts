import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// WHAT A FAILURE IS ALLOWED TO SAY TO A STUDENT.
//
// Next strips the message off an error thrown out of a server action in a
// production build, so `catch (e) { show(e.message) }` never shows the sentence
// somebody wrote - it shows "Minified React error #441; visit
// https://react.dev/errors/441 ...", or, on the dropped mobile connection that
// is the normal case for this audience, "Failed to fetch". A raw Supabase error
// is the other half of the same defect: it survives the wire intact and prints
// a table and a check-constraint name to a 14-year-old.
//
// src/lib/admin-result.ts already draws the line (AdminRefusal = a sentence
// written for a reader, anything else = a sentence for the reader plus the real
// detail in the server log). tests/admin-ux.test.ts and
// tests/admin-action-results.test.ts pin that for the admin panel. This file
// pins it for the surfaces a STUDENT reaches, which is where nobody was
// looking.
//
// -------------------------------------------------------------- SCOPE, and why
//
// Swept: every .ts/.tsx under src/, minus three deliberate exclusions.
//
//   * src/components/admin/**, src/app/app/admin/**, src/lib/*admin*.ts -
//     staff-only, and already pinned by the two admin test files above.
//     src/lib/admin-result.ts is excluded by that same rule, which matters:
//     its `message: error.message` IS the correct pattern - it runs only in the
//     `error instanceof AdminRefusal` branch, where the message is prose
//     somebody wrote on purpose.
//   * error.tsx / global-error.tsx - React route boundaries. They pass
//     error.message to reportClientError, i.e. to the server log where it
//     belongs, and render fixed prose. That is the destination this file wants
//     for a raw message, not a violation of it.
//
// Not swept for: console.error / console.warn. Logging the real error is
// correct and required - it is the half of the rule that keeps the detail
// recoverable. The patterns below are written so a log line can never match
// one; "logging the real error is not a leak" proves it.
//
// Source text, not imports: every file that matters here is "use server" or
// "use client" and pulls Clerk and Supabase in at import time, so none of them
// load under --conditions=react-server. Same reason as tests/community.test.ts.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true, so files under src arrive with \r\n. Normalised before
// anything is matched, or a pattern written with \n passes by accident.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
// Comments come out first. Three of the files below explain this very rule in
// prose, and a sweep that read its own documentation as a violation would be
// worse than no sweep.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const OUT_OF_SCOPE = [
  /^src\/components\/admin\//,
  /^src\/app\/app\/admin\//,
  /^src\/lib\/[a-z-]*admin[a-z-]*\.ts$/,
  /(?:^|\/)(?:global-)?error\.tsx$/,
];

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) sourceFiles(rel, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(rel);
  }
  return out;
}

const IN_SCOPE = sourceFiles("src").filter((f) => !OUT_OF_SCOPE.some((re) => re.test(f)));

// The identifiers a catch block binds. Deliberately not a bare `.message`:
// row.message_id, payload.choices[0].message and phase.message are all
// ordinary data, and a sweep that shouted about those would be ignored inside
// a week.
const CAUGHT = "(?:e|err|error|ex|cause)";
const LEAKS = [
  {
    name: "a thrown message chosen over the sentence beside it",
    // `e instanceof Error ? e.message : "..."` - the honest half is unreachable
    // dead code, because everything that arrives here IS an Error.
    re: new RegExp("instanceof Error\\s*\\?\\s*" + CAUGHT + "\\.message"),
  },
  {
    name: "a caught error's message pushed into React state",
    re: new RegExp("set[A-Z][A-Za-z]*\\([^;]{0,200}?\\b" + CAUGHT + "\\.message\\b"),
  },
  {
    name: "a raw error message returned to the browser as a field",
    re: new RegExp("(?:error|message)\\s*:\\s*" + CAUGHT + "\\.message\\b"),
  },
  {
    name: "a raw error message returned as the value itself",
    re: new RegExp("return\\s+" + CAUGHT + "\\.message\\b"),
  },
] as const;

// KNOWN, STILL LEAKING, AND DELIBERATELY NOT SILENT.
//
// EMPTY, and it stays empty. It held one entry: friendlySaveError in
// BankSearch.tsx, which returned e.message whenever it did not match the
// string "unexpected response" - and addWordFromBank is a server action, so in
// production the message is React's masked paragraph, which passes that filter
// and reached the student's screen. Fixed on 2026-09-10 (the file now shows
// one written sentence and nothing else), so the entry came off, which is
// exactly what the assertion below asks for.
//
// This list is asserted to be EXACTLY right below: fix the file and this test
// tells you to delete the entry; leak somewhere new and the sweep fails. A new
// entry here needs a reason written beside it and a name attached to it - it
// is a quarantine, not a waiver.
const KNOWN_UNFIXED: string[] = [];

function leaksIn(file: string): string[] {
  const src = stripComments(read(file));
  return LEAKS.filter((leak) => leak.re.test(src)).map((leak) => leak.name);
}

describe("the sweep looks at the right things", () => {
  test("it covers the student surfaces the three findings came from", () => {
    for (const f of [
      "src/components/vocabulary/WordCard.tsx",
      "src/lib/bug-reports.ts",
      "src/lib/community.ts",
      "src/components/community/CommunityChat.tsx",
    ]) {
      assert.ok(IN_SCOPE.includes(f), `${f} fell out of scope`);
    }
    assert.ok(IN_SCOPE.length > 100, `only ${IN_SCOPE.length} files swept - the walk is broken`);
  });

  test("logging the real error is not a leak", () => {
    // The rule is "log the detail, show a sentence". A sweep that punished the
    // logging half would push people into swallowing errors instead.
    const good = [
      'catch (error) { console.error("[bug-reports] insert failed:", error); }',
      'console.warn("[bug-reports] could not read the profile:", clerkError);',
      "console.error(`[admin] action failed:`, error.message);",
    ];
    for (const sample of good) {
      for (const leak of LEAKS) assert.doesNotMatch(sample, leak.re, `${leak.name} fired on a log line`);
    }
  });

  test("ordinary data called message is not a leak", () => {
    const good = [
      "const message = messageById.get(row.message_id);",
      "text = payload.choices?.[0]?.message?.content?.trim() ?? '';",
      "{phase.message}",
      "if (!result.ok) setError(result.message || FALLBACK);",
    ];
    for (const sample of good) {
      for (const leak of LEAKS) assert.doesNotMatch(sample, leak.re, `${leak.name} fired on ${sample}`);
    }
  });

  test("it can see the three defects it was written for", () => {
    // Verbatim from the code as it stood before this change. If a later
    // rewrite of the patterns stops matching these, the sweep has gone blind
    // and every assertion below it is worthless.
    const wasShipped = [
      'setError(e instanceof Error ? e.message : "Could not delete this word.");',
      "if (error) return { ok: false, error: error.message };",
      'setErrorMsg(err instanceof Error ? err.message : "Could not block that student.");',
      'setErrorMsg(err instanceof Error ? err.message : "Could not delete that message.");',
    ];
    for (const sample of wasShipped) {
      assert.ok(
        LEAKS.some((leak) => leak.re.test(sample)),
        `the sweep no longer catches: ${sample}`
      );
    }
  });
});

describe("no student-facing surface prints an error object at a student", () => {
  test("nothing in scope leaks except what is written down as still leaking", () => {
    const found = IN_SCOPE.filter((f) => leaksIn(f).length > 0);
    const unexpected = found.filter((f) => !KNOWN_UNFIXED.includes(f));
    assert.deepEqual(
      unexpected,
      [],
      "these show a student an error object's own words: " +
        unexpected.map((f) => `${f} (${leaksIn(f).join(", ")})`).join("; ")
    );
  });

  test("the known-unfixed list is exactly the files that are still leaking", () => {
    // So it can only ever shrink. Fixing BankSearch.tsx makes this fail with
    // "delete the entry", which is the correct next move.
    const stillLeaking = KNOWN_UNFIXED.filter((f) => leaksIn(f).length > 0);
    assert.deepEqual(
      stillLeaking,
      KNOWN_UNFIXED,
      "one of these is fixed now - remove it from KNOWN_UNFIXED"
    );
  });
});

// --------------------------------------------------------- the three findings

// Words that are true of a database and mean nothing to a 14-year-old in
// Uzbekistan reading English as a second language.
const JARGON = /\b(payload|constraint|relation|exception|session|token)s?\b/i;

function houseStyle(sentence: string, where: string) {
  assert.doesNotMatch(sentence, JARGON, `${where} uses a word a student cannot read: ${sentence}`);
  assert.doesNotMatch(sentence, /!/, `${where} shouts: ${sentence}`);
  assert.doesNotMatch(sentence, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, `${where} has an emoji`);
}

describe("finding 15 - deleting a vocabulary word", () => {
  const src = stripComments(read("src/components/vocabulary/WordCard.tsx"));
  const SENTENCE = "Could not delete this word. Check your connection and try again.";

  test("the delete handler no longer mines the thrown error for words", () => {
    assert.doesNotMatch(
      src,
      /instanceof Error/,
      "the same file's own comment says this message is framework noise, never a sentence"
    );
  });

  test("it says the same kind of thing the save handler beside it says", () => {
    assert.ok(src.includes(SENTENCE), `expected the wording: ${SENTENCE}`);
    assert.ok(src.includes("Could not save this word. Check your connection and try again."));
    houseStyle(SENTENCE, "WordCard delete");
  });
});

describe("finding 16 - the screen a student uses to say something is broken", () => {
  const lib = stripComments(read("src/lib/bug-reports.ts"));
  const SENTENCE = "Something went wrong sending that. Please try again in a moment.";

  test("no Postgres message is handed to the browser", () => {
    assert.doesNotMatch(
      lib,
      /error:\s*error\.message/,
      'the report dialog would print something like: new row for relation "bug_reports" violates ...'
    );
  });

  test("the failed insert logs the real error and returns a written sentence", () => {
    const from = lib.indexOf('.from("bug_reports")');
    assert.ok(from > -1, "bug-reports.ts no longer inserts into bug_reports - update this test");
    const insert = lib.slice(from, from + 700);
    assert.match(
      insert,
      /console\.error\("\[bug-reports\] could not save the report:", error\)/,
      "the detail has to survive somewhere, and the server log is where it is useful"
    );
    assert.ok(insert.includes(SENTENCE), `expected the wording: ${SENTENCE}`);
    houseStyle(SENTENCE, "bug report insert failure");
  });

  test("it reuses the sentence the same function already had, not a second dialect", () => {
    // The rate-limit failure fourteen lines above says exactly this. One
    // wording for one situation is the whole point of "one place to look".
    assert.ok((lib.match(new RegExp(SENTENCE.replace(/\./g, "\\."), "g")) ?? []).length >= 2);
  });
});

describe("finding 26 - blocking and deleting in the Community room", () => {
  const lib = stripComments(read("src/lib/community.ts"));
  const chat = stripComments(read("src/components/community/CommunityChat.tsx"));

  function bodyOf(name: string): string {
    const start = lib.indexOf(`async function ${name}(`);
    assert.ok(start > -1, `${name} not found in src/lib/community.ts`);
    return lib.slice(start, lib.indexOf("\n}\n", start));
  }

  for (const action of ["deleteMessage", "blockUser"] as const) {
    test(`${action} hands back a value, the way unblockUser already does`, () => {
      assert.match(
        lib,
        new RegExp(`export async function ${action}\\([^)]*\\): Promise<AdminResult>`),
        `${action} still throws its refusal into a boundary that deletes it`
      );
      assert.match(lib, new RegExp(`runAdminAction\\(\\(\\) => ${action}Impl\\(`));
    });

    test(`${action} still re-checks the caller's role, in the same place`, () => {
      // The conversion moves a body into an Impl, and that is exactly where a
      // guard gets dropped. A "use server" export is a public HTTP endpoint
      // whose id ships in the browser bundle, so this is the whole security
      // boundary, not a button-hiding convenience.
      assert.match(
        bodyOf(`${action}Impl`),
        /await requireRole\(STAFF_ROLES\)/,
        `${action} lost its own role check in the conversion`
      );
    });
  }

  test("the students-only rule survives as a sentence somebody can read", () => {
    assert.match(
      bodyOf("blockUserImpl"),
      /throw new AdminRefusal\("Only students can be blocked from Community\."\)/,
      "a plain Error here is replaced by framework text before anyone reads it"
    );
  });

  test("the room reads the outcome instead of catching for words", () => {
    assert.doesNotMatch(chat, /instanceof Error/);
    assert.ok(
      (chat.match(/if \(!result\.ok\)/g) ?? []).length >= 2,
      "both moderation controls must look at what came back"
    );
    assert.match(chat, /result\.message \|\| /, "the returned sentence wins over the fallback");
  });

  test("an unreachable server still reads differently from a refusal", () => {
    const NETWORK = "Could not reach the server. Nothing was changed.";
    const FALLBACKS = [
      "Could not delete that message. Try again, and if it happens twice tell your developer.",
      "Could not block that student. Try again, and if it happens twice tell your developer.",
    ];
    assert.ok(chat.includes(NETWORK), `expected the house wording: ${NETWORK}`);
    for (const fallback of FALLBACKS) {
      assert.ok(chat.includes(fallback), `expected the fallback wording: ${fallback}`);
      assert.notEqual(fallback, NETWORK);
      houseStyle(fallback, "CommunityChat");
    }
    houseStyle(NETWORK, "CommunityChat");
  });

  test("the moderation queue is not told an action worked when it did not", () => {
    // deleteReportedMessage and blockReportedAuthor call these two. A value
    // that nobody looks at is worse than the throw it replaced: the report
    // would be closed and the card turned green over a delete that failed.
    for (const caller of ["deleteReportedMessage", "blockReportedAuthor"]) {
      const body = bodyOf(caller);
      assert.match(body, /const deleted = await deleteMessage\(messageId\)/, caller);
      assert.match(body, /if \(!deleted\.ok\)/, `${caller} ignores a failed delete`);
    }
    const block = bodyOf("blockReportedAuthor");
    assert.match(block, /if \(!blocked\.ok\)/, "blockReportedAuthor ignores a failed block");
  });
});

// ------------------------------------------- the entry this file wrote down

describe("saving a word from the Bank", () => {
  const src = stripComments(read("src/components/vocabulary/BankSearch.tsx"));
  const SENTENCE = "Could not save that word. Check your connection and try again.";

  test("the save handler no longer mines the thrown error for words", () => {
    // friendlySaveError kept e.message unless it matched /unexpected
    // response/i, and addWordFromBank is a server action: in production the
    // thrown message is React's masked paragraph, which does not match that
    // filter. It sailed through and was printed under the card.
    assert.doesNotMatch(src, /\be\.message\b/, "the caught error's own words still reach the student");
    assert.doesNotMatch(
      src,
      /unexpected response/i,
      "the filter that let the masked framework message through is still here",
    );
  });

  test("it says the same kind of thing the word list beside it says", () => {
    assert.ok(src.includes(SENTENCE), `expected the wording: ${SENTENCE}`);
    houseStyle(SENTENCE, "BankSearch save");
  });
});

// ------------------------------------ a refusal that named the wrong culprit

describe("the dictionary refusing because a student was quick, not because it is down", () => {
  const bank = stripComments(read("src/components/vocabulary/BankSearch.tsx"));
  const modal = stripComments(read("src/components/practice/AddVocabWordModal.tsx"));
  const lib = stripComments(read("src/lib/vocabulary.ts"));

  test("both dictionary paths really can refuse for a second reason now", () => {
    assert.match(lib, /p_kind: "dictionary_lookup"/, "the Bank lookup is no longer rate limited");
    assert.match(lib, /p_kind: "dictionary_quick_add"/, "the collect-word path is no longer rate limited");
  });

  test("nothing on the wire tells the two reasons apart, so neither screen may name one", () => {
    // searchDictionary answers a rate-limit refusal with the same bare
    // { status: "error" } an outage gets, and quickAddWord answers one with
    // the same definition-less "added" an outage gets. A component that named
    // a cause would be guessing, and would be wrong half the time.
    //
    // THIS TEST IS THE PERMISSION SLIP. The day BankResult's error member
    // carries a reason, this fails - and that is the signal that the wording
    // below may be split into an outage sentence and a slow-down sentence.
    assert.match(lib, /\|\s*\{\s*status:\s*"error"\s*\}/, "BankResult's error member changed shape");
    assert.doesNotMatch(
      lib,
      /status:\s*"error";\s*reason/,
      "the refusal now carries a reason - split the wording in BankSearch.tsx",
    );
  });

  test("the Bank card blames nobody and tells the student the one thing that helps", () => {
    const SENTENCE =
      "Could not look that word up just now. Nothing is wrong with your connection - wait a moment and try again.";
    assert.ok(bank.includes(SENTENCE), `expected the wording: ${SENTENCE}`);
    assert.doesNotMatch(
      bank,
      /dictionary service is not responding/i,
      "a rate-limited student is told a third party is down, which is not what happened",
    );
    assert.doesNotMatch(bank, /the problem is on the dictionary's side/i);
    houseStyle(SENTENCE, "BankSearch lookup refusal");
  });

  test("the collect-word modal stops blaming the dictionary for a word it did save", () => {
    const SENTENCE = "but we could not fill in the meaning, so write it yourself in My library.";
    assert.ok(modal.includes(SENTENCE), `expected the wording: ${SENTENCE}`);
    assert.doesNotMatch(
      modal,
      /could not reach the dictionary/i,
      "the word was saved without a meaning; why is a guess, and it is the wrong guess when the refusal was a rate limit",
    );
    houseStyle(SENTENCE, "AddVocabWordModal saved-without-a-meaning");
  });
});
