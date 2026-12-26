import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE PAST-PAPER SURFACE: WHAT A QUESTION IS ALLOWED TO SAY ABOUT ITSELF.
//
// Two things are being pinned down here, and they pull against each other.
//
// The owner asked for the same visible metadata the question bank puts above
// every stem. The bank can afford it: questions.* carries section, domain,
// skill and difficulty. past_paper_questions carries EXACTLY eight columns -
// id, section_id, position, stem_html, choices, correct_answer,
// rationale_html, stimulus_html - verified against the live database on
// 2026-09-08. There is no difficulty, no domain and no skill, and there never
// was: this data was hand-transcribed from a 2017-2020 paper PDF and College
// Board's own answer key, not from the digital bank's metadata pipeline.
//
// So the honest answer to "give each question its credentials" is the question
// id, which is real, unique and useful, and NOT a difficulty chip - a "Medium"
// badge on a question nobody ever graded would be the app inventing a fact and
// then teaching a student to plan around it. PastPaperRunner already refuses
// to print a domain breakdown in the end-of-section summary for exactly this
// reason. These tests keep that refusal enforced rather than merely written
// down.
//
// PaperSectionView and PastPapersList are "use client" files and cannot be
// imported under `node --conditions=react-server`, so this reads the SOURCE -
// the same thing tests/copy.test.ts and tests/past-paper-resume.test.ts do.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

const VIEW = "src/components/practice/PaperSectionView.tsx";
const CATALOGUE = "src/app/app/past-papers/page.tsx";

// Comments in these files legitimately DISCUSS the words this test forbids on
// screen - the whole point of the note above the metadata line is to say why
// there is no difficulty chip. So every assertion about what a student can see
// runs against the source with its comments removed; the comments themselves
// are free to say anything.
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

// The per-question card, sliced out rather than copied, so a copy cannot go on
// passing after somebody rewrites the real thing. Comments are stripped BEFORE
// the slice, and that is not tidiness: the note explaining the id line quotes
// the words "Question ID" itself, so the first draft of these tests matched
// the comment and passed while the real line was hidden behind a condition.
// The mutation check is what caught it.
function questionCard(): string {
  const src = withoutComments(read(VIEW));
  const start = src.indexOf("<article");
  assert.ok(start > -1, "the per-question <article> has moved or been renamed");
  const end = src.indexOf("</article>", start);
  assert.ok(end > start, "could not find the end of the per-question <article>");
  return src.slice(start, end);
}

describe("a past-paper question can be named out loud", () => {
  test("every question prints its id, the way the question bank does", () => {
    const card = questionCard();
    assert.ok(
      card.includes("Question ID"),
      "a past-paper question shows a bare number and nothing else - a student " +
        "cannot say which question is broken"
    );
    // Asserted on the LINE that prints it, not on the card. `{q.id}` also
    // appears in the article's own `key={q.id}`, so a card-wide check passed
    // even when the visible line printed the position instead - proven by
    // mutation: rewriting it to `Question ID {q.position}`, which restores the
    // exact bare-number defect this test exists for, left the suite green.
    const idLine = card.split(/\r?\n/).find((l) => l.includes("Question ID"));
    assert.ok(idLine, "no line prints the id");
    assert.ok(
      idLine.includes("{ id: q.id }"),
      "the id shown must be the row's own id, not its position on the page"
    );
  });

  test("the id sits above the stem, not below the answer", () => {
    const card = questionCard();
    const id = card.indexOf("Question ID");
    const stem = card.indexOf("renderStem(q.id)");
    assert.ok(stem > -1, "the stem is no longer rendered by renderStem");
    assert.ok(id < stem, "the id belongs with the question's heading, above the stem");
  });

  test("the id is not gated behind Check", () => {
    // The moment a student most needs to quote a question id is BEFORE they
    // answer - a broken diagram, a choice that renders wrong. The bank makes
    // the same call: its id line sits outside the Explanation panel, which is
    // what Check opens.
    const card = questionCard();
    const line = card
      .split("\n")
      .find((l) => l.includes("Question ID"));
    assert.ok(line, "no line renders the id");
    assert.doesNotMatch(
      line,
      /&&|\?/,
      "the id line is behind a condition; it must render for every question, always"
    );
    const id = card.indexOf("Question ID");
    const checked = card.indexOf("q.checked &&");
    assert.ok(checked > -1, "the post-Check block has moved");
    assert.ok(id < checked, "the id must not live inside the post-Check block");
  });

  test("the id is printed whole, never taken apart", () => {
    // 2017-01-usa-reading-p1-004 looks like it can be parsed into a paper, a
    // passage and a number. src/lib/past-papers.ts already refuses to do that
    // (see its unitIndex note: derived from source_page_start, "not from
    // parsing the id slug") because the slug is a key, not a schema, and the
    // next import is free to shape it differently.
    const view = withoutComments(read(VIEW));
    assert.doesNotMatch(
      view,
      /q\.id\.(split|slice|replace|match|substring)/,
      "the question id is being pulled apart to manufacture metadata out of it"
    );
  });
});

