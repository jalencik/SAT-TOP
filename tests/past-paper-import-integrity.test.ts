import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { findProblems, type PastPaperRow } from "../scripts/verify-past-papers";

// WHAT THIS FILE IS FOR.
//
// scripts/verify-past-papers.ts is the owner's "one place to look when it
// breaks" for the past-paper bank. He cannot read code, so the only thing that
// makes it useful is that a clean run means clean and a complaint means a real
// defect. On 2026-09-10 it was neither: it reported 117 problems, every single
// one a false alarm, and said nothing at all about the one section that was
// genuinely broken - 2017-05-usa-reading-p2, whose last nine questions carried
// the literal import placeholder "SAME_AS_P2" where the passage should be.
//
// A gate that cries wolf 117 times trains its reader to ignore it, and it
// invites the fix CLAUDE.md rule 8 forbids: editing correct question data to
// satisfy a broken checker. So these tests pin both halves - the four shapes
// that are CORRECT DATA and must never be reported, and the two shapes that
// are REAL CORRUPTION and must always be.
//
// Every fixture below is the shape of a row measured in the live table, not an
// invention. The counts quoted in the comments were measured over all 581
// rows of public.past_paper_questions on 2026-09-10.

// A stemless Writing item, whose four choices are the whole question. Built
// per position because two real questions never offer the same four options -
// which is what lets a repeat be recognised as a repeat.
const noChangeChoices = (position: number) => [
  { label: "A", html: "NO CHANGE" },
  { label: "B", html: `hearings; depositions; ${position}` },
  { label: "C", html: `hearings, depositions, ${position}` },
  { label: "D", html: `hearings: depositions, ${position}` },
];

const CHOICES_NO_CHANGE = noChangeChoices(1);

const CHOICES_PLAIN = [
  { label: "A", html: "analyze a series of historical events." },
  { label: "B", html: "persuade readers to support an unusual practice." },
  { label: "C", html: "alert readers to a common misconception." },
  { label: "D", html: "describe the origins of a scientific idea." },
];

// Long enough to be a real passage. The shortest genuine stimulus in the live
// table is 2,958 characters; the only ones below that are the nine placeholder
// rows this file exists to catch.
const REAL_PASSAGE =
  '<p><i>This passage is adapted from Mary Robinson, <i>A Letter to the Women of England</i>.</i></p><p>' +
  '<span class="line-num">5</span>Let me ask this plain and rational question&mdash;is not woman a human being, ' +
  "gifted with all the feelings that inhabit the bosom of man? ".repeat(20) +
  "</p>";

// Distinct by default: a section is made of DIFFERENT questions, so a fixture
// that repeats one is not a healthy section, it is the defect under test.
const row = (over: Partial<PastPaperRow> & Pick<PastPaperRow, "id" | "section_id" | "position">): PastPaperRow => ({
  stem_html: `<p>Question ${over.position}: the main purpose of the passage is to</p>`,
  rationale_html: "<p>Choice C is the best answer.</p>",
  choices: CHOICES_PLAIN,
  correct_answer: "C",
  stimulus_html: REAL_PASSAGE,
  ...over,
});

const types = (rows: PastPaperRow[]): string[] => findProblems(rows).map((p) => p.type);

describe("a healthy section", () => {
  test("produces no problems at all, so a clean run can mean clean", () => {
    const rows = [1, 2, 3].map((position) =>
      row({ id: `2017-05-usa-reading-p1-00${position}`, section_id: "2017-05-usa-reading-p1", position }),
    );
    assert.deepEqual(findProblems(rows), []);
  });
});

describe("correct data that must never be reported", () => {
  // 102 of the 581 live rows are Writing items with no stem at all, and the
  // renderer is already right about them: PaperSectionView.tsx's stemIsPresent
  // draws the number, then the four choices, and nothing in between, "exactly
  // the printed item". On the printed test the question IS the underlined
  // phrase in the passage, so there is no sentence to print above the choices.
  // All 102 carry four labelled choices whose A is "NO CHANGE".
  test("an empty stem is NOT an error when the row carries NO CHANGE choices", () => {
    const rows = [
      row({
        id: "2017-01-usa-writing-p1-001",
        section_id: "2017-01-usa-writing-p1",
        position: 1,
        stem_html: "",
        choices: CHOICES_NO_CHANGE,
        correct_answer: "A",
        stimulus_html: REAL_PASSAGE,
      }),
    ];
    assert.deepEqual(types(rows), []);
  });

  test("a stem of empty markup is treated the same way the renderer treats it", () => {
    const rows = [
      row({
        id: "2017-01-usa-writing-p1-003",
        section_id: "2017-01-usa-writing-p1",
        position: 3,
        stem_html: "<p></p>",
        choices: CHOICES_NO_CHANGE,
        correct_answer: "B",
      }),
    ];
    assert.deepEqual(types(rows), []);
  });

  // Writing and Language questions carry the PAPER's numbering, 1-44 across
  // four passage sections, so p2 legitimately starts at 12, p3 at 23 and p4 at
  // 34. Assuming every section starts at 1 produced 12 messages reading
  // "expected position 1, found gap/duplicate", which carry no information.
  test("a section that does not start at position 1 is NOT an error", () => {
    const rows = [12, 13, 14].map((position) =>
      row({
        id: `2017-01-usa-writing-p2-0${position}`,
        section_id: "2017-01-usa-writing-p2",
        position,
        stem_html: "",
        choices: noChangeChoices(position),
        correct_answer: "A",
      }),
    );
    assert.deepEqual(types(rows), []);
  });

  // scripts/normalise-writing-positions.ts states the policy in its own words:
  // "A GAP is safe. A reader who cannot read a question is told to drop it
  // rather than transcribe a guess". The surviving questions still point at
  // the right underlined words, so there is nothing to fix and the gate must
  // not claim there is.
  test("a deliberate gap in the numbering is NOT an error", () => {
    const rows = [34, 35, 37, 38].map((position) =>
      row({
        id: `2017-05-usa-writing-p4-0${position}`,
        section_id: "2017-05-usa-writing-p4",
        position,
        stem_html: "",
        choices: noChangeChoices(position),
        correct_answer: "A",
      }),
    );
    assert.deepEqual(types(rows), []);
  });
});

