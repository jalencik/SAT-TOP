import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync as readFileRaw } from "node:fs";
import path from "node:path";
import { parseRationale, needsWholeRationale, htmlToPlainText } from "@/lib/rationale-parse";

// THE ONE FILE EVERY EXPLANATION IN THE PRODUCT PASSES THROUGH.
//
// src/lib/rationale-parse.ts cuts the official rationale of all 3,287 bank
// questions and all the past-paper questions into the pieces two screens draw:
// ExplanationPanel.tsx (practice) and PaperSectionView.tsx (past papers). Until
// this file existed it had ZERO tests, which is why three separate defects had
// been sitting in it - a marker spelling it could not see, a letter mismatch it
// threw away, and a fallback that printed the whole rationale twice.
//
// The owner cannot read code. A red test is the only signal he will ever get
// that this file has regressed, so everything below is pinned against what the
// LIVE BANK ACTUALLY CONTAINS, measured on 2026-09-10 by running a permissive
// net over all 3,287 deduped rows of questions/questions.db:
//
//     8076  Choice X is incorrect
//     1587  Choice X is the best answer
//     1291  Choice X is correct
//      129  Choices X, X, and X are incorrect
//       82  Choices X and X are incorrect
//        2  Choice&nbsp;X is incorrect
//        2  Choice X&nbsp;is incorrect
//        1  Choice X incorrect                    (no "is" at all)
//        1  Choices X and X are&nbsp;incorrect
//        1  choices X and X are incorrect         (lower-case c)
//        1  Choice X, X, and X are incorrect      (singular "Choice", 3 letters)
//        1  Choice X and X are incorrect          (singular "Choice", 2 letters)
//        1  Choice X&nbsp;is the best answer
//        1  Choice X is&nbsp;the best answer
//
// Every one of those fourteen spellings has a test below. A fifteenth spelling
// arriving in a future import is the thing this file cannot catch; a spelling
// SILENTLY DROPPING OUT is the thing it can, and that is the regression that
// has actually happened here twice.

