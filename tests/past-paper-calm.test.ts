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
// These tests hold the answers to that list. They read SOURCE, because the files are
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
    assert.match(loading, /<LoadingMountain label=\{t\("Loading the paper"\)\} \/>/);
  });
});

// ---------------------------------------------------------------------------
// C. ONE STRIP OF CONTROLS, ONE WAY OUT
// ---------------------------------------------------------------------------

describe("the controls over the paper are one strip with one way out", () => {
  const runner = stripComments(read(RUNNER));
  const view = stripComments(read(VIEW));
  const menu = stripComments(read(MENU));

  test("there is one strip over the paper and one under it", () => {
    assert.equal((runner.match(/<QuestionBar\b/g) ?? []).length, 1);
    assert.equal((runner.match(/<BottomBar\b/g) ?? []).length, 1);
    assert.doesNotMatch(view, /<(QuestionBar|BottomBar|BarButton)\b/, "the page draws a bar of its own");
  });

  test("the ABC toggle stands on the top strip, before the menu", () => {
    const strip = runner.slice(runner.indexOf("<QuestionBar"), runner.indexOf("</QuestionBar>"));
    const abc = strip.indexOf("aria-pressed={eliminateVisible}");
    const menuAt = strip.indexOf("<MoreMenu");
    assert.ok(abc > -1, "the cross-out toggle is gone from the strip");
    assert.ok(abc < menuAt, "the menu is the last thing on the strip");
    assert.ok(runner.indexOf("</QuestionBar>") < runner.indexOf("<PaperSectionView"), "the strip is under the paper");
  });

  test("leaving paper mode is ONE control, named for paper mode", () => {
    // Two buttons with two names did the same thing: "Exit paper mode" on the
    // screen and "Exit focus mode" in the menu.
    assert.match(runner, /focusModeLabels=\{\{ enter: t\("Paper mode"\), exit: t\("Exit paper mode"\) \}\}/);
    assert.equal((runner.match(/focus\.exit\(\)/g) ?? []).length, 1, "there is a second way out");
    assert.match(menu, /focusModeLabels\?\.exit \?\? t\("Exit focus mode"\)/, "the bank's own label must not change");
    assert.match(menu, /focusModeLabels\?\.enter \?\? t\("Focus mode"\)/);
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
    assert.match(runner, /<NotesPanel\b/);
    // Straight after the list and with no condition round it, so no screen can
    // turn it off.
    assert.match(notes, /<\/ul>\s*<p className="[^"]*">\{t\("Notes are saved automatically\."\)\}<\/p>\s*<\/section>/);
  });
});

// ---------------------------------------------------------------------------
// D. THE EXPLANATION SAYS EACH THING ONCE
// ---------------------------------------------------------------------------