describe("nothing on the past-paper surface is invented", () => {
  test("no difficulty, domain or skill reaches the screen", () => {
    const view = withoutComments(read(VIEW));
    for (const word of ["difficulty", "domain", "skill"]) {
      assert.doesNotMatch(
        view,
        new RegExp(word, "i"),
        `past_paper_questions has no ${word} column - showing one means making it up`
      );
    }
  });

  test("the chips that need those columns are not imported here", () => {
    const view = withoutComments(read(VIEW));
    assert.doesNotMatch(
      view,
      /DifficultyChip|QuestionChips/,
      "these render fields this table does not have"
    );
  });
});

// THE SUBJECT STRIP MOVED OUT OF THE PAGE AND INTO THE LIST.
//
// It used to be rendered by page.tsx. The owner: "it is still lagging... in
// between switching between math reading and writing on paper sat section", so
// a tab no longer navigates - the server sends all three subjects at once and
// the browser filters. A tab that changes what is on screen without a
// navigation has to live beside the thing it filters, so the strip is now
// SubjectTabLabel.tsx's SubjectTabs, rendered by PastPapersList.
//
// Everything these tests actually guard is unchanged and still guarded; only
// the file the strip is read out of moved. tests/past-papers-list.test.ts pins
// the no-round-trip half.
const SUBJECT_TABS_FILE = "src/components/practice/SubjectTabLabel.tsx";
const CATALOGUE_LIST = "src/components/practice/PastPapersList.tsx";

describe("the catalogue promises only what it delivers", () => {
  test("the subject links are links, not a tab widget with no panels", () => {
    // Identical defect to the answer-choice toggles fixed in
    // ExplanationPanel: role="tablist" + role="tab" + aria-selected, with no
    // tabpanel, no aria-controls, no roving tabindex and no arrow-key
    // handler. A screen reader announced "tab, 1 of 2, selected", the student
    // pressed Left/Right, and nothing happened - and because the role
    // overrode the anchor, they were never told it was a link that navigates.
    const tabs = withoutComments(read(SUBJECT_TABS_FILE));
    const page = withoutComments(read(CATALOGUE));
    for (const source of [tabs, page]) {
      assert.doesNotMatch(
        source,
        /role="tablist"/,
        "there is no tab panel for a tablist to control"
      );
      assert.doesNotMatch(source, /role="tab"/, "these are navigation links");
      assert.doesNotMatch(source, /aria-selected/, "aria-selected belongs to a real tab");
    }
    assert.match(
      tabs,
      /aria-current/,
      "which subject is open has to be readable by something other than the eye"
    );
    // Still a REAL anchor with a real destination, so middle-click, open-in-
    // new-tab and copy-link-address all keep working now that the plain left
    // click is handled in the page.
    assert.match(tabs, /href=/, "intercepting the click is not a reason to stop being a link");
  });

  test("the subject links keep a 44px target", () => {
    const tabs = read(SUBJECT_TABS_FILE);
    assert.match(tabs, /min-h-11/, "CLAUDE.md non-negotiable 6: 44x44 CSS pixels");
  });
});

describe("one word for one thing on the Past Papers screen", () => {
  // QuestionChips.SectionChip labels the 'rw' section "English", which is
  // right for the digital bank: there, rw really is Reading AND Writing.
  // The paper SAT is not that exam: its Reading test and its Writing and
  // Language test were sat separately, timed separately and keyed separately,
  // and every other word on this screen says so - the subject tab, the card
  // subtitle, the empty state, and "Passage 2 of 5". So the word "English"
  // must not appear beside them.
  test("the catalogue says Reading, and never English", () => {
    const page = withoutComments(read(CATALOGUE));
    const tabs = withoutComments(read(SUBJECT_TABS_FILE));
    const list = withoutComments(read(CATALOGUE_LIST));
    for (const source of [page, tabs, list]) {
      assert.doesNotMatch(
        source,
        /English/,
        "this screen calls the 'rw' section Reading or Writing, never English"
      );
    }
    // The tab labels live beside the list that filters on them, not in the
    // strip that draws them - SubjectTabs is handed { subject, label } pairs.
    assert.match(list, /label: "Reading"/, "the 'rw' subject still needs its name");
    assert.match(list, /label: "Writing"/, "and so does the test it is not");
  });
});