// This repo is checked out with core.autocrlf=true, so on the owner's Windows
// machine git rewrites source to CRLF the moment it touches it. Source-text
// assertions below would then fail on a carriage return nobody typed.
const read = (p: string): string =>
  readFileRaw(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

// Comments must go before asserting a pattern is ABSENT, or a file's own prose
// about the defect fails the test that guards against the defect.
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const ROOT = path.resolve(__dirname, "..");

const STEM = "<p>Which point is a solution to the given inequality in the xy-plane?</p>";

const parse = (rationaleHtml: string, correctAnswer = "A", choiceLabels = ["A", "B", "C", "D"]) =>
  parseRationale({ rationaleHtml, correctAnswer, choiceLabels, stemHtml: STEM });

const reasonFor = (rationaleHtml: string, label: string, correctAnswer = "A") =>
  parse(rationaleHtml, correctAnswer).choices.find((c) => c.label === label)?.reasonHtml ?? null;

// Two sentences is MIN_STEPS, so every "correct" fixture carries at least two
// or it lands in the single-paragraph branch instead of the numbered one.
const WORKING = "The value of x is 12 for this point. Substituting 12 for x gives the value shown.";

describe("every marker spelling that occurs in the live bank", () => {
  test('"Choice A is correct" - 1,291 rows', () => {
    const p = parse(`<p>Choice A is correct. ${WORKING}</p>`);
    assert.equal(p.parsed, true);
    assert.equal(p.steps.length >= 2, true);
  });

  test('"Choice A is the best answer" - 1,587 rows', () => {
    const p = parse(`<p>Choice A is the best answer. ${WORKING}</p>`);
    assert.equal(p.parsed, true);
    assert.equal(p.steps.length >= 2, true);
  });

  test('"Choice B is incorrect" - 8,076 markers', () => {
    const html = `<p>Choice A is correct. ${WORKING}</p><p>Choice B is incorrect and may result from a sign error.</p>`;
    assert.match(reasonFor(html, "B")!, /sign error/);
  });

  test('"Choices A, B, and C are incorrect" attaches to all three - 129 markers', () => {
    const html = `<p>Choice D is correct. ${WORKING}</p><p>Choices A, B, and C are incorrect. None of these points is a solution.</p>`;
    const p = parse(html, "D");
    assert.equal(p.parsed, true);
    for (const label of ["A", "B", "C"]) {
      assert.match(
        p.choices.find((c) => c.label === label)!.reasonHtml!,
        /None of these points is a solution/,
        `choice ${label} lost the reason the grouped marker gave it`
      );
    }
  });

  test('"Choices A and B are incorrect" attaches to both - 82 markers', () => {
    const html = `<p>Choice C is correct. ${WORKING}</p><p>Choices A and B are incorrect and may result from calculation errors.</p>`;
    const p = parse(html, "C");
    assert.match(p.choices.find((c) => c.label === "A")!.reasonHtml!, /calculation errors/);
    assert.match(p.choices.find((c) => c.label === "B")!.reasonHtml!, /calculation errors/);
  });

  test('singular "Choice A, B, and C are incorrect" - 1 row', () => {
    const html = `<p>Choice D is correct. ${WORKING}</p><p>Choice A, B, and C are incorrect and may result from conceptual errors.</p>`;
    const p = parse(html, "D");
    for (const label of ["A", "B", "C"]) {
      assert.match(p.choices.find((c) => c.label === label)!.reasonHtml!, /conceptual errors/);
    }
  });

  test('singular "Choice A and B are incorrect" - 1 row', () => {
    const html = `<p>Choice C is correct. ${WORKING}</p><p>Choice A and B are incorrect and may result from conceptual errors.</p>`;
    const p = parse(html, "C");
    assert.match(p.choices.find((c) => c.label === "A")!.reasonHtml!, /conceptual errors/);
    assert.match(p.choices.find((c) => c.label === "B")!.reasonHtml!, /conceptual errors/);
  });

  test('lower-case "choices A and B are incorrect" - 1 row', () => {
    const html = `<p>Choice C is correct. ${WORKING}</p><p>These choices A and B are incorrect and may result from conceptual errors.</p>`;
    const p = parse(html, "C");
    assert.match(p.choices.find((c) => c.label === "A")!.reasonHtml!, /conceptual errors/);
  });

  // ---- the six rows that carry a non-breaking space ENTITY inside the marker.
  // JS \s matches U+00A0 but NOT the six literal characters "&nbsp;", and
  // findMarkers runs on the raw HTML, so every one of these was invisible to
  // the parser until the marker learned to spell a space as an entity.

  test('"Choice A&nbsp;is the best answer" - 20ab53a7', () => {
    const p = parse(`<p>Choice A&nbsp;is the best answer. ${WORKING}</p>`);
    assert.equal(p.parsed, true, "the whole panel degraded to one paragraph on this row");
  });

  test('"Choice A is&nbsp;the best answer" - cea5f5ab', () => {
    const p = parse(`<p>Choice A is&nbsp;the best answer. ${WORKING}</p>`);
    assert.equal(p.parsed, true, "the whole panel degraded to one paragraph on this row");
  });

  test('"Choice&nbsp;B is incorrect" - 56a86147 and c344bb34', () => {
    const html = `<p>Choice A is correct. ${WORKING}</p><p>Choice&nbsp;B is incorrect and may result from a sign error.</p>`;
    assert.match(reasonFor(html, "B")!, /sign error/);
  });

  test('"Choice C&nbsp;is incorrect" - 35add8a9', () => {
    const html = `<p>Choice A is correct. ${WORKING}</p><p>Choice C&nbsp;is incorrect and may result from a rounding error.</p>`;
    assert.match(reasonFor(html, "C")!, /rounding error/);
  });

  test('"Choices A and B are&nbsp;incorrect" - 84c39d57', () => {
    const html = `<p>Choice C is correct. ${WORKING}</p><p>Choices A and B are&nbsp;incorrect and may result from conceptual errors.</p>`;
    const p = parse(html, "C");
    assert.match(p.choices.find((c) => c.label === "A")!.reasonHtml!, /conceptual errors/);
    assert.match(p.choices.find((c) => c.label === "B")!.reasonHtml!, /conceptual errors/);
  });

  test('"Choice B incorrect", with no "is" at all - 351701f2', () => {
    const html = `<p>Choice A is correct. ${WORKING}</p><p>Choice B incorrect and may result from a sign error.</p>`;
    assert.match(reasonFor(html, "B")!, /sign error/);
  });

  // The widening above must not turn ordinary prose into a marker. "correctly"
  // and "incorrectly" open more than a hundred rationale sentences.
  test('prose like "Choice A correctly identifies" is not a marker', () => {
    const p = parse(`<p>Choice A correctly identifies the point. ${WORKING}</p>`);
    assert.equal(p.parsed, false, '"correctly" was read as the marker word "correct"');
  });

  test('prose like "Choice B incorrectly assumes" is not a marker', () => {
    const html = `<p>Choice A is correct. ${WORKING}</p><p>Choice B incorrectly assumes the lines meet.</p>`;
    assert.equal(reasonFor(html, "B"), null, '"incorrectly" was read as the marker word "incorrect"');
  });
});

describe("a parse failure degrades to the whole rationale, never to nothing", () => {
  test("an unrecognised shape returns parsed:false and asks for the whole text", () => {
    const p = parse("<p>The answer is 12 because the two lines meet at that point.</p>");
    assert.equal(p.parsed, false);
    assert.deepEqual(p.choices, []);
    assert.deepEqual(p.steps, []);
    assert.equal(needsWholeRationale(p), true);
  });

  test("an empty rationale asks for the whole text rather than rendering a blank panel", () => {
    const p = parse("");
    assert.equal(p.parsed, false);
    assert.equal(needsWholeRationale(p), true);
  });

  test("a student-produced-response question has no choices but still gets steps", () => {
    const p = parseRationale({
      rationaleHtml: `<p>${WORKING} Therefore the value of x is 12.</p>`,
      correctAnswer: "12",
      choiceLabels: [],
      stemHtml: STEM,
    });
    assert.equal(p.parsed, false, "there is no Choice grammar in a typed-answer rationale");
    assert.deepEqual(p.choices, []);
    assert.equal(p.steps.length >= 2, true);
    assert.equal(needsWholeRationale(p), false, "the steps already carry the whole text");
  });

  test("a one-sentence student-response rationale falls back to the whole text", () => {
    const p = parseRationale({
      rationaleHtml: "<p>The correct answer is 12.</p>",
      correctAnswer: "12",
      choiceLabels: [],
      stemHtml: STEM,
    });
    assert.deepEqual(p.steps, []);
    assert.equal(needsWholeRationale(p), true);
  });

  test("the practice panel really does render the whole rationale on that path", () => {
    const src = stripComments(read("src/components/practice/ExplanationPanel.tsx"));
    assert.match(
      src,
      /needsWholeRationale/,
      "the panel must ask the parser whether the official text still needs printing"
    );
    assert.match(src, /__html:\s*question\.rationaleHtml\s*\}/);
  });
});