describe("the explanation says each thing once", () => {
  const view = stripComments(read(VIEW));
  const explanation = view.slice(view.indexOf("function PaperExplanation"), view.indexOf("function SatTopExplanationBlock"));

  test("'Correct answer: X' is printed only for a grid-in", () => {
    const at = explanation.indexOf('t("Correct answer: {answer}", { answer: question.correctAnswer })');
    assert.ok(at > -1, "a grid-in has lost the only place its answer is written");
    const guard = explanation.slice(explanation.lastIndexOf("{", explanation.lastIndexOf("question.choices", at)), at);
    assert.match(guard, /question\.choices \? null :/, "multiple choice already shows the answer in green");
  });

  test("an option the source never discussed is named once, on one line", () => {
    assert.match(explanation, /t\("Not discussed by the source paper: \{choices\}", \{ choices: undiscussedLabels\.join\(", "\) \}\)/);
    assert.equal((explanation.match(/undiscussedLabels\.(join|map)/g) ?? []).length, 1);
    // Nothing is invented for it: only a real reason gets an entry.
    assert.match(view, /=> Boolean\(choice\.reasonHtml\)/);
  });

  test("no heading above either list of reasons - the letters say what they are", () => {
    assert.match(explanation, /discussedChoices\.length > 0 && \(\s*<div className="[^"]*">\s*\{discussedChoices\.map/);
    assert.match(view, /explanation\.choices\.length > 0 \? \(\s*<div className="[^"]*">\s*\{explanation\.choices\.map/);
  });

  test("the source paper's words and SAT TOP's badge are both still drawn", () => {
    assert.match(explanation, /\{t\(SOURCE_PAPER_HEADING\)\}/);
    assert.match(explanation, /__html: question\.rationaleHtml/);
    assert.match(view, /\{SAT_TOP_BADGE_LABEL\}/);
  });
});

// ---------------------------------------------------------------------------
// E. THE FOOT OF THE PAPER
// ---------------------------------------------------------------------------

describe("the foot of the paper is one bar and a quiet result", () => {
  const runner = stripComments(read(RUNNER));

  test("there is one nav bar, and each way on is offered once", () => {
    assert.equal((runner.match(/<nav\b/g) ?? []).length, 1);
    for (const to of ["previousSection", "nextSection", "otherSubject"]) {
      const links = runner.split(`href={\`/app/past-papers/\${${to}.id}\`}`).length - 1;
      assert.equal(links, 1, `${to} is linked ${links} times`);
    }
  });

  test("the other passage of a paired sitting is reachable from the bar", () => {
    const bar = runner.slice(runner.indexOf('aria-label={t("Sections in this paper")}'));
    assert.match(bar, /goToGroup\(groupIndex \+ 1\)/);
    assert.match(bar, /goToGroup\(groupIndex - 1\)/);
  });

  test("the result is a raw count in words, with no scaled-score disclaimer", () => {
    const result = runner.slice(runner.indexOf('aria-label={t("Section result")}'), runner.indexOf("</section>"));
    assert.match(result, /\{rawScore\}/);
    assert.match(result, /t\("of \{total\} correct", \{ total: questions\.length \}\)/);
    assert.doesNotMatch(result, /estimat|scaled|\bSAT\b/i, "a raw count needs no word about a scaled score");
    assert.doesNotMatch(result, /sectionPosition/, "the strip already says which passage this is");
  });

  test("the result offers a way on only when the bar below has none", () => {
    const result = runner.slice(runner.indexOf('aria-label={t("Section result")}'), runner.indexOf("</section>"));
    assert.equal((result.match(/<Link\b/g) ?? []).length, 1, "one next action, not a row of buttons");
    assert.match(result, /\{!hasForward && \(/);
  });

  test("everything-answered-but-unchecked is a line, not a card", () => {
    const at = runner.indexOf("Check every question to see your score.");
    assert.ok(at > -1, "nothing says why there is no score yet");
    const opener = runner.slice(runner.lastIndexOf("<", runner.lastIndexOf("className", at)), at);
    assert.match(opener, /^<p /);
    assert.doesNotMatch(opener, /border|\bbg-|\bp-\d/);
  });
});

// ---------------------------------------------------------------------------
// F. THE WHOLE SCREEN IS THE PAPER
// ---------------------------------------------------------------------------

describe("the paper takes the whole screen, and Math keeps one narrow column", () => {
  const runner = stripComments(read(RUNNER));
  const view = stripComments(read(VIEW));

  test("the surface covers the screen and nothing round the paper caps its width", () => {
    // The owner: "they should basically cover the whole screen". A cap that
    // spread from Math to the passages left about 384px empty on each side of
    // a 1920px screen.
    const boxes = [
      /ref=\{containerRef\}[^>]*?className=\{`([\s\S]*?)`\}/,
      /ref=\{pageRef\} className="([^"]*)"/,
      /ref=\{scrollerRef\}\s*className=\{`([\s\S]*?)`\}/,
    ].map((box) => box.exec(runner)?.[1]);
    assert.match(boxes[0] ?? "", /focus\.active \? "fixed inset-0 z-50"/);
    assert.match(boxes[0] ?? "", /\bbg-canvas\b/, "the app shows through the paper");
    for (const box of boxes) {
      assert.ok(box, "one of the three boxes round the paper has moved");
      assert.doesNotMatch(box, /max-w-/, "the paper is capped again");
    }
  });

  test("a Math section is one narrow column, and beside a passage only the reading text is", () => {
    // Nothing stands beside a Math question, so a full-width card would be
    // mostly empty.
    const at = view.indexOf("if (!hasPassage) {");
    assert.ok(at > -1, "the one-column layout is gone");
    const end = view.indexOf("\n  }\n", at);
    const one = view.slice(at, end);
    const cap = one.search(/<div className="[^"]*\bmax-w-2xl\b[^"]*">/);
    assert.ok(cap > -1 && cap < one.indexOf("{intro}"), "the narrow column is gone, or the notice stands outside it");
    assert.ok(cap < one.indexOf("{questionColumn}"), "the questions stand outside the narrow column");

    const two = view.slice(end, view.indexOf("type PaperQuestionCardProps"));
    assert.equal((two.match(/max-w-/g) ?? []).length, 1, "the passage layout has a second cap");
    const reading = two.search(/<div className="[^"]*\bmax-w-2xl\b[^"]*">/);
    assert.ok(two.indexOf("paper-pane-left") < reading && reading < two.indexOf("{renderPassage("));
  });
});

// ---------------------------------------------------------------------------
// B. THE CATALOGUE
// ---------------------------------------------------------------------------

describe("the catalogue is calmer and fills a desktop", () => {
  const page = stripComments(read(CATALOGUE));
  const list = stripComments(read(LIST));
  const filters = stripComments(read("src/components/app/FilterControls.tsx"));

  test("the page is wide enough for a four-column grid, and no card is too narrow for its words", () => {
    assert.match(page, /max-w-6xl/);
    assert.doesNotMatch(page, /max-w-3xl/);
    const grid = list.match(/<ul className="([^"]*\bgrid-cols-1\b[^"]*)"/)?.[1] ?? "";
    const steps = [...grid.matchAll(/@min-\[(\d+)rem\]:grid-cols-(\d)/g)].map(([, from, columns]) => [Number(from) * 16, Number(columns)]);
    assert.deepEqual(steps.map(([, columns]) => columns), [2, 3, 4]);
    // max-w-6xl less its sides is what the list can have at most.
    assert.ok(steps[2][0] <= 1152 - 40, "the fourth column never comes");
    for (const [from, columns] of steps) {
      const card = (from - 12 * (columns - 1)) / columns;
      assert.ok(card >= 250, `${columns} columns at ${from}px leave a card ${Math.floor(card)}px`);
    }
    // The steps count from the nearest @container. Without one there is only one column.
    assert.match(list, /<div className="@container mt-4">/);
  });

  test("the disclosure is plain words, not a filled box louder than the papers", () => {
    const at = page.indexOf("Paper SAT, 2017–2020 format.");
    const opener = page.slice(page.lastIndexOf("<", page.lastIndexOf("className", at)), at);
    assert.match(opener, /^<p /);
    assert.doesNotMatch(opener, /\bbg-|\bp-\d|\bborder\b/);
  });

  test("the filters have names for the ear and no headings for the eye", () => {
    assert.match(filters, /<label[^>]*>\s*<span className="sr-only">\{label\}<\/span>\s*<select/);
    assert.match(list, /role="group"\s*aria-label=\{t\("Passage type"\)\}/);
    assert.match(list, /aria-label=\{t\("Passage type"\)\}\s*className="[^"]*\boverflow-x-auto\b/, "the passage types do not scroll sideways");
    assert.match(filters, /shrink-0[^`]*whitespace-nowrap/, "a chip can be squeezed onto two lines");
  });

  test("Region is only offered when there is a region to choose", () => {
    assert.match(list, /const showRegion = regionOptions\.length > 2 \|\| region !== "all";/);
    assert.match(list, /\{showRegion && \(\s*<\w+\s*label=\{t\("Region"\)\}/);
  });

  test("a card is one meta line, not a four-row list", () => {
    // The rows still carry the printed clock and how many students took each
    // paper. Neither helps a student choose, so the card draws neither.
    assert.doesNotMatch(list, /row\.(durationMinutes|takerCount)/);
    // "USA paper" only for a paper that is not USA.
    assert.match(list, /row\.paper\.region === "USA" \? null : t\(REGION_LABELS\[row\.paper\.region\]\)/);
  });

  test("only a card part-way through gets the filled Continue bar", () => {
    assert.match(list, /const inProgress = row\.myAnswered > 0 && row\.myAnswered < row\.questionCount;/);
    const bar = list.indexOf("bg-blue-button");
    assert.ok(bar > -1, "a started card has lost its Continue bar");
    assert.equal((list.match(/bg-blue-button/g) ?? []).length, 1, "a filled bar is back on every card");
    assert.match(list.slice(list.lastIndexOf("{inProgress && (", bar), bar), /^\{inProgress && \(/);
  });

  test("the passage types are plain words, not boxes you cannot press", () => {
    const detail = /const detail = \[([\s\S]*?)\]\.filter/.exec(list);
    assert.match(detail?.[1] ?? "", /PASSAGE_TYPE_LABEL\[type\]/);
    assert.match(list, /<span className="[^"]*">\{detail\.join\("[^"]*"\)\}<\/span>/);
  });

  test("the progress is counted, never typed and never scaled", () => {
    // The function itself, lifted out of the file and run.
    const src = read(LIST);
    const at = src.indexOf("function formatMyResult(");
    assert.ok(at > -1, "formatMyResult is gone or renamed");
    const body = src.slice(src.indexOf("{", at) + 1, src.indexOf("\n}\n", at));
    // It takes the translator first; the English one fills the slots and
    // changes nothing else, which is what an English student sees.
    const english = (line: string, vars: Record<string, number> = {}) =>
      line.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
    const run = new Function("t", "correct", "answered", "total", body) as (
      t: typeof english,
      ...n: number[]
    ) => string;
    const says = (...n: number[]) => run(english, ...n);
    assert.equal(says(0, 0, 10), "Not started");
    // Part-way it is progress and not a verdict: "1 correct" of 3 says nothing.
    assert.match(says(1, 3, 10), /^3( of |\/)10 answered$/);
    assert.match(says(7, 10, 10), /^7( of |\/)10 correct$/);
  });
});
