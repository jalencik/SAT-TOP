import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// PAST PAPERS, CALMER, DENSER AND FULL SCREEN.
//
// The owner, looking at Past Papers: "it looks like bullshit, man. There's too
// many things. It's not covering up the whole thing." An audit turned that into
// a list - the paper painting inside the app shell for a frame before jumping
// to full screen, three strips of chrome above the passage, two controls that
// both left paper mode, a four-row definition list and a filled button on every
// catalogue card, "Correct answer: B" printed under a choice already drawn
// green, the same "does not discuss this option" sentence up to three times a
// question, and a result card that repeated the navigation right under it.
//
// These tests pin the fixed state. They read SOURCE, because the files are
// "use client" components and `node --conditions=react-server` cannot import
// them - the same constraint every other past-paper test in this folder
// works under. Where a rule is about what a student SEES, comments are
// stripped first, because the comments legitimately quote what was removed.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string): string =>
  readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string): string =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const HOOK = "src/components/practice/useFocusMode.ts";
const RUNNER = "src/components/practice/PastPaperRunner.tsx";
const VIEW = "src/components/practice/PaperSectionView.tsx";
const LIST = "src/components/practice/PastPapersList.tsx";
const NOTES = "src/components/practice/NotesPanel.tsx";
const MENU = "src/components/practice/MoreMenu.tsx";
const SECTION_LOADING = "src/app/app/past-papers/[sectionId]/loading.tsx";
const CATALOGUE = "src/app/app/past-papers/page.tsx";

// ---------------------------------------------------------------------------
// A. FULL SCREEN FROM THE FIRST FRAME
// ---------------------------------------------------------------------------

describe("a past paper covers the screen from its first frame", () => {
  const hook = stripComments(read(HOOK));
  const runner = stripComments(read(RUNNER));

  test("the hook can be born active, and is not unless asked", () => {
    assert.match(hook, /initialActive\?: boolean/, "the option is gone");
    assert.match(
      hook,
      /useState\(options\.initialActive \?\? false\)/,
      "every other caller must still start inactive, exactly as before"
    );
  });

  test("the chrome lock still follows `active`, so a born-active surface takes it at once", () => {
    // The lock is an effect on `active`; starting true is what makes it run in
    // the very first commit instead of one render later.
    assert.match(hook, /if \(!active\) return;\s*return lockAppChrome\(\);/);
  });

  test("the paper runner asks to be born in paper mode", () => {
    assert.match(
      runner,
      /useFocusMode\(containerRef, \{ trackInterruptions: false, initialActive: true \}\)/,
      "without this the first paint is the paper inside the app shell"
    );
  });

  test("the question bank is untouched - it still opts in from the menu", () => {
    const screen = stripComments(read("src/components/practice/QuestionScreen.tsx"));
    assert.match(screen, /useFocusMode\(containerRef\)/);
    assert.doesNotMatch(screen, /initialActive/);
  });

  test("the section's loading frame covers the screen too", () => {
    const loading = stripComments(read(SECTION_LOADING));
    assert.match(loading, /className="fixed inset-0 z-50 flex bg-canvas"/);
    assert.match(loading, /<LoadingMountain label="Loading the paper" \/>/);
  });
});

// ---------------------------------------------------------------------------
// C. ONE ROW OF CHROME, ONE WAY OUT
// ---------------------------------------------------------------------------

describe("the runner's chrome is one row with one way out", () => {
  const runner = stripComments(read(RUNNER));
  const view = stripComments(read(VIEW));
  const menu = stripComments(read(MENU));

  test("there is no second bar inside the card", () => {
    assert.doesNotMatch(runner, /PastPaperHeaderBar/, "the grey bar above the card is back");
    assert.doesNotMatch(view, /headerBar/, "the paper view still takes a header bar");
  });

  test("the ABC toggle lives in the top row, before the menu", () => {
    const abc = runner.indexOf("aria-pressed={eliminateVisible}");
    const menuAt = runner.indexOf("<MoreMenu");
    const card = runner.indexOf("<PaperSectionView");
    assert.ok(abc > -1, "the cross-out toggle is gone");
    assert.ok(abc < menuAt && menuAt < card, "the toggle and the menu must share the row above the paper");
  });

  test("leaving paper mode is ONE control, named for paper mode", () => {
    // A bordered "Exit paper mode" button used to sit beside a menu row saying
    // "Exit focus mode" that did the same thing.
    assert.doesNotMatch(runner, />\s*Exit paper mode\s*</, "a second exit button is back in the row");
    assert.match(runner, /focusModeLabels=\{\{ enter: "Paper mode", exit: "Exit paper mode" \}\}/);
    assert.match(menu, /focusModeLabels\?\.exit \?\? "Exit focus mode"/, "the bank's own label must not change");
    assert.match(menu, /focusModeLabels\?\.enter \?\? "Focus mode"/);
  });

  test("the report still opens the one bug-report modal from the menu", () => {
    assert.match(runner, /onBugReport=\{\(\) => setBugOpen\(true\)\}/);
    assert.match(runner, /<BugReportModal open=\{bugOpen\}/);
  });

  test("the owner's autosave line is shown here too, not decluttered away", () => {
    // "Notes are saved automatically." is a line the owner asked for in those
    // words (NotesPanel.tsx). A 2026-09-30 declutter hid it on Past Papers; it
    // was restored, because removing an owner-requested line needs the owner.
    const notes = stripComments(read(NOTES));
    assert.match(notes, /<p className="mt-2 text-xs text-text-3">Notes are saved automatically\.<\/p>/);
    assert.doesNotMatch(notes, /autosaveNote/);
    assert.doesNotMatch(runner, /autosaveNote/);
  });
});

