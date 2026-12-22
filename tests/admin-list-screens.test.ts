import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE ADMIN PANEL IS READ BY SOMEONE WHO HAS NEVER WRITTEN CODE.
//
// Every sentence on these five screens has to survive one question: would a
// smart thirty-year-old who does not know what a slug, a payload, a session or
// a user agent is understand it instantly, and know what to do next? The
// screens kept failing that in small ways that nobody notices while reading
// the source, because to a programmer the jargon reads as precision.
//
// Page modules cannot be imported under `node --conditions=react-server`, so
// every assertion below runs against SOURCE TEXT - the same pattern as
// tests/copy.test.ts and tests/practice-page.test.ts.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true, so most files on disk are CRLF. Slicing or matching
// across a "\n" that is really a "\r\n" silently misses.
// The house convention for an apostrophe in JSX text is &apos; (react's
// no-unescaped-entities rule), but what he reads on the phone is an
// apostrophe - so decode the two entities this codebase uses before asserting
// on any sentence, or every assertion has to be written in HTML.
const read = (p: string) =>
  readFileSync(path.join(ROOT, p), "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/&apos;|&rsquo;/g, "'")
    .replace(/&amp;/g, "&");

// Comments quote the old wording while explaining why it changed, so a sweep
// that reads them would fail on the very sentence that documents the fix.
const stripComments = (src: string) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

// A sentence in JSX gets wrapped by the formatter, so the source holds a
// newline and eight spaces in the middle of words he reads as one line. Every
// assertion about a SENTENCE runs against a whitespace-collapsed copy;
// assertions about structure (a class name, a rendered expression) do not.
const prose = (src: string) => src.replace(/\s+/g, " ");

const SCREENS = {
  bugReports: "src/app/app/admin/bug-reports/page.tsx",
  messages: "src/app/app/admin/messages/page.tsx",
  errors: "src/app/app/admin/errors/page.tsx",
  vocabulary: "src/app/app/admin/vocabulary/page.tsx",
  pastPapers: "src/app/app/admin/past-papers/page.tsx",
};

// WHAT HE ACTUALLY READS, and nothing else. Two sources, both deliberately
// narrow so the sweep below cannot go noisy:
//
//   1. literal text between JSX tags - `<p ...>Not built yet.</p>`;
//   2. quoted strings, minus the lines that are plainly machinery.
//
// Code identifiers are excluded by construction, which matters because React's
// own `key={...}` prop and `Record<string, string>` would otherwise trip a
// banned-word list containing "key". Neither is ever inside a tag body or a
// quoted string here.
function visibleStrings(file: string): string[] {
  // JSX spacers split one sentence into two text nodes, so a sentence written
  // as `the same tables{" "}<code>...` would slip past the sweep entirely.
  // They are rendered as a space, so treat them as one.
  const src = stripComments(read(file)).replace(/\{["']\s["']\}/g, " ");
  const out: string[] = [];
  for (const m of src.matchAll(/>([^<>{}]+)</g)) out.push(m[1]);
  for (const line of src.split("\n")) {
    if (/\b(?:import|from)\b/.test(line)) continue;
    if (/className=|href=/.test(line)) continue;
    for (const m of line.matchAll(/"([^"\\]*)"/g)) out.push(m[1]);
  }
  return out.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

describe("no admin screen speaks to the owner in words he has no use for", () => {
  // Every one of these is a thing he has told me he does not know the meaning
  // of. A word here is not "advanced", it is noise that makes him close the
  // tab and ask someone else.
  const BANNED = /\b(?:slugs?|payloads?|MIME|object paths?|hosts?|sessions?|CDN|user[- ]agents?)\b/i;

  for (const [name, file] of Object.entries(SCREENS)) {
    test(`${name} uses none of them in anything on screen`, () => {
      const offenders = visibleStrings(file).filter((s) => BANNED.test(s));
      assert.deepEqual(offenders, [], `jargon left on the ${name} screen`);
    });
  }
});

describe("bug reports: the attachment link says what it is and can be tapped", () => {
  const src = stripComments(read(SCREENS.bugReports));

  test("it names the thing the student sent", () => {
    assert.match(src, /See the student's screenshot/);
    assert.doesNotMatch(src, /View attachment/);
  });

  test("it is a real touch target, not a 16px line of text", () => {
    // CLAUDE.md rule 6: 44x44 minimum. It was `inline-block text-xs`.
    // Searched forwards from the block itself: the filter link above it on the
    // page closes an <a> first, and a bare indexOf("</a>") would slice
    // backwards and silently hand back an empty string.
    const start = src.indexOf("r.attachmentUrl && (");
    const anchor = src.slice(start, src.indexOf("</a>", start));
    assert.ok(anchor.length > 0, "attachment link not found");
    assert.match(anchor, /min-h-11/);
    assert.match(anchor, /inline-flex/);
    assert.doesNotMatch(anchor, /inline-block/);
  });
});

describe("the panel has ONE way of hiding what is already dealt with", () => {
  // The Errors screen already had this control and the other two had nothing,
  // so their lists grew forever. Three screens, one idiom, one URL shape.
  test("errors keeps the control the other two are copying", () => {
    const src = stripComments(read(SCREENS.errors));
    assert.match(src, /Show resolved too/);
    assert.match(src, /Show unresolved only/);
    assert.match(src, /\?all=1/);
  });

  test("bug reports gains the same words and the same address", () => {
    const src = stripComments(read(SCREENS.bugReports));
    assert.match(src, /Show resolved too/);
    assert.match(src, /Show unresolved only/);
    assert.match(src, /\/app\/admin\/bug-reports\?all=1/);
  });

  test("messages gains it in its own vocabulary, because its rows close rather than resolve", () => {
    const src = stripComments(read(SCREENS.messages));
    assert.match(src, /Show closed too/);
    assert.match(src, /Show open only/);
    assert.match(src, /\/app\/admin\/messages\?all=1/);
  });

  for (const name of ["bugReports", "messages"] as const) {
    test(`${name}'s filter is tappable and survives a reload`, () => {
      const src = stripComments(read(SCREENS[name]));
      const link = src.slice(src.indexOf("?all=1"));
      assert.match(link.slice(0, 400), /min-h-11/);
      // A link, not a button: ?all=1 has to survive a reload and a shared
      // address, exactly as it does on the Errors screen.
      assert.match(src, /searchParams/);
    });
  }
});

describe("messages: a status reads like every other status in the panel", () => {
  const src = stripComments(read(SCREENS.messages));

  test("Open and Closed are capitalised, not printed raw from the database", () => {
    assert.doesNotMatch(src, />\s*\{t\.status\}\s*</);
    assert.match(src, /"Open"/);
    assert.match(src, /"Closed"/);
  });
});

describe("errors: the most jargon-dense screen in the panel", () => {
  const src = stripComments(read(SCREENS.errors));
  const flat = prose(src);

  test("the line that already worked is left alone", () => {
    assert.match(
      flat,
      /Pages that failed for a student\. Recorded automatically - nobody has to report them\./
    );
  });

  test("the browser's version of the message is attributed to the phone", () => {
    assert.doesNotMatch(flat, /Reported by the browser as/);
    assert.match(flat, /What the student's phone said:/);
  });

  test("the unverified-wording warning is a sentence, not a caveat about auth", () => {
    assert.doesNotMatch(flat, /treat the wording above as unverified/);
    assert.match(
      flat,
      /Nobody was signed in when this was sent, so the wording above may not be reliable\./
    );
  });

  // Everything only a developer can use is in one block. What the page prints
  // from real records, in it and above it, is in tests/error-groups.test.ts.
  const block = src.slice(src.indexOf("<details"), src.indexOf("</details>"));

  test("the raw exception text is labeled as the computer's own words, and says who to send it to", () => {
    // Unavoidable text he cannot read. Unlabeled, it looks like something he
    // is failing to understand; labeled, it is obviously not addressed to him.
    const words = block.indexOf("cause.serverSaid.map");
    assert.ok(words > 0, "the exception paragraph moved");
    const label = prose(block.slice(0, words));
    assert.match(label, /The computer's own words/);
    assert.match(label, /You are not meant to understand this\. Copy all of it and send it to your developer\./);
  });

  test("the codes and the ~200 characters of device noise are in the same block", () => {
    assert.doesNotMatch(flat, /Reference:/);
    assert.match(block, /Codes:/);
    assert.match(block, /Devices:/);
    assert.equal(src.split("userAgent").length, block.split("userAgent").length, "device noise outside the block");
  });

  test("the block is behind a toggle that can be tapped", () => {
    // Closed by default, or it is not a toggle.
    assert.doesNotMatch(block, /\bopen\b\s*(?:>|=)/);
    assert.match(block, /<summary className="[^"]*\bmin-h-11\b/);
  });
});

describe("vocabulary: an honest placeholder that promises nothing", () => {
  const src = prose(stripComments(read(SCREENS.vocabulary)));

  test("the subtitle stops implying there is something to manage", () => {
    assert.doesNotMatch(src, /Vocab bank management\./);
    assert.match(src, /Nothing to manage here yet\./);
  });

  test("the not-yet paragraph stops explaining itself in code-review language", () => {
    assert.doesNotMatch(src, /data model/);
    assert.doesNotMatch(src, /part of this change/);
    assert.match(
      src,
      /Uploading a shared word list for every student is on the list, but it is not built yet\./
    );
  });

  test("the two sentences that were already right are kept", () => {
    assert.match(src, /<h2[^>]*>Not built yet<\/h2>/);
    assert.match(src, /Every student keeps their own personal word list today/);
  });
});

describe("past papers: the shell explains the screen, not the repository", () => {
  const src = stripComments(read(SCREENS.pastPapers));
  const flat = prose(src);

  test("no source file is named at him", () => {
    // Naming a script he cannot run only tells him this screen is not for him.
    assert.doesNotMatch(src, /scripts\//);
    assert.doesNotMatch(src, /import-past-papers/);
    assert.doesNotMatch(src, /<code/);
  });

  test("nothing on screen mentions tables either", () => {
    assert.deepEqual(
      visibleStrings(SCREENS.pastPapers).filter((s) => /\btables?\b/i.test(s)),
      []
    );
  });

  test("the empty state, which was already right, still tells him what to do", () => {
    assert.match(flat, /Add one below and it appears on the student Past Papers page straight away\./);
  });
});