describe("real corruption that must always be reported", () => {
  // The defect this gate was blind to. Rows -012..-020 of
  // 2017-05-usa-reading-p2 carry the ten-character string "SAME_AS_P2" in
  // stimulus_html. It appears nowhere in the repo, so nothing resolves it: it
  // is printed to the student, verbatim, under a heading promising a passage.
  test("a stimulus that is an import placeholder IS an error", () => {
    const rows = [
      row({ id: "2017-05-usa-reading-p2-001", section_id: "2017-05-usa-reading-p2", position: 1 }),
      row({
        id: "2017-05-usa-reading-p2-012",
        section_id: "2017-05-usa-reading-p2",
        position: 12,
        stem_html: "<p>As used in line 20, &ldquo;faculties&rdquo; most nearly means</p>",
        stimulus_html: "SAME_AS_P2",
      }),
    ];
    const problems = findProblems(rows);
    assert.deepEqual(
      problems.map((p) => p.type),
      ["placeholder_stimulus"],
    );
    assert.equal(problems[0].id, "2017-05-usa-reading-p2-012");
  });

  // The old line-number block did `sectionRows.find(r => r.stimulus_html
  // ?.includes("line-num"))` - ONE stimulus per section. In this exact section
  // that finds the real 4,042-character passage and never looks at the second
  // one, which is why the placeholder passed clean. Whatever the checks are,
  // they have to reach every distinct stimulus in a section.
  test("a placeholder is found even when a real passage sits in front of it", () => {
    const rows = [
      row({ id: "2017-05-usa-reading-p2-001", section_id: "2017-05-usa-reading-p2", position: 1 }),
      row({ id: "2017-05-usa-reading-p2-002", section_id: "2017-05-usa-reading-p2", position: 2 }),
      ...[12, 13].map((position) =>
        row({
          id: `2017-05-usa-reading-p2-0${position}`,
          section_id: "2017-05-usa-reading-p2",
          position,
          stem_html: `<p>Question ${position}</p>`,
          stimulus_html: "SAME_AS_P2",
        }),
      ),
    ];
    assert.deepEqual(types(rows), ["placeholder_stimulus", "placeholder_stimulus"]);
  });

  test("a short stimulus with no markup at all is an error whatever it says", () => {
    const rows = [
      row({
        id: "2099-01-usa-reading-p1-001",
        section_id: "2099-01-usa-reading-p1",
        position: 1,
        stimulus_html: "TODO",
      }),
    ];
    assert.deepEqual(types(rows), ["placeholder_stimulus"]);
  });

  // The other half of the same import artefact: positions 11-20 repeat
  // positions 1-10 word for word - same stem, same four choices, same key,
  // same rationale. A student answers question 1 and then meets it again as
  // question 11.
  test("a duplicate question within a section IS an error", () => {
    const first = row({ id: "2017-05-usa-reading-p2-002", section_id: "2017-05-usa-reading-p2", position: 2 });
    const rows = [
      first,
      { ...first, id: "2017-05-usa-reading-p2-012", position: 12 },
    ];
    const problems = findProblems(rows);
    assert.deepEqual(
      problems.map((p) => p.type),
      ["duplicate_question"],
    );
    // The repeat is reported, not the original - the original is the row that
    // stays.
    assert.equal(problems[0].id, "2017-05-usa-reading-p2-012");
    assert.match(problems[0].detail, /position 2/);
  });

  test("the same question in two different sections is NOT a duplicate", () => {
    const first = row({ id: "2017-05-usa-reading-p1-002", section_id: "2017-05-usa-reading-p1", position: 2 });
    const rows = [first, { ...first, id: "2017-05-usa-reading-p3-002", section_id: "2017-05-usa-reading-p3" }];
    assert.deepEqual(types(rows), []);
  });

  test("two rows claiming the same position in one section IS an error", () => {
    const rows = [
      row({ id: "2099-01-usa-writing-p1-001", section_id: "2099-01-usa-writing-p1", position: 1, stem_html: "<p>One</p>" }),
      row({ id: "2099-01-usa-writing-p1-001b", section_id: "2099-01-usa-writing-p1", position: 1, stem_html: "<p>Two</p>" }),
    ];
    assert.deepEqual(types(rows), ["duplicate_position"]);
  });

  // The one empty stem that really is broken: no sentence to read AND no
  // "NO CHANGE" to anchor it to the passage. A grid-in with no stem asks the
  // student nothing at all.
  test("an empty stem with no choices IS an error", () => {
    const rows = [
      row({
        id: "2099-01-usa-math-001",
        section_id: "2099-01-usa-math",
        position: 1,
        stem_html: "",
        choices: null,
        correct_answer: "7",
        stimulus_html: null,
      }),
    ];
    assert.deepEqual(types(rows), ["empty_stem_html"]);
  });
});