// ---------------------------------------------------------------------------
// D. THE EXPLANATION SAYS EACH THING ONCE
// ---------------------------------------------------------------------------

describe("the explanation says each thing once", () => {
  const view = stripComments(read(VIEW));
  const explanation = view.slice(view.indexOf("function PaperExplanation"), view.indexOf("function SatTopExplanationBlock"));

  test("'Correct answer: X' is printed only for a grid-in", () => {
    const at = explanation.indexOf("Correct answer: {question.correctAnswer}");
    assert.ok(at > -1, "a grid-in has lost the only place its answer is written");
    const guard = explanation.slice(explanation.lastIndexOf("{", explanation.lastIndexOf("question.choices", at)), at);
    assert.match(guard, /question\.choices \? null :/, "multiple choice already shows the answer in green");
  });

  test("an option the source never discussed is named once, not given a card", () => {
    assert.doesNotMatch(explanation, /does not discuss this option separately/);
    assert.match(explanation, /discussedChoices\.map/);
    assert.match(explanation, /Not discussed by the source paper: \{undiscussedLabels\.join\(", "\)\}/);
    // Nothing is invented for an undiscussed option: only a real reason gets a card.
    assert.match(view, /=> Boolean\(choice\.reasonHtml\)/);
  });

  test("no 'Every option' eyebrow above either set of cards", () => {
    assert.doesNotMatch(view, /Every option/);
  });

  test("the source paper's words and SAT TOP's badge are both still drawn", () => {
    assert.match(explanation, /\{SOURCE_PAPER_HEADING\}/);
    assert.match(explanation, /__html: question\.rationaleHtml/);
    assert.match(view, /\{SAT_TOP_BADGE_LABEL\}/);
  });
});

// ---------------------------------------------------------------------------
// E. THE FOOT OF THE PAPER
// ---------------------------------------------------------------------------

