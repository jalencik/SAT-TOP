import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE PAST PAPERS CATALOGUE, AFTER THE OWNER READ IT BACK TO US.
//
// Four complaints, four things pinned here:
//
//   (a) "remove that bullshit man, about digital SAT, we will add this feature
//       later" - the empty Digital SAT panel is gone, and nothing may quietly
//       put it back.
//   (b) "students should not add their scores themselves, rather, it should
//       calculate automatically" - the typed-in composite is gone. What a card
//       shows is counted from what the student actually answered, and from how
//       many students have opened the section. The first of those is user data
//       and is read scoped to the signed-in student; the second is an aggregate
//       and may not carry anybody's identity out of the database.
//   (c) "you are gonna add one more filter, it is gonna be for reading
//       section... the more categories student chooses the narrower it is gonna
//       get" - default "All types", and each type ADDED can only remove rows.
//   (d) "it is still lagging... switching between math reading and writing" -
//       the switch costs no server round trip at all.
//
// src/lib/past-papers.ts imports the service-role Supabase client and the two
// components are "use client" files, so none of the three can be imported under
// `node --conditions=react-server`. Everything below is therefore either a
// source-text assertion or a pure function LIFTED out of the source and run for
// real - the technique tests/paper-explanations-wiring.test.ts established.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true on this repo: git hands the same file back as LF in one
// checkout and CRLF in the next, and every assertion below is on source text.
// Normalising on the way in is the only reason these pass in both.
const read = (p: string): string =>
  readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

// A file's own comments legitimately discuss the words a test forbids on
// screen - the note above the removed Digital SAT block says "digital" several
// times on purpose - so every assertion about what the code DOES runs against
// the source with its comments removed.
const stripComments = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const PAGE = "src/app/app/past-papers/page.tsx";
const LIST = "src/components/practice/PastPapersList.tsx";
const TABS = "src/components/practice/SubjectTabLabel.tsx";
const LIB = "src/lib/past-papers.ts";