describe("normalising for MATCHING never changes the text that is DISPLAYED", () => {
  // The fix for the &nbsp; markers must not decode, re-encode or rewrite the
  // rationale on its way to the screen. Every string this parser emits is a
  // slice of the official HTML, byte for byte.
  const html =
    "<p>Choice A&nbsp;is correct. The point&nbsp;(-4, 0) satisfies the inequality here. Therefore&nbsp;the point is a solution.</p>" +
    "<p>Choice B&nbsp;is incorrect and&nbsp;may result from a sign error.</p>";

  test("the entity survives verbatim in a choice reason", () => {
    const b = reasonFor(html, "B")!;
    assert.match(b, /&nbsp;/, "the entity was rewritten on its way to the screen");
    assert.doesNotMatch(b, / /, "the entity was silently decoded to a real character");
  });

  test("the entity survives verbatim in a step body", () => {
    const p = parse(html);
    assert.equal(
      p.steps.some((s) => s.bodyHtml.includes("&nbsp;")),
      true,
      "the entity was rewritten on its way to the screen"
    );
    assert.equal(
      p.steps.every((s) => !/ /.test(s.bodyHtml)),
      true,
      "the entity was silently decoded to a real character"
    );
  });

  test("every emitted slice is text the official rationale actually contains", () => {
    const p = parse(html);
    const source = htmlToPlainText(html);
    for (const step of p.steps) {
      assert.equal(
        source.includes(htmlToPlainText(step.bodyHtml)),
        true,
        `step ${step.number} is not a slice of the official rationale: ${step.bodyHtml}`
      );
    }
    for (const choice of p.choices) {
      if (!choice.reasonHtml) continue;
      assert.equal(
        source.includes(htmlToPlainText(choice.reasonHtml)),
        true,
        `choice ${choice.label}'s reason is not a slice of the official rationale`
      );
    }
  });

  test("the parser never edits the rationale it was handed", () => {
    const before = html;
    parse(html);
    assert.equal(html, before);
  });
});

