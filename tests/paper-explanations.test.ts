import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import {
  SAT_TOP_PROVENANCE,
  SAT_TOP_BADGE_LABEL,
  SAT_TOP_BADGE_NOTE,
  SAT_TOP_LESSON_HEADING,
  SOURCE_PAPER_HEADING,
  MIN_USABLE_WORDS,
  MIN_SAT_TOP_SUMMARY_CHARS,
  LINE_CITATION_SQL,
  citesALineNumber,
  plainText,
  wordCount,
  garbleSignals,
  looksGarbled,
  namesEveryOption,
  needsSatTopExplanation,
  bookletOffsets,
  resolveCrossReferences,
  crossReferenceNoteHtml,
  unverifiableQuotes,
  validateSatTopExplanation,
  type SatTopExplanation,
} from "@/lib/paper-explanations";

// WHAT THIS FILE IS FOR.
//
// The owner's standing instruction, verbatim: never present a generated or
// re-written explanation as official, as College Board wording, or as source
// wording, and do NOT alter official rationale content.
//
// Everything below exists to make that instruction impossible to break by
// accident. Four things are pinned, and each one is a rule somebody could
// otherwise undo in a single line:
//
//   1. The source paper's own explanation is rendered, first, untouched.
//   2. Anything SAT TOP wrote carries a badge that says SAT TOP wrote it.
//   3. That badge cannot end up over the source paper's words.
//   4. Nothing in the generation path can write to past_paper_questions.
//
// PaperSectionView.tsx is a "use client" file and cannot be imported under
// `node --conditions=react-server`, so the rendering rules are asserted against
// its SOURCE - the pattern tests/past-paper-surface.test.ts and
// tests/paper-mode-phone.test.ts already use. The domain rules underneath it
// live in src/lib/paper-explanations.ts, which is pure and IS imported, so
// those are executed rather than matched.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true, so a file read back out of the working tree can carry
// \r\n. Every pattern below is written against \n.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

const VIEW_PATH = "src/components/practice/PaperSectionView.tsx";
const SCRIPT_PATH = "scripts/generate-paper-explanations.ts";
const LIB_PATH = "src/lib/paper-explanations.ts";
// The one read on the student's path. It is not imported here - it pulls in the
// service-role Supabase client and cannot load under --conditions=react-server -
// so it is read as text, and the one pure function in it is lifted and RUN.
const READER_PATH = "src/lib/past-papers.ts";

// Comments in these files legitimately DISCUSS the words a test forbids, and
// the whole point of the notes in them is to explain the rule. So assertions
// about what the code DOES run against the source with its comments removed.
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

// An import names a symbol without rendering it, so "how many times does this
// file draw the badge" has to be asked of the code, not of the import list.
function withoutImports(source: string): string {
  return source.replace(/^import[\s\S]*?from\s+"[^"]+";$/gm, "");
}

const renderCode = (): string => withoutImports(withoutComments(read(VIEW_PATH)));

// A named function's body, sliced out of the source rather than copied, so a
// copy cannot go on passing after somebody rewrites the real thing.
function functionBody(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} is gone or renamed`);
  // Step over the parameter list first. These components take a destructured
  // object, so the parameters carry braces of their own and the body's opening
  // brace is not the first one after the name.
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
  assert.ok(open > -1, `${name} has no body`);
  let depth = 0;
  for (let j = open; j < source.length; j++) {
    if (source[j] === "{") depth += 1;
    else if (source[j] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open, j + 1);
    }
  }
  assert.fail(`could not find the end of ${name}`);
}

// The same lift tests/paper-mode-phone.test.ts uses: a module-scope helper in a
// file that cannot be imported is still RUN here rather than merely matched.
// It works only while the helper keeps its type annotations in its signature
// and none in its body, and closes over nothing.
const liftFunction = (src: string, name: string): ((...args: unknown[]) => unknown) => {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} is gone or renamed`);
  const end = src.indexOf("\n}\n", start);
  assert.ok(end > start, `could not find the end of ${name}`);
  const declared = src.slice(start, end + 2);
  const body = declared.slice(declared.indexOf("{") + 1, declared.lastIndexOf("}"));
  const params = declared.slice(declared.indexOf("(") + 1, declared.indexOf(")"));
  const argName = params.split(":")[0].trim();
  return new Function(argName, body) as (...args: unknown[]) => unknown;
};

function migrationSource(): string {
  const dir = path.join(ROOT, "supabase/migrations");
  const file = readdirSync(dir).find((f) => f.includes("sat_top_explanation"));
  assert.ok(file, "the SAT TOP explanation migration is missing from supabase/migrations");
  return readFileSync(path.join(dir, file), "utf8").replace(/\r\n/g, "\n");
}

// The migration that created the publishable view, found by what it DOES rather
// than by its filename - a migration gets renamed, and the thing being pinned is
// the view, not a date.
function viewMigrationSource(): string {
  const dir = path.join(ROOT, "supabase/migrations");
  const file = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .find((f) =>
      readFileSync(path.join(dir, f), "utf8").includes(
        "create or replace view public.past_paper_explanations_publishable"
      )
    );
  assert.ok(file, "no migration creates public.past_paper_explanations_publishable");
  return readFileSync(path.join(dir, file), "utf8").replace(/\r\n/g, "\n");
}