// ---------------------------------------------------------------------------
// THE PAST-PAPER EXPLANATIONS ARE NOT ALL COLLEGE BOARD'S, SO THE PAGE MUST NOT
// SAY THEY ARE.
//
// Measured against the live database on 2026-09-09:
//
//     Math     174 questions   132 in College Board's own phrasing
//                              ("Choices A, B and C are incorrect because..."),
//                              average 690 characters, shortest 124.
//     Reading  250 questions   ONE in that phrasing. The rest are the source
//                              PDF's own third-party analysis - by its own
//                              header, "an elite of Sat teachers from the whole
//                              world". Average 395 characters, shortest 36,
//                              fourteen under 120, two that only point at
//                              another question. One reads, in full:
//                              "Select C, detailed in the fourth question."
//
// The subtitle said "each question with its official explanation", which is
// true of the Maths half and false of the larger half - on the screen whose
// whole job is to be believed about what a student is getting.
//
// Every question DOES have a written explanation and none is empty. That is
// what the line is allowed to claim.
//
// This does not touch the question bank, which is a different corpus: CLAUDE.md
// records official rationales for 100% of its 3,287 questions.

describe("the past-papers page does not overclaim its explanations", () => {
  const page = read("src/app/app/past-papers/page.tsx");
  const copy = page.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

  test("the subtitle does not call them official", () => {
    assert.ok(
      !/official explanation/i.test(copy),
      "only the Maths half carries College Board's own prose; the Reading half does not"
    );
  });

  test("it promises nothing about the explanations at all now the subtitle is gone", () => {
    // The subtitle that said "every question with a written explanation" came
    // off when the owner asked for fewer things on this screen. The rule it
    // obeyed still binds anything that replaces it (the test above), and the
    // measurement behind it is still written in the page (the test below) -
    // but there is no longer a claim on screen to check, so this pins that no
    // explanation claim crept back in some other wording.
    assert.doesNotMatch(copy, /explanation/i, "a claim about the explanations is back on the catalogue");
  });

  test("the reasoning and the measurement are written down, not just the change", () => {
    // The next person to read this line will want to make it sound stronger
    // again. The numbers are here so they can see why it is worded this way.
    assert.match(page, /third-party/i);
    // The quote wraps across two comment lines, so match across whitespace and
    // the comment prefix rather than pinning one exact line.
    assert.match(page, /Select C, detailed in the[\s\S]{0,60}fourth question/);
  });
});

// ---------------------------------------------------------------------------
// THE DIGITAL PAST PAPERS SECTION IS GONE, AND MUST NOT COME BACK BY ITSELF.
//
// It used to be a panel at the bottom of this page explaining, in four
// paragraphs, why there were no digital papers to show. The owner: "remove that
// bullshit man, about digital SAT, we will add this feature later".
//
// The reasoning it carried was sound and is worth keeping written down
// somewhere, so it lives here rather than on a student's screen: the papers on
// this page were printed, sat and then RELEASED by the College Board, and the
// digital SAT is not released that way, so there is nothing legitimate to list.
// The two temptations that panel guarded against are still real - inventing
// digital questions, and relabelling the 2017-2020 papers above as digital -
// and the second would directly contradict the yellow disclosure at the top of
// the same page. That disclosure is what this suite still pins.
//
// tests/past-papers-list.test.ts pins the removal itself, phrase by phrase.

describe("the removed Digital SAT panel did not take the disclosure with it", () => {
  const page = read("src/app/app/past-papers/page.tsx");
  const copy = page.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

  test("the yellow disclosure the panel leaned on is still on the page", () => {
    // Required verbatim by SAT-TOP-BUILD-SPEC-v2.md section D, and it is now
    // the only thing on this screen telling a student that these papers are a
    // DIFFERENT exam from the one they will sit.
    assert.match(copy, /Paper SAT, 2017–2020 format/);
    assert.match(copy, /differ from the digital exam/);
  });

  test("no paper sitting is relabelled as a digital one", () => {
    assert.doesNotMatch(
      copy,
      /digital past papers/i,
      "there are none, and a heading is how one starts being implied"
    );
    assert.doesNotMatch(copy, /coming soon/i, "a date nobody controls is a promise");
  });
});