describe("finding 10 - a rationale whose letters contradict the answer key", () => {
  // 610781bd-312c-4ee8-b488-02beef6bb456, verbatim shape from the live bank.
  // The key is A and it is RIGHT: the stem is y < -4x + 4, choice A is (-4, 0),
  // and 0 < 20. What is stale is the rationale's letters - its own prose names
  // the point that choice A shows. correct_answer must never be "fixed" to suit
  // this, and the rationale text must never be rewritten.
  const CONTRADICTS_KEY =
    "<p>Choice D is correct. For a point to be a solution the y-coordinate must be less than the value shown. " +
    "This is true of the point (-4, 0) because 0 is less than 20.</p>" +
    "<p>Choices A, B, and C are incorrect. None of these points is a solution to the given inequality.</p>";

  test("the contradiction is reported, not thrown away as an unknown shape", () => {
    const p = parse(CONTRADICTS_KEY, "A");
    assert.equal(p.parsed, false);
    assert.equal(p.letterMismatch, true);
  });

  test("nothing is segmented, so no card can claim the key is wrong", () => {
    const p = parse(CONTRADICTS_KEY, "A");
    assert.deepEqual(p.choices, []);
    assert.deepEqual(p.steps, []);
  });

  test("the official text is still shown - it is mislabelled, not wrong", () => {
    assert.equal(needsWholeRationale(parse(CONTRADICTS_KEY, "A")), true);
  });

  // b77ba45d-6acc-4b11-b5f2-81b7b6546fd9. Key B = 5 pints, and 5 is right:
  // 5.50r + 3.00b = 37.00 with 6.50r + 8.00b = 66.00 gives b = 5, r = 4.
  test("the second row in the bank with this fault behaves the same way", () => {
    const html =
      "<p>Choice C is correct. Solving the system by elimination yields b equals 5. " +
      "Thus, 5 pints of blackberries are in this purchase.</p>" +
      "<p>Choices A and B are incorrect and may result from calculation errors. " +
      "Choice D is incorrect. This is the number of pints of raspberries.</p>";
    const p = parse(html, "B");
    assert.equal(p.letterMismatch, true);
    assert.equal(needsWholeRationale(p), true);
  });

  test("a rationale that agrees with the key is not flagged", () => {
    const p = parse(`<p>Choice A is correct. ${WORKING}</p><p>Choice B is incorrect and may result from a sign error.</p>`);
    assert.equal(p.letterMismatch, false);
  });

  test("an unrecognised shape is not a letter mismatch - nobody contradicted anybody", () => {
    assert.equal(parse("<p>The two lines meet at that point.</p>").letterMismatch, false);
  });

  test("a typed-answer question is not a letter mismatch", () => {
    const p = parseRationale({
      rationaleHtml: `<p>${WORKING} Therefore the value of x is 12.</p>`,
      correctAnswer: "12",
      choiceLabels: [],
      stemHtml: STEM,
    });
    assert.equal(p.letterMismatch, false);
  });

  test("a marker naming only INCORRECT letters is not a mismatch on its own", () => {
    // "Choices B, C, and D are incorrect" with key A and no correct-marker is a
    // shape this parser does not segment, but nothing in it contradicts the key.
    const p = parse("<p>Choices B, C, and D are incorrect and may result from errors.</p>", "A");
    assert.equal(p.letterMismatch, false);
  });

  test("the panel warns about the letters and still prints the official text", () => {
    const src = stripComments(read("src/components/practice/ExplanationPanel.tsx"));
    assert.match(src, /parsed\.letterMismatch/, "the panel ignores the mismatch the parser reports");
    assert.match(
      src,
      /__html:\s*question\.rationaleHtml\s*\}/,
      "the official rationale must still be shown - CLAUDE.md forbids hiding it"
    );
  });
});