/** Every .ts/.tsx file under a directory, so a rule can be asserted of all of them. */
function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry.name)) found.push(full);
  }
  return found;
}

// ---------------------------------------------------------------------------
// 1. PROVENANCE IS A VALUE IN THE ROW, NOT SOMETHING A READER WORKS OUT
// ---------------------------------------------------------------------------

describe("provenance", () => {
  test("the only provenances that exist say SAT TOP wrote it", () => {
    assert.ok(SAT_TOP_PROVENANCE.length > 0);
    for (const value of SAT_TOP_PROVENANCE) {
      assert.match(value, /^sat_top_/, `${value} does not announce itself as SAT TOP's own`);
      assert.doesNotMatch(value, /official|college|board|source|paper/i);
    }
  });

  test("the table refuses any other provenance, and refuses a row that does not say", () => {
    const sql = migrationSource();
    assert.match(sql, /provenance\s+text\s+not null/, "provenance must be a stored, required column");
    const check = sql.match(/check \(provenance in \(([^)]*)\)\)/);
    assert.ok(check, "provenance must carry a check constraint listing the allowed values");
    for (const value of SAT_TOP_PROVENANCE) {
      assert.ok(check[1].includes(`'${value}'`), `${value} is missing from the check constraint`);
    }
    // The vocabulary the database will accept and the vocabulary the code knows
    // about have to be the same set, or one of them is lying.
    const inSql = [...check[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    assert.deepEqual(inSql, [...SAT_TOP_PROVENANCE].sort());
  });

  test("what produced the row is stored too - a model, or the script that wrote it", () => {
    const sql = migrationSource();
    assert.match(sql, /\n\s*generator\s+text\s+not null/, "every row must name what produced it");
    assert.match(sql, /\n\s*model\s+text/, "an AI-drafted row must be able to name its model");
    assert.match(
      sql,
      /check \(\(provenance = 'sat_top_ai_draft'\) = \(model is not null\)\)/,
      "a draft must name its model, and a hand-written row must not pretend to have one"
    );
  });
});

// ---------------------------------------------------------------------------
// 2. THE BADGE
// ---------------------------------------------------------------------------

describe("the badge", () => {
  test("it names SAT TOP and denies the source paper in the same breath", () => {
    assert.match(SAT_TOP_BADGE_LABEL, /SAT TOP/);
    assert.match(SAT_TOP_BADGE_NOTE, /SAT TOP/);
    assert.match(SAT_TOP_BADGE_NOTE, /not/i);
    assert.match(SAT_TOP_BADGE_NOTE, /source paper|College Board/i);
  });

  test("the source paper's own explanation is headed as the source paper's", () => {
    const view = withoutComments(read(VIEW_PATH));
    assert.ok(view.includes("SOURCE_PAPER_HEADING"), "the official block must carry its own heading");
    assert.match(SOURCE_PAPER_HEADING, /source paper/i);
  });

  test("the badge is rendered in exactly one place, and that place is the SAT TOP block", () => {
    const view = renderCode();
    const uses = [...view.matchAll(/SAT_TOP_BADGE_LABEL/g)].length;
    assert.equal(uses, 1, "the badge must have exactly one render site");
    const block = functionBody(view, "SatTopExplanationBlock");
    assert.ok(block.includes("SAT_TOP_BADGE_LABEL"), "the badge belongs to the SAT TOP block");
    assert.ok(block.includes("SAT_TOP_BADGE_NOTE"), "the badge's sentence goes with it");
  });

  test("the badge cannot be drawn over the source paper's words", () => {
    const view = renderCode();
    const block = functionBody(view, "SatTopExplanationBlock");
    // The block takes a SAT TOP row and nothing else. If it never names the
    // official fields, it cannot render them, badge or no badge.
    assert.doesNotMatch(block, /rationaleHtml/, "the SAT TOP block must not touch the source rationale");
    assert.doesNotMatch(block, /parsed\./, "the SAT TOP block must not render the parsed official cards");
    // And the badge is not smuggled in the other direction either.
    const official = functionBody(view, "PaperExplanation");
    const satTopBlockCall = official.indexOf("<SatTopExplanationBlock");
    assert.ok(satTopBlockCall > -1, "PaperExplanation must be the only caller of the SAT TOP block");
    assert.doesNotMatch(
      official.slice(0, satTopBlockCall),
      /SAT_TOP_BADGE/,
      "nothing above the SAT TOP block may wear its badge"
    );
  });
});

// ---------------------------------------------------------------------------
// 3. THE SOURCE PAPER'S WORDS ARE NEVER REPLACED OR ALTERED
// ---------------------------------------------------------------------------

describe("the source paper's explanation", () => {
  test("it is still rendered, and it is rendered whether or not SAT TOP added anything", () => {
    const view = withoutComments(read(VIEW_PATH));
    const official = functionBody(view, "PaperExplanation");
    assert.ok(
      official.includes("__html: question.rationaleHtml"),
      "the whole official rationale must still be rendered on the unparsed branch"
    );
    // The official render must not sit behind a satTop condition - a SAT TOP
    // row must never be able to take the source paper's text off the screen.
    const officialAt = official.indexOf("__html: question.rationaleHtml");
    const guardBefore = official.slice(0, officialAt);
    assert.doesNotMatch(
      guardBefore.slice(guardBefore.lastIndexOf("{")),
      /satTop/,
      "the official text must not be conditional on a SAT TOP row existing"
    );
  });

  test("official comes first; SAT TOP is added underneath it", () => {
    const view = withoutComments(read(VIEW_PATH));
    const official = functionBody(view, "PaperExplanation");
    const heading = official.indexOf("SOURCE_PAPER_HEADING");
    const satTop = official.indexOf("<SatTopExplanationBlock");
    assert.ok(heading > -1 && satTop > heading, "the source paper's block must be drawn before SAT TOP's");
  });

  test("this surface stops calling third-party transcription 'official'", () => {
    // The source of these explanations is the paper PDF's own third-party
    // analysis - src/app/app/past-papers/page.tsx says so in as many words.
    // The screen used to print "The official explanation does not discuss this
    // option separately." over it.
    const view = withoutComments(read(VIEW_PATH));
    assert.doesNotMatch(view, /official explanation/i, "nothing on this screen may call this text official");
  });

  test("nothing in the generation path can write to past_paper_questions", () => {
    const script = withoutComments(read(SCRIPT_PATH));
    const writes = [...script.matchAll(/\.from\(\s*"([a-z_]+)"\s*\)([\s\S]{0,200})/g)];
    assert.ok(writes.length > 0, "the script must talk to the database somewhere");
    for (const [, table, after] of writes) {
      if (table === "past_paper_explanations") continue;
      assert.doesNotMatch(
        after,
        /\.(insert|upsert|update|delete)\(/,
        `the generator wrote to ${table}; it may only ever write to past_paper_explanations`
      );
    }
    assert.ok(
      script.includes('.from("past_paper_explanations")'),
      "the generator must write to its own table"
    );
  });

  test("the SAT TOP layer is a separate table that points at the question, not a column on it", () => {
    const sql = migrationSource();
    assert.match(sql, /create table if not exists public\.past_paper_explanations/);
    assert.match(
      sql,
      /references public\.past_paper_questions\s*\(\s*id\s*\)/,
      "the row must be tied to a real question"
    );
    assert.doesNotMatch(sql, /alter table public\.past_paper_questions/, "the source table is not touched");
    assert.doesNotMatch(sql, /rationale_html/, "nothing here may write the source paper's own column");
  });
});

// ---------------------------------------------------------------------------
// 4. LINE NUMBERS - THE ONE THING A STUDENT CANNOT CHECK FOR THEMSELVES
// ---------------------------------------------------------------------------

describe("line citations", () => {
  test("a line reference is recognised however it is written", () => {
    assert.equal(citesALineNumber("as used in line 20, faculties most nearly means"), true);
    assert.equal(citesALineNumber("Lines 59-62 explain that"), true);
    assert.equal(citesALineNumber("see LINE 7"), true);
    assert.equal(citesALineNumber("line  44"), true);
  });

  test("ordinary prose about lines is not a citation", () => {
    assert.equal(citesALineNumber("the author's line of reasoning"), false);
    assert.equal(citesALineNumber("stand in line"), false);
    assert.equal(citesALineNumber("underline the phrase"), false);
    assert.equal(citesALineNumber("a straight line"), false);
  });

  test("a candidate that cites one is refused before it can be stored", () => {
    const problems = validateSatTopExplanation(
      {
        questionId: "2017-01-usa-reading-p1-001",
        provenance: "sat_top_ai_draft",
        summaryHtml:
          "<p>The narrator watches her father sell ink, and by the end she is proud of the family craft, which is what line 61 shows.</p>",
        choices: [],
        crossReferenceHtml: null,
      },
      { correctAnswer: "D", choiceLabels: ["A", "B", "C", "D"], sources: [] }
    );
    assert.ok(
      problems.some((p) => /line number/i.test(p)),
      `expected a line-number refusal, got ${JSON.stringify(problems)}`
    );
  });

  test("the database refuses one too, so the rule survives a script nobody reviewed", () => {
    const sql = migrationSource();
    assert.ok(
      sql.includes(LINE_CITATION_SQL),
      `the migration must carry the line-citation check as ${LINE_CITATION_SQL}`
    );
    // It has to cover every field that reaches a student's eyes.
    const constraint = sql.slice(sql.indexOf(LINE_CITATION_SQL) - 400, sql.indexOf(LINE_CITATION_SQL));
    for (const field of ["summary_html", "cross_reference_html", "choices"]) {
      assert.ok(constraint.includes(field), `${field} is outside the line-citation check`);
    }
  });

  test("the generator tells the model, as well as refusing it afterwards", () => {
    const script = read(SCRIPT_PATH);
    assert.match(script, /line number/i, "the prompt must forbid line numbers in words");
  });
});

// ---------------------------------------------------------------------------
// 5. WHICH QUESTIONS NEED A SAT TOP EXPLANATION AT ALL
// ---------------------------------------------------------------------------

describe("choosing what to write", () => {
  test("a good, segmented official explanation is left alone", () => {
    const good =
      "<p>Choice B is correct. The passage says the researchers repeated the experiment on a smaller sample and only then published, which is exactly what the choice describes. Choice A is incorrect because nothing is said about funding. Choice C is incorrect because the sample grew rather than shrank in that account. Choice D is incorrect because no second laboratory is mentioned anywhere in the passage.</p>";
    assert.ok(wordCount(good) >= MIN_USABLE_WORDS);
    assert.equal(needsSatTopExplanation({ rationaleHtml: good, perChoiceSegmented: true }), false);
  });

  test("the four the audit quoted are all picked up", () => {
    const samples = [
      "<p>Fixed match. Correlate with is about something.</p>",
      "<p>Parsing: With plus noun modifiers, and singative all the grids</p>",
      "<p>Analysis:A: meticulous,super-rigorous: strict,C:precise, intense:strong,note-taking adjectives, shouldbe meticulous, so choose A</p>",
      "<p>Parsing: The host is curve,and the verb uses three singles</p>",
    ];
    for (const html of samples) {
      assert.equal(
        needsSatTopExplanation({ rationaleHtml: html, perChoiceSegmented: false }),
        true,
        `${html} should have been picked up`
      );
    }
  });

  test("a long explanation that never names an option still needs one", () => {
    // Finding 12: the per-choice cards never render for a single English
    // Past Papers question, so length alone is not the test.
    const long =
      "<p>" +
      "The passage describes how salt behaves differently at the nanoscale than it does in ordinary experience, and the question asks what that difference is. ".repeat(
        3
      ) +
      "</p>";
    assert.ok(wordCount(long) > MIN_USABLE_WORDS);
    assert.equal(needsSatTopExplanation({ rationaleHtml: long, perChoiceSegmented: false }), true);
  });

  test("the cheaper fix is measured, not guessed at", () => {
    // A real live Reading rationale. It gives a reason for every option in the
    // source paper's own words, and a student sees none of them as cards
    // because rationale-parse.ts's CHOICE_MARKER does not accept "is wrong".
    const real =
      "<p>By the end she is proud of the family craft — choice D. Choice A is wrong because the passage is not mainly about memories of Precious Auntie. Choice B is wrong because there is no surprise visit. Choice C is wrong because the focus is on the ink itself.</p>";
    assert.equal(namesEveryOption(real, ["A", "B", "C", "D"]), true);
    assert.equal(namesEveryOption("<p>Choices A, B, and C are incorrect. Choice D is correct.</p>", ["A", "B", "C", "D"]), true);
    assert.equal(namesEveryOption("<p>Fixed match. Correlate with is about something.</p>", ["A", "B", "C", "D"]), false);
    assert.equal(namesEveryOption(real, ["A", "B", "C", "D", "E"]), false);
    // A grid-in has no options to name.
    assert.equal(namesEveryOption(real, []), false);
  });

  test("garbling is detected by shape, not by a list of known strings", () => {
    assert.deepEqual(garbleSignals("a perfectly ordinary sentence about the passage."), []);
    assert.ok(looksGarbled("Analysis:A: meticulous,super-rigorous: strict,C:precise, intense:strong"));
    assert.ok(looksGarbled("it is a third-person sing sing number"));
    assert.ok(looksGarbled('the [3] ""vastity of the them"'));
    // Real prose that happens to contain a comma or a colon is not garbled.
    assert.equal(looksGarbled("The scientists employed a mean handedness index: negative scores indicated a left-hand preference, positive scores a right."), false);
  });
});

// ---------------------------------------------------------------------------
// 6. CROSS REFERENCES - "explained in detail under question 29"
// ---------------------------------------------------------------------------

describe("cross references", () => {
  // Built from the real import files rather than from literals, so this test
  // is measuring the paper rather than a copy of my arithmetic.
  function readingPaper(paper: string) {
    const dir = path.join(ROOT, "scripts/data");
    return readdirSync(dir)
      .filter((f) => f.startsWith(`${paper}-reading-`) && f.endsWith(".json"))
      .map((f) => {
        const doc = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as {
          section: { id: string; source_page_start: number };
          questions: { position: number; rationale_html: string }[];
        };
        return {
          id: doc.section.id,
          sourcePageStart: doc.section.source_page_start,
          positions: doc.questions.map((q) => q.position),
          questions: doc.questions,
        };
      });
  }

  test("a Reading passage's questions carry the booklet's number as an offset", () => {
    const sections = readingPaper("2017-01-usa");
    const offsets = bookletOffsets(sections);
    // The printed 2017-01 Reading Test runs 1-52 across five passages of
    // 10, 11, 10, 10 and 11 questions; this screen numbers each passage from 1.
    assert.equal(offsets.get("2017-01-usa-reading-p1"), 0);
    assert.equal(offsets.get("2017-01-usa-reading-p2"), 10);
    assert.equal(offsets.get("2017-01-usa-reading-p3"), 21);
    assert.equal(offsets.get("2017-01-usa-reading-p4"), 31);
    assert.equal(offsets.get("2017-01-usa-reading-p5"), 41);
  });

  test("Writing sections number straight through, so they get no offset at all", () => {
    const dir = path.join(ROOT, "scripts/data");
    const sections = readdirSync(dir)
      .filter((f) => f.startsWith("2017-01-usa-writing-") && f.endsWith(".json"))
      .map((f) => {
        const doc = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as {
          section: { id: string; source_page_start: number };
          questions: { position: number }[];
        };
        return {
          id: doc.section.id,
          sourcePageStart: doc.section.source_page_start,
          positions: doc.questions.map((q) => q.position),
        };
      });
    const offsets = bookletOffsets(sections);
    for (const s of sections) assert.equal(offsets.get(s.id), 0, `${s.id} must not be shifted`);
  });

  test("the real dangling reference resolves to a number the student can see", () => {
    const sections = readingPaper("2017-01-usa");
    const offsets = bookletOffsets(sections);
    const p3 = sections.find((s) => s.id === "2017-01-usa-reading-p3")!;
    const q7 = p3.questions.find((q) => q.position === 7)!;
    assert.match(q7.rationale_html, /question 29/i, "the source row this test is about has changed");
    const { resolved, unresolved } = resolveCrossReferences({
      rationaleHtml: q7.rationale_html,
      offset: offsets.get(p3.id)!,
      positionsOnScreen: p3.positions,
    });
    assert.deepEqual(unresolved, []);
    assert.deepEqual(resolved, [{ booklet: 29, onScreen: 8 }]);
  });

  test("every dangling reference in the whole import bank resolves, or none is written", () => {
    // The rule this pins: a number is translated only when the arithmetic can
    // be checked. Anything that cannot be resolved is reported, never guessed.
    const dir = path.join(ROOT, "scripts/data");
    const papers = new Set(
      readdirSync(dir)
        .filter((f) => f.includes("-reading-"))
        .map((f) => f.slice(0, f.indexOf("-reading-")))
    );
    let seen = 0;
    for (const paper of papers) {
      const sections = readingPaper(paper);
      const offsets = bookletOffsets(sections);
      for (const s of sections) {
        for (const q of s.questions) {
          const { resolved, unresolved } = resolveCrossReferences({
            rationaleHtml: q.rationale_html,
            offset: offsets.get(s.id)!,
            positionsOnScreen: s.positions,
          });
          assert.deepEqual(unresolved, [], `${s.id} position ${q.position} names a number nothing can resolve`);
          seen += resolved.length;
        }
      }
    }
    assert.ok(seen > 0, "no cross references were found at all - the scan is broken");
  });

  test("a reference already on screen is left alone", () => {
    const { resolved } = resolveCrossReferences({
      rationaleHtml: "<p>The best evidence comes from question 4 on this page.</p>",
      offset: 0,
      positionsOnScreen: [1, 2, 3, 4, 5],
    });
    assert.deepEqual(resolved, []);
  });

  test("the note names both numbers, so a student can follow it either way", () => {
    const note = crossReferenceNoteHtml([{ booklet: 29, onScreen: 8 }]);
    assert.ok(note);
    assert.match(note!, /29/);
    assert.match(note!, /8/);
    assert.equal(crossReferenceNoteHtml([]), null);
    // And it may not smuggle a line citation in.
    assert.equal(citesALineNumber(plainText(note!)), false);
  });
});

// ---------------------------------------------------------------------------
// 7. A QUOTATION MUST BE SOMETHING THE STUDENT CAN ACTUALLY FIND
// ---------------------------------------------------------------------------

describe("quotations", () => {
  const passage = "<p>Inflexible old salt becomes a softy in the nanoworld, stretching like taffy to more than twice its length.</p>";

  test("a quotation lifted from the passage passes", () => {
    assert.deepEqual(unverifiableQuotes("<p>The passage says salt is “stretching like taffy”.</p>", [passage]), []);
  });

  test("a quotation nobody wrote is caught", () => {
    const bad = unverifiableQuotes("<p>The passage says salt is “bending like rubber”.</p>", [passage]);
    assert.deepEqual(bad, ["bending like rubber"]);
  });

  test("a candidate carrying an invented quotation is refused", () => {
    const problems = validateSatTopExplanation(
      {
        questionId: "x-001",
        provenance: "sat_top_ai_draft",
        summaryHtml:
          "<p>The passage says salt is “bending like rubber”, and that is why the keyed answer describes it as unusually flexible under a nanoscale force.</p>",
        choices: [],
        crossReferenceHtml: null,
      },
      { correctAnswer: "A", choiceLabels: ["A", "B", "C", "D"], sources: [passage] }
    );
    assert.ok(problems.some((p) => /quot/i.test(p)), JSON.stringify(problems));
  });
});

// ---------------------------------------------------------------------------
// 8. THE VALIDATOR IS THE ONE GATE EVERY ROW GOES THROUGH
// ---------------------------------------------------------------------------

describe("validation", () => {
  // The sources a quotation is allowed to have come from are the passage, the
  // question and the options - everything the student can see. Handing the
  // validator less than that is how a correct quotation gets refused, so the
  // fixture carries all of it, exactly as the generator does.
  const passage =
    "<p>A recent finding of handedness in marsupials suggests that a trait other than the presence of a corpus callosum <u>links as</u> handedness: bipedalism.</p>";
  const choiceHtml = ["NO CHANGE", "correlates with", "correlates from", "links on"];

  const good: SatTopExplanation = {
    questionId: "2018-10-usa-writing-p3-026",
    provenance: "sat_top_ai_draft",
    summaryHtml:
      "<p>The verb has to match the phrase that follows it. English pairs this verb with “with”, and the sentence needs the singular form because its subject is one trait, not several.</p>",
    choices: [
      {
        label: "A",
        isCorrect: false,
        reasonHtml:
          "<p>“NO CHANGE” keeps “links as”, and English does not join that verb to that word in this sense.</p>",
      },
      {
        label: "B",
        isCorrect: true,
        reasonHtml:
          "<p>“correlates with” is the ordinary pairing, and it is singular so that it matches its subject.</p>",
      },
      {
        label: "C",
        isCorrect: false,
        reasonHtml: "<p>“correlates from” pairs the right verb with the wrong following word.</p>",
      },
      {
        label: "D",
        isCorrect: false,
        reasonHtml: "<p>“links on” is not a pairing English uses for this meaning at all.</p>",
      },
    ],
    crossReferenceHtml: null,
  };
  const context = {
    correctAnswer: "B",
    choiceLabels: ["A", "B", "C", "D"],
    sources: [passage, ...choiceHtml],
  };

  test("a well-formed candidate passes", () => {
    assert.deepEqual(validateSatTopExplanation(good, context), []);
  });

  test("the letter SAT TOP calls correct must be the letter the answer key calls correct", () => {
    const wrong = { ...good, choices: good.choices.map((c) => ({ ...c, isCorrect: c.label === "C" })) };
    const problems = validateSatTopExplanation(wrong, context);
    assert.ok(problems.some((p) => /correct/i.test(p)), JSON.stringify(problems));
  });

  test("every option on screen must get a reason, or none of them counts", () => {
    const missing = { ...good, choices: good.choices.slice(0, 3) };
    assert.ok(validateSatTopExplanation(missing, context).length > 0);
  });

  test("a SAT TOP explanation that is as thin as the one it replaces is refused", () => {
    const thin = { ...good, summaryHtml: "<p>B is right.</p>" };
    const problems = validateSatTopExplanation(thin, context);
    assert.ok(
      problems.some((p) => p.includes(String(MIN_SAT_TOP_SUMMARY_CHARS))),
      JSON.stringify(problems)
    );
  });

  test("a provenance the table would reject is refused here first", () => {
    const lying = { ...good, provenance: "official" as unknown as SatTopExplanation["provenance"] };
    assert.ok(validateSatTopExplanation(lying, context).some((p) => /provenance/i.test(p)));
  });
});

// ---------------------------------------------------------------------------
// 9. THE DEAD FIGURE EXCEPTION
// ---------------------------------------------------------------------------

describe("stemIsPresent", () => {
  test("the file carries no control characters", () => {
    // A raw 0x08 byte sat where \b was meant, inside stemIsPresent's regex, so
    // the regex asked for a literal backspace after "<img" and the figure
    // exception below could never fire. It is invisible in every editor.
    const raw = readFileSync(path.join(ROOT, VIEW_PATH), "utf8");
    const control = [...raw].filter((c) => c.charCodeAt(0) < 32 && c !== "\n" && c !== "\r" && c !== "\t");
    assert.deepEqual(
      control.map((c) => c.charCodeAt(0)),
      [],
      "a control character is hiding in the source"
    );
  });

  test("markup that IS the question counts as a question, with no words of its own", () => {
    const view = read(VIEW_PATH);
    const stemIsPresent = liftFunction(view, "stemIsPresent") as (h: string) => boolean;
    assert.equal(stemIsPresent('<p><img src="https://example.test/graph.png" alt=""></p>'), true);
    assert.equal(stemIsPresent("<math><mi>x</mi></math>"), true);
    assert.equal(stemIsPresent("<svg><circle r='1'/></svg>"), true);
    assert.equal(stemIsPresent("<table><tr><td></td></tr></table>"), true);
  });

  test("and an empty stem is still empty", () => {
    const view = read(VIEW_PATH);
    const stemIsPresent = liftFunction(view, "stemIsPresent") as (h: string) => boolean;
    assert.equal(stemIsPresent(""), false);
    assert.equal(stemIsPresent("<p></p>"), false);
    assert.equal(stemIsPresent("<p>&nbsp;</p>"), false);
    assert.equal(stemIsPresent("<p>Which choice best summarizes the passage?</p>"), true);
  });
});

// ---------------------------------------------------------------------------
// 10. THE GENERATOR'S OWN SAFETY RULES
// ---------------------------------------------------------------------------

describe("the generator", () => {
  test("it does nothing at all unless it is told to write", () => {
    const script = withoutComments(read(SCRIPT_PATH));
    assert.match(script, /--write/, "there must be an explicit flag to write");
    assert.match(script, /dry run/i, "a dry run has to be the default and has to say so");
  });

  test("it never asks the model to touch a question it already has a row for", () => {
    const script = withoutComments(read(SCRIPT_PATH));
    assert.match(script, /existing/i, "the run must read what is already stored");
  });

  test("the library it validates with is the same one the screen renders with", () => {
    const script = read(SCRIPT_PATH);
    const view = read(VIEW_PATH);
    assert.match(script, /from "@\/lib\/paper-explanations"/);
    assert.match(view, /from "@\/lib\/paper-explanations"/);
    assert.ok(read(LIB_PATH).length > 0);
  });
});

// ---------------------------------------------------------------------------
// 11. ONLY A ROW THREE ROLES AGREED ON REACHES A STUDENT
// ---------------------------------------------------------------------------

// WHY THE APP READS A VIEW AND NOT THE TABLE.
//
// The editorial pipeline stores what it found as well as what it wrote. A
// yellow row is one where a role objected; a red row is a contradiction, an
// unsupported claim, or a solver who reached a different letter from the answer
// key. Those rows are KEPT on purpose - they are the record of the questions
// that need a human - and a student must never see one.
//
// "The reader remembers to filter" is the shape that fails: it holds until the
// next reader is written, and the next reader is written by somebody who never
// read this comment. So the filter is not in the reader at all. It is
// public.past_paper_explanations_publishable, and the student path reads that.
// A future code path that forgets the rule has to first go out of its way to
// name the raw table, and the test below fails the moment anything does.

describe("only a publishable row reaches a student", () => {
  const reader = (): string =>
    functionBody(withoutComments(read(READER_PATH)), "getSectionSatTopExplanations");

  test("the student path reads the view, not the table", () => {
    const body = reader();
    assert.ok(
      body.includes('.from("past_paper_explanations_publishable")'),
      "the section's SAT TOP rows must come from the view that has already dropped yellow and red"
    );
  });

  test("nothing under src reads the raw table at all", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(path.join(ROOT, "src"))) {
      const source = withoutComments(readFileSync(file, "utf8").replace(/\r\n/g, "\n"));
      if (/\.from\(\s*"past_paper_explanations"\s*\)/.test(source)) {
        offenders.push(path.relative(ROOT, file).split(path.sep).join("/"));
      }
    }
    assert.deepEqual(
      offenders,
      [],
      "a file under src reads past_paper_explanations directly, so a yellow or red row can reach a student"
    );
  });

  test("the view itself is what drops them, and it names green", () => {
    const sql = viewMigrationSource();
    const statement = sql.slice(
      sql.indexOf("create or replace view public.past_paper_explanations_publishable")
    );
    const definition = statement.slice(0, statement.indexOf(";"));
    assert.match(definition, /from public\.past_paper_explanations/, "the view must read the real table");
    assert.match(definition, /confidence = 'green'/, "the view must let green through");
    assert.match(definition, /pipeline = 'v1'/, "the view must let the older single-pass rows through");
    assert.doesNotMatch(definition, /'yellow'|'red'/, "the view admits a confidence a student must not see");
  });

  test("the database is the one that says which confidences exist", () => {
    const sql = viewMigrationSource();
    const check = sql.match(/check \(confidence is null or confidence in \(([^)]*)\)\)/);
    assert.ok(check, "confidence must carry a check constraint listing the states it may hold");
    assert.deepEqual(
      [...check[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort(),
      ["green", "red", "yellow"]
    );
  });
});

// ---------------------------------------------------------------------------
// 12. "WHAT THE SAT IS TESTING" - THE LINE THE STUDENT TAKES AWAY
// ---------------------------------------------------------------------------

// The owner's own words for it, and his own judgement that it is the most
// valuable line on the screen: the ONE transferable thing a student can reuse on
// the next question of this type, rather than one more sentence about this one.
//
// It was stored and could not be displayed - the column was never selected, so
// it could not be carried, so it could not render. Three tests below follow it
// the whole way: selected, carried, drawn. The fourth pins the case that is
// still the common one - most stored rows carry no lesson, and those must render
// byte for byte as they did before this existed.

describe("what the SAT is testing", () => {
  test("the heading is the owner's own plain English", () => {
    assert.match(SAT_TOP_LESSON_HEADING, /what the sat is testing/i);
  });

  test("the column is asked for, and the row type carries it", () => {
    const lib = withoutComments(read(READER_PATH));
    assert.match(
      functionBody(lib, "getSectionSatTopExplanations"),
      /\.select\([^)]*\blesson_html\b/,
      "lesson_html is never selected, so it can never reach the screen"
    );
    assert.match(lib, /\blesson_html: string \| null;/, "the row type does not carry the column");
  });

  test("a stored lesson is carried onto the row; a missing one becomes null", () => {
    // Executed, not matched: the real mapper is lifted out of a file that cannot
    // be imported and run against rows shaped like the ones Postgres returns.
    const toExplanation = liftFunction(read(READER_PATH), "satTopRowToExplanation") as (
      row: Record<string, unknown>
    ) => { lessonHtml: string | null } | null;
    const row = (over: Record<string, unknown> = {}) => ({
      question_id: "2018-10-usa-writing-p3-026",
      provenance: "sat_top_ai_draft",
      summary_html: "<p>Because the sentence's subject is one trait, not several.</p>",
      choices: [],
      cross_reference_html: null,
      lesson_html: null,
      ...over,
    });
    assert.equal(toExplanation(row())!.lessonHtml, null, "an absent lesson must arrive as null");
    assert.equal(toExplanation(row({ lesson_html: undefined }))!.lessonHtml, null);
    const lesson = "<p>Find the verb's subject before you pick its form.</p>";
    assert.equal(toExplanation(row({ lesson_html: lesson }))!.lessonHtml, lesson);
  });

  test("it is drawn inside the SAT TOP block, after the per-choice reasons", () => {
    const block = functionBody(renderCode(), "SatTopExplanationBlock");
    assert.ok(block.includes("SAT_TOP_LESSON_HEADING"), "the lesson is drawn with no heading of its own");
    const choicesAt = block.indexOf("explanation.choices");
    const lessonAt = block.indexOf("explanation.lessonHtml");
    assert.ok(choicesAt > -1, "the per-choice reasons are gone");
    assert.ok(lessonAt > -1, "the lesson is never drawn");
    assert.ok(lessonAt > choicesAt, "the lesson must be the last thing in the block, not the first");
  });

  test("a row with no lesson draws nothing: no heading, no box, no shifted layout", () => {
    const block = functionBody(renderCode(), "SatTopExplanationBlock");
    assert.equal(
      [...block.matchAll(/explanation\.lessonHtml/g)].length,
      2,
      "the lesson must be named exactly twice - once to guard, once to draw"
    );
    const guardAt = block.indexOf("{explanation.lessonHtml ? (");
    assert.ok(guardAt > -1, "the lesson is not a single guarded expression");
    const guarded = block.slice(guardAt);
    const emptyBranch = guarded.indexOf(") : null}");
    assert.ok(emptyBranch > -1, "the lesson's empty branch is not null");
    assert.ok(
      guarded.indexOf("SAT_TOP_LESSON_HEADING") < emptyBranch,
      "the heading is drawn outside the guard, so a row with no lesson still prints it"
    );
  });

  test("the lesson is SAT TOP's own words and still cannot borrow the source paper's", () => {
    // The block takes a row. It has no way to name the source rationale, and
    // adding a fourth thing to draw must not be the change that gives it one.
    const block = functionBody(renderCode(), "SatTopExplanationBlock");
    assert.doesNotMatch(block, /rationaleHtml/, "the SAT TOP block must not touch the source rationale");
    assert.doesNotMatch(block, /parsed\./, "the SAT TOP block must not render the parsed official cards");
  });

  test("a lesson is held to the same rules as everything else SAT TOP writes", () => {
    const passage = "<p>A trait other than the corpus callosum correlates with handedness.</p>";
    const base: SatTopExplanation = {
      questionId: "2018-10-usa-writing-p3-026",
      provenance: "sat_top_editor",
      summaryHtml: "",
      choices: [],
      crossReferenceHtml: "<p>Question 26 is question 4 here.</p>",
      lessonHtml: null,
    };
    const context = { correctAnswer: "B", choiceLabels: [], sources: [passage] };
    assert.deepEqual(validateSatTopExplanation(base, context), []);

    const citing = { ...base, lessonHtml: "<p>The answer is always in lines 4-6.</p>" };
    assert.ok(
      validateSatTopExplanation(citing, context).some((p) => /line number/i.test(p)),
      "a lesson may no more cite a line number than a summary may"
    );

    const inventing = { ...base, lessonHtml: '<p>Remember that "the corpus callosum was absent".</p>' };
    assert.ok(
      validateSatTopExplanation(inventing, context).some((p) => /not in the passage/i.test(p)),
      "a lesson may no more invent a quotation than a summary may"
    );
  });
});

// ---------------------------------------------------------------------------
// 13. THE FILES ARE TEXT
// ---------------------------------------------------------------------------

// TWICE NOW AN INVISIBLE BYTE HAS BEEN THE BUG.
//
// A raw 0x08 sat where \b was meant inside stemIsPresent's regex in
// PaperSectionView.tsx, and the figure exception could never fire. Then a raw
// 0x00 sat inside unverifiableQuotes in src/lib/paper-explanations.ts, as the
// middle character of what reads in every editor as `join("   ")`. That one did
// not change the behaviour - but it made grep call the file BINARY, so every
// search of this codebase silently skipped the file that holds the rules the
// whole layer is built on. On a project whose first principle is "one place to
// look when it breaks", a file grep will not look in is the worst possible
// place for them.
//
// Neither is visible in any editor, so neither can be caught by reading. This
// is the only thing that catches them.

describe("the source files carry no invisible bytes", () => {
  for (const file of [LIB_PATH, READER_PATH, VIEW_PATH]) {
    test(`${file} is text, not binary`, () => {
      const raw = readFileSync(path.join(ROOT, file), "utf8");
      const found: string[] = [];
      for (let i = 0; i < raw.length; i++) {
        const code = raw.charCodeAt(i);
        const allowed = code === 9 || code === 10 || code === 13;
        if ((code < 32 && !allowed) || code === 127) {
          const line = raw.slice(0, i).split("\n").length;
          found.push(`0x${code.toString(16).padStart(2, "0")} on line ${line}`);
        }
      }
      assert.deepEqual(found, [], "a control character is hiding in the source");
    });
  }
});