describe("the foot of the paper is one bar and a quiet result", () => {
  const runner = stripComments(read(RUNNER));

  test("there is one nav bar, and no duplicate Previous/Next passage row", () => {
    assert.equal((runner.match(/<nav\b/g) ?? []).length, 1);
    assert.doesNotMatch(runner, />\s*Previous passage\s*</);
    assert.doesNotMatch(runner, />\s*Next passage\s*</);
    assert.doesNotMatch(runner, /Continue &rarr;/, "the non-clickable CONTINUE strip is back");
  });

  test("the next passage group is still reachable from the bottom of the questions", () => {
    const bar = runner.slice(runner.indexOf('aria-label="Sections in this paper"'));
    assert.match(bar, /goToGroup\(groupIndex \+ 1\)/);
    assert.match(bar, /goToGroup\(groupIndex - 1\)/);
  });

  test("the result is a raw count in words, with no scaled-score disclaimer", () => {
    const result = runner.slice(runner.indexOf('aria-label="Section result"'));
    assert.match(result.slice(0, 600), /of \{questions\.length\} correct/);
    assert.doesNotMatch(runner, /not an estimated SAT score/);
    assert.doesNotMatch(runner, /in this paper\s*</, "the duplicate position line is back");
  });

  test("the result offers a way on only when the bar below has none", () => {
    const result = runner.slice(runner.indexOf('aria-label="Section result"'), runner.indexOf("</section>"));
    assert.equal((result.match(/<Link\b/g) ?? []).length, 1, "one next action, not a row of buttons");
    assert.match(result, /\{!hasForward && \(/);
  });

  test("everything-answered-but-unchecked is a line, not a card", () => {
    const at = runner.indexOf("Every question has an answer. Check them to see your score.");
    const opener = runner.slice(runner.lastIndexOf("<", runner.lastIndexOf("className", at)), at);
    assert.match(opener, /^<p /);
    assert.doesNotMatch(opener, /border|bg-surface|p-5/);
  });
});

// ---------------------------------------------------------------------------
// F. ONE WIDTH FOR THE WHOLE PAPER SURFACE
// ---------------------------------------------------------------------------

describe("the paper surface is capped once, not the card alone", () => {
  const runner = stripComments(read(RUNNER));

  test("the fixed surface covers the screen; only Math's one column is capped", () => {
    assert.match(runner, /fixed inset-0 z-50 overflow-y-auto bg-canvas/);
    // One wrapper carries the cap for the header, the card and the bar alike.
    // A PASSAGE in paper mode is uncapped - the owner: "they should basically
    // cover the whole screen". An independent reviewer caught a max-w-6xl
    // that had spread from Math to passages and left ~384px empty each side
    // on a 1920px desktop. Math keeps max-w-2xl so nothing spans a wide empty
    // card; outside paper mode passages keep their old max-w-6xl.
    const CAP = 'isSplit ? (focus.active ? "" : "max-w-6xl") : "max-w-2xl"';
    assert.ok(runner.includes(CAP), "passages are capped in paper mode again, or Math lost its column");
    const container = runner.indexOf("ref={containerRef}");
    const cap = runner.indexOf(CAP);
    const title = runner.indexOf("{sectionLabel}");
    const nav = runner.indexOf("<nav");
    assert.ok(container < cap && cap < title && title < nav, "the cap must wrap the header and the bar too");
  });
});

// ---------------------------------------------------------------------------
// B. THE CATALOGUE
// ---------------------------------------------------------------------------

describe("the catalogue is calmer and fills a desktop", () => {
  const page = stripComments(read(CATALOGUE));
  const list = stripComments(read(LIST));

  test("the page is wide enough for a four-column grid", () => {
    assert.match(page, /max-w-6xl/);
    assert.doesNotMatch(page, /max-w-3xl/);
    assert.match(list, /xl:grid-cols-4/);
  });

  test("the disclosure is a single ruled line, not a filled yellow box", () => {
    const at = page.indexOf("Paper SAT, 2017–2020 format.");
    const opener = page.slice(page.lastIndexOf("<", page.lastIndexOf("className", at)), at);
    assert.match(opener, /border-l-2 border-yellow\/60 pl-2\.5 text-xs/);
    assert.doesNotMatch(opener, /bg-yellow/);
  });

  test("the filters carry no 'Sort by:' label and no boxes", () => {
    assert.doesNotMatch(list, /Sort by:/);
    assert.doesNotMatch(list, /Passage type:/);
    assert.match(list, /role="group"\s*aria-label="Passage type"/);
    assert.match(list, /overflow-x-auto/, "the passage types scroll sideways instead of wrapping");
    assert.doesNotMatch(list, /flex flex-wrap gap-2/, "the chips wrap onto three lines again");
  });

  test("Region is only offered when there is a region to choose", () => {
    assert.match(list, /const showRegion = regionOptions\.length > 2 \|\| region !== "all";/);
    assert.match(list, /\{showRegion && \(\s*<SortSelect\s*label="Region"/);
  });

  test("a card is one meta line, not a four-row list", () => {
    for (const gone of ["<dl", "MetaRow", "Duration", "Taken by", "formatDuration"]) {
      assert.ok(!list.includes(gone), `${gone} is back on the card`);
    }
    // "USA paper" only for a paper that is not USA.
    assert.match(list, /row\.paper\.region === "USA" \? null : REGION_LABELS\[row\.paper\.region\]/);
  });

  test("only a card part-way through gets the filled Continue bar", () => {
    assert.match(list, /const inProgress = row\.myAnswered > 0 && row\.myAnswered < row\.questionCount;/);
    const bar = list.indexOf("bg-blue-button");
    assert.ok(bar > -1, "a started card has lost its Continue bar");
    assert.equal((list.match(/bg-blue-button/g) ?? []).length, 1, "a filled bar is back on every card");
    assert.match(list.slice(list.lastIndexOf("{inProgress && (", bar), bar), /^\{inProgress && \(/);
    assert.doesNotMatch(list, /Open section|Continue section/);
  });

  test("the passage types are plain words, not pills you cannot press", () => {
    assert.match(list, /PASSAGE_TYPE_LABEL\[type\]/);
    assert.doesNotMatch(list, /rounded-full border border-divider px-2 py-0\.5/);
  });

  test("the progress is counted, never typed and never scaled", () => {
    const fn = read(LIST).slice(read(LIST).indexOf("function formatMyResult"));
    const body = fn.slice(0, fn.indexOf("\n}\n"));
    assert.match(body, /"Not started"/);
    assert.match(body, /\$\{answered\}\/\$\{total\} answered/);
    assert.match(body, /\$\{correct\}\/\$\{total\} correct/);
  });
});