// A named function's body, sliced by BALANCING BRACES rather than by hunting
// for a closing brace in column 1 - these functions take object types whose own
// braces would otherwise be mistaken for the start of the body.
function functionBody(source: string, decl: string): string {
  const start = source.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is gone or renamed`);
  let i = source.indexOf("(", start);
  let parens = 0;
  for (; i < source.length; i++) {
    if (source[i] === "(") parens += 1;
    else if (source[i] === ")") {
      parens -= 1;
      if (parens === 0) break;
    }
  }
  const open = source.indexOf("{", i);
  assert.notEqual(open, -1, `${decl} has no body`);
  let depth = 0;
  for (let j = open; j < source.length; j++) {
    if (source[j] === "{") depth += 1;
    else if (source[j] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open, j + 1);
    }
  }
  assert.fail(`could not find the end of ${decl}`);
}

// Lifts a single-argument module-scope function out of a file that cannot be
// imported and returns it as a real, callable function. Works only while the
// function keeps every type annotation in its SIGNATURE and none in its body,
// and closes over nothing - which is exactly why it is written that way.
function liftFunction(source: string, name: string): (arg: unknown) => unknown {
  const decl = `function ${name}(`;
  const start = source.indexOf(decl);
  assert.notEqual(start, -1, `${name} is gone or renamed`);
  let i = start + decl.length - 1;
  let parens = 0;
  let paramsEnd = -1;
  for (; i < source.length; i++) {
    if (source[i] === "(") parens += 1;
    else if (source[i] === ")") {
      parens -= 1;
      if (parens === 0) {
        paramsEnd = i;
        break;
      }
    }
  }
  assert.notEqual(paramsEnd, -1, `${name} has no parameter list`);
  const argName = source.slice(start + decl.length, paramsEnd).split(":")[0].trim();
  const body = functionBody(source, decl);
  return new Function(argName, body.slice(1, -1)) as (arg: unknown) => unknown;
}

// ---------------------------------------------------------------------------
// (a) THE DIGITAL SAT PANEL IS GONE
// ---------------------------------------------------------------------------

describe("the Digital SAT panel the owner asked us to remove is gone", () => {
  const catalogue = [PAGE, LIST, TABS].map((f) => stripComments(read(f))).join("\n");

  test("no Digital SAT copy survives anywhere on the catalogue", () => {
    for (const phrase of [
      "Digital past papers",
      "digital-past-papers",
      "None yet",
      "Bluebook",
      "not put the papers above in here",
    ]) {
      assert.ok(
        !catalogue.includes(phrase),
        `"${phrase}" is still on the Past Papers screen`
      );
    }
  });

  test("the icon the panel existed to hang is not imported any more", () => {
    assert.doesNotMatch(
      stripComments(read(PAGE)),
      /MountainIcon/,
      "an import kept alive for a deleted block is how the block grows back"
    );
  });

  test("the note that says these are PAPER papers stays, because it is separate", () => {
    // The owner asked for the Digital SAT block to go, not for the disclosure
    // that explains what a student is actually opening. tests/copy.test.ts
    // pins the yellow line too. The subtitle that used to sit beside it came
    // off when the owner asked for fewer things on this screen, so this now
    // pins that it stayed off: the disclosure is the only line between the
    // heading and the list.
    const page = stripComments(read(PAGE));
    assert.match(page, /Paper SAT, 2017–2020 format/);
    assert.doesNotMatch(page, /Real printed SAT papers/, "the subtitle the owner asked to lose is back");
    const heading = page.indexOf('{t("Past Papers")}</h1>');
    const disclosure = page.indexOf("Paper SAT, 2017–2020 format");
    assert.ok(heading > -1 && disclosure > heading);
    assert.doesNotMatch(page.slice(heading, disclosure), /<p\b[^>]*>[^<{]*[A-Za-z]{3}/, "a line of copy sits between the heading and the disclosure");
  });
});

// ---------------------------------------------------------------------------
// (b) THE SCORE IS COUNTED, NEVER TYPED
// ---------------------------------------------------------------------------

describe("nobody types their own score any more", () => {
  const lib = stripComments(read(LIB));
  const list = stripComments(read(LIST));

  test("the server action, the table read and the control are all gone", () => {
    for (const gone of ["savePastPaperScore", "past_paper_scores", "readPaperScoreAverages", "readMyPaperScores"]) {
      assert.ok(!lib.includes(gone), `${gone} still exists in past-papers.ts`);
    }
    for (const gone of ["ScoreControl", "saveScore", "Add yours", "Average score", "MIN_SCORE", "MAX_SCORE"]) {
      assert.ok(!list.includes(gone), `${gone} still exists in PastPapersList.tsx`);
    }
  });

  test("the row a card is drawn from carries no hand-typed score", () => {
    const type = lib.slice(lib.indexOf("export type PastPaperListRow"));
    const body = type.slice(0, type.indexOf("\n};"));
    for (const gone of ["averageScore", "scoreCount", "myScore", "saveScore"]) {
      assert.ok(!body.includes(gone), `PastPaperListRow still carries ${gone}`);
    }
    for (const needed of ["myCorrect", "myAnswered", "takerCount"]) {
      assert.ok(body.includes(needed), `PastPaperListRow has no ${needed}`);
    }
  });

  test("the card shows correct-out-of-total, and no longer how many students sat it", () => {
    // "Taken by N students" came off the card with the rest of its four-row
    // list: it said nothing about whether THIS student should open the paper.
    // The row still carries takerCount (above) - removing the server read is a
    // separate change to src/lib/past-papers.ts.
    assert.match(list, /row\.myCorrect/);
    assert.match(list, /row\.questionCount/);
    assert.doesNotMatch(list, /row\.takerCount/, "the card prints a count of other students again");
    assert.doesNotMatch(list, /Taken by/);
    assert.doesNotMatch(list, /<input/, "a card with an input is a card you type a score into");
  });
});

describe("what is mine is read as mine, and what is everybody's names nobody", () => {
  const lib = stripComments(read(LIB));

  test("my own count filters by the signed-in user's id (CLAUDE.md #3)", () => {
    const fn = functionBody(lib, "async function readMyPastPaperResults(");
    assert.match(fn, /getCurrentUserId\(\)/, "identity must come from the session, never an argument");
    assert.match(fn, /\.eq\("user_id", userId\)/, "this read is one student's work");
  });

  test("the how-many-students count reads no answer and no score", () => {
    const fn = functionBody(lib, "async function readSectionTakerCounts(");
    // It has to touch user_id - counting distinct students is what it is for -
    // but it may not read what any of them answered or how they did.
    assert.doesNotMatch(fn, /is_correct/, "the aggregate must not read anybody's marks");
    assert.doesNotMatch(fn, /selected_choice/, "the aggregate must not read anybody's answers");
    assert.match(fn, /Map<string, number>/, "it returns counts, not rows");
  });

  test("no user id can reach the browser through a card", () => {
    const type = lib.slice(lib.indexOf("export type PastPaperListRow"));
    const body = type.slice(0, type.indexOf("\n};"));
    assert.ok(!/user_?id/i.test(body), "PastPaperListRow is serialised into the page");
  });

  test("both attempt reads are paged with a unique tiebreak", () => {
    // PostgREST caps an unbounded select at 1,000 rows and says nothing about
    // it. The failure here is not slowness, it is a WRONG COUNT printed as
    // fact on the screen that tells a student how they did.
    for (const name of ["readMyPastPaperResults", "readSectionTakerCounts"]) {
      const fn = functionBody(lib, `async function ${name}(`);
      assert.match(fn, /fetchAllRows</, `${name} is unpaged`);
      assert.match(fn, /\.order\("id"\)/, `${name} has no unique tiebreak`);
    }
  });
});

// ---------------------------------------------------------------------------
// (c) THE READING PASSAGE-TYPE FILTER
// ---------------------------------------------------------------------------

describe("the Reading passage-type filter starts at All types and only narrows", () => {
  const list = read(LIST);
  const listCode = stripComments(list);
  const matches = liftFunction(list, "matchesPassageTypes") as (arg: {
    types: string[] | null;
    chosen: string[];
  }) => boolean;

  test("the five types the owner named, and no sixth", () => {
    const lib = stripComments(read(LIB));
    const decl = lib.slice(lib.indexOf("export type ReadingPassageType"));
    const line = decl.slice(0, decl.indexOf(";"));
    for (const t of ["literature", "history", "social_science", "science", "paired"]) {
      assert.ok(line.includes(`"${t}"`), `${t} is not a passage type`);
    }
    assert.equal((line.match(/"/g) ?? []).length / 2, 5, "there are exactly five types");
  });

  test("it says All types until a type is chosen", () => {
    assert.match(listCode, /All types/);
  });

  test("choosing nothing shows everything, including an unclassified passage", () => {
    assert.equal(matches({ types: null, chosen: [] }), true);
    assert.equal(matches({ types: ["science"], chosen: [] }), true);
  });

  test("EVERY added type must match, so each one narrows the list", () => {
    const paired = { types: ["science", "paired"], chosen: [] as string[] };
    assert.equal(matches({ ...paired, chosen: ["science"] }), true);
    assert.equal(matches({ ...paired, chosen: ["science", "paired"] }), true);
    // A third type this passage does not carry removes it - narrower, never
    // wider. `some` would have kept it, and would have made every extra tick
    // show MORE rows than the tick before.
    assert.equal(matches({ ...paired, chosen: ["science", "paired", "history"] }), false);
    assert.equal(matches({ types: ["science"], chosen: ["science", "paired"] }), false);
  });

  test("an unclassified passage is hidden the moment any type is chosen", () => {
    // Nothing is forced into a bucket, so a passage with no type must not
    // masquerade as whichever one the student ticked.
    assert.equal(matches({ types: null, chosen: ["science"] }), false);
    assert.equal(matches({ types: [], chosen: ["literature"] }), false);
  });

  test("the filter is only offered where Reading passages are in view", () => {
    assert.match(listCode, /subject === "reading"/);
  });

  test("the type is stored, with its provenance, not guessed at render time", () => {
    const lib = stripComments(read(LIB));
    assert.match(lib, /reading_passage_types/, "the column is what the card reads");
    assert.match(lib, /readingPassageTypes/);
    // The column does not exist until the owner runs the migration, and a
    // catalogue that 500s until then is worse than one that shows no types.
    assert.match(lib, /42703/, "a missing column must degrade, not break the page");
  });
});

// ---------------------------------------------------------------------------
// (d) SWITCHING SUBJECT COSTS NOTHING
// ---------------------------------------------------------------------------

describe("switching Math / Reading / Writing costs no round trip", () => {
  const lib = stripComments(read(LIB));
  const page = stripComments(read(PAGE));
  const tabs = stripComments(read(TABS));
  const list = stripComments(read(LIST));

  test("the server hands over every subject at once, so a switch has nothing to fetch", () => {
    const fn = functionBody(lib, "export async function listPastPaperSections(");
    assert.doesNotMatch(fn, /\.eq\("subject",/, "filtering server-side is what made the tap wait");
    assert.doesNotMatch(page, /listPastPaperSections\([a-zA-Z]/, "the page must ask for all of them");
  });

  test("the tab is still a real link, and still says which one is open", () => {
    // It has to survive middle-click, open-in-new-tab and a screen reader -
    // intercepting the click is an optimisation, not a replacement for the
    // link. tests/past-paper-surface.test.ts pins the rest of this ARIA.
    assert.match(tabs, /href=/);
    assert.match(tabs, /aria-current=/);
    assert.match(tabs, /min-h-11/, "CLAUDE.md non-negotiable 6: 44x44 CSS pixels");
  });

  test("a plain tap is handled in the page, and a modified click is not", () => {
    const fn = functionBody(tabs, "function subjectClickIsPlain(");
    assert.match(fn, /metaKey/);
    assert.match(fn, /ctrlKey/);
    assert.match(fn, /shiftKey/);
    assert.match(tabs, /preventDefault\(\)/);
  });

  test("the URL still changes, without asking the server for the page again", () => {
    assert.match(list, /history\.replaceState/);
    assert.doesNotMatch(list, /useRouter/, "router.push is the round trip we just removed");
  });

  test("the list is filtered where it is already loaded - in the browser", () => {
    assert.match(list, /s\.subject === subject/);
  });
});

// ---------------------------------------------------------------------------
// (e) BACK BRINGS THE SAME LIST BACK
// ---------------------------------------------------------------------------
// A student chose Reading and 2018, opened a passage and pressed Back: the list
// said Math and "All years" under an address that still said reading. Back can
// restore an older render of the page, so what the server handed down at that
// time is not what the student chose. The address is.

describe("Back returns to the list the student chose", () => {
  const source = read(LIST);
  const list = stripComments(source);

  // Lifted out and run, as above. Both keep their types in the signature.
  function lift(name: string): (...args: unknown[]) => unknown {
    const start = source.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `${name} is gone or renamed`);
    const names = source
      .slice(source.indexOf("(", start) + 1, source.indexOf(")", start))
      .split(",")
      .map((p) => p.split(":")[0].trim())
      .filter(Boolean);
    return new Function(...names, functionBody(source, `function ${name}(`)) as (
      ...args: unknown[]
    ) => unknown;
  }
  const KNOWN = ["literature", "history", "social_science", "science", "paired"];
  const readView = (query: string) => lift("readView")(query, KNOWN);
  const viewHref = (view: unknown) => lift("viewHref")(view) as string;

  test("every choice survives the trip through the address", () => {
    const chosen = {
      subject: "reading",
      year: "2018",
      month: "10",
      region: "USA",
      types: ["science", "paired"],
    };
    const href = viewHref(chosen);
    assert.ok(href.startsWith("/app/past-papers?"), href);
    assert.deepEqual(readView(href.split("?")[1]), chosen);
  });

  test("a list nobody narrowed keeps its short address", () => {
    const open = { subject: "writing", year: "all", month: "all", region: "all", types: [] };
    assert.equal(viewHref(open), "/app/past-papers?subject=writing");
    assert.deepEqual(readView("subject=writing"), open);
  });

  test("old and broken addresses still open a list", () => {
    const subject = (query: string) => (readView(query) as { subject: string }).subject;
    assert.equal(subject(""), "math");
    assert.equal(subject("subject=rw"), "reading", "links from before Writing had a tab");
    assert.equal(subject("subject=nonsense"), "math");
    assert.deepEqual((readView("subject=reading&type=nonsense") as { types: string[] }).types, []);
  });

  test("the list opens on the address, not on what the server once rendered", () => {
    assert.match(list, /readView\(fromUrl, KNOWN_TYPES\)/);
    assert.match(list, /useSearchParams\(\)/);
    assert.doesNotMatch(list, /useState[^;]*initialSubject/, "a restored page shows the old subject again");
  });

  test("a year the subject does not have never empties the list", () => {
    // The address can be typed or old. A chooser falls back to "all" when its
    // value is not among its own options.
    const offered = lift("offered") as (v: string, o: { value: string }[]) => string;
    const options = [{ value: "all" }, { value: "2018" }];
    assert.equal(offered("2018", options), "2018");
    assert.equal(offered("1999", options), "all");
    for (const name of ["year", "month", "region"]) {
      assert.match(list, new RegExp(`const ${name} = offered\\(view\\.${name}, ${name}Options\\)`));
    }
  });
});