describe("finding 11 - an &nbsp; inside a marker must not swallow a choice's reason", () => {
  // 35add8a9-5ab0-4896-8836-e553f5ea3d9d: the C and D markers each carry an
  // entity, so the parser saw one long B segment and told the student, falsely,
  // that the official explanation gave no reason for C or D.
  const html =
    "<p>Choice A is the best answer. The passage says so directly in the second paragraph. " +
    "That is the reason the team began the study.</p>" +
    "<p>Choice B is incorrect and may result from a misreading of the first paragraph. " +
    "Choice C&nbsp;is incorrect and describes an effect the passage never mentions. " +
    "Choice D&nbsp;is incorrect and reverses the order of events.</p>";

  test("C gets its own reason instead of being called unexplained", () => {
    assert.match(reasonFor(html, "C")!, /an effect the passage never mentions/);
  });

  test("D gets its own reason instead of being called unexplained", () => {
    assert.match(reasonFor(html, "D")!, /reverses the order of events/);
  });

  test("B's card no longer carries C's and D's reasons welded onto the end", () => {
    const b = reasonFor(html, "B")!;
    assert.match(b, /misreading of the first paragraph/);
    assert.doesNotMatch(b, /never mentions/, "C's reason is on B's card");
    assert.doesNotMatch(b, /reverses the order/, "D's reason is on B's card");
  });

  test('the panel\'s "no separate reason" line is only reachable when there really is none', () => {
    const src = stripComments(read("src/components/practice/ExplanationPanel.tsx"));
    // The copy itself stays; what this pins is that it is still gated on a null
    // reason, so it can never again be printed over a reason that exists.
    assert.match(src, /active\.reasonHtml \? \(/);
    assert.match(src, /The official explanation does not give a separate reason for this choice/);
  });
});

describe("finding 19 - the whole rationale is never printed a second time", () => {
  // 449 bank questions parse cleanly but their working is a single sentence, so
  // steps comes back empty. The correct answer's card has already shown that
  // sentence; printing the entire rationale underneath it doubled the sheet.
  const ONE_SENTENCE_WORKING =
    "<p>Choice A is the best answer. It describes the reason the team wanted to study the structures of bird nests.</p>" +
    "<p>Choice B is incorrect and misstates the aim. Choice C is incorrect and names a later finding. " +
    "Choice D is incorrect and describes a different study.</p>";

  test("the working is too short to number, so there are no steps", () => {
    const p = parse(ONE_SENTENCE_WORKING);
    assert.equal(p.parsed, true);
    assert.deepEqual(p.steps, []);
  });

  test("the correct answer's card already carries that sentence", () => {
    const p = parse(ONE_SENTENCE_WORKING);
    const a = p.choices.find((c) => c.label === "A")!;
    assert.equal(a.isCorrect, true);
    assert.match(a.reasonHtml!, /the structures of bird nests/);
  });

  test("so the panel is told NOT to print the official block again", () => {
    assert.equal(needsWholeRationale(parse(ONE_SENTENCE_WORKING)), false);
  });

  test("a parsed rationale with numbered steps also skips the second copy", () => {
    const p = parse(`<p>Choice A is correct. ${WORKING}</p><p>Choice B is incorrect and may result from a sign error.</p>`);
    assert.equal(p.steps.length >= 2, true);
    assert.equal(needsWholeRationale(p), false);
  });

  test("but a parsed rationale that gave the correct answer no reason still prints it", () => {
    // The marker is there and matches the key, but nothing follows it, so the
    // card would be empty. Better the whole official paragraph than a blank.
    const p = parse("<p>Choice A is correct.</p>");
    assert.equal(p.parsed, true);
    assert.deepEqual(p.steps, []);
    assert.equal(p.choices.find((c) => c.label === "A")!.reasonHtml, null);
    assert.equal(needsWholeRationale(p), true);
  });

  test("the panel no longer keys that block on steps alone", () => {
    const src = stripComments(read("src/components/practice/ExplanationPanel.tsx"));
    assert.doesNotMatch(
      src,
      /parsed\.steps\.length > 0 \?/,
      "the Official explanation block is back on the steps-only ternary that duplicated 449 rationales"
    );
  });

  test("the panel renders the rationale in exactly one place", () => {
    const src = stripComments(read("src/components/practice/ExplanationPanel.tsx"));
    const hits = src.match(/__html:\s*question\.rationaleHtml\s*\}/g) ?? [];
    assert.equal(hits.length, 1, "the whole rationale is rendered from more than one branch");
  });
});
