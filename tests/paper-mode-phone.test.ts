import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// PAPER MODE ON A 375px PHONE, AND THE FOUR THINGS THAT WERE WRONG ON IT.
//
// Measured in Chrome at 375x667, with the site's own stylesheet and fonts:
//
//   title                  285.5px wide, and it would not shrink
//   disclosure             41.7px wide and 440px high, with words cut off
//   everything over the    444px
//   paper
//   the paper              1.6px high
//   the passage            0px of scroller
//   DIRECTIONS             261.3px, once the paper had any height at all
//
// Two things together did it. The title was shrink-0 beside a disclosure that
// could shrink to nothing, so the rows over the paper grew to 444px. And the
// paper was the one row of a fixed-height column that could give way, so it
// gave up everything.
//
// So the screen is three rows: a strip, the page, a strip. The strips do not
// change with their text, the page takes the rest and scrolls, and everything
// whose height depends on its text is inside the page. These tests hold that.
//
// Source-text assertions, because `node --conditions=react-server` cannot
// import a "use client" component (see tests/past-paper-surface.test.ts for the
// same constraint). Where the logic is pure it is EXTRACTED from the file and
// executed, so those tests are behavioural rather than textual.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true and most of src is CRLF on this checkout. Every slice and
// every multi-line match below runs against LF-normalised text; without this
// the offsets are right but `\n}\n` never matches and the extraction tests
// silently test nothing.
const read = (p: string): string =>
  readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

// Comments in these files legitimately DISCUSS the classes and the copy these
// tests forbid - the note above the band quotes the owner's complaint about it
// - so every assertion about what ships runs with the comments removed.
const stripComments = (src: string): string =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const RUNNER_PATH = "src/components/practice/PastPaperRunner.tsx";
const VIEW_PATH = "src/components/practice/PaperSectionView.tsx";
const BAR_PATH = "src/components/practice/QuestionBar.tsx";
const runnerRaw = read(RUNNER_PATH);
const viewRaw = read(VIEW_PATH);
const runner = stripComments(runnerRaw);
const view = stripComments(viewRaw);
const bars = stripComments(read(BAR_PATH));

// The utilities out of a className that may be a template literal carrying a
// ternary. Splitting on the punctuation that can only be JavaScript leaves the
// bare tokens behind, so `md:flex-1` and `flex-1` are told apart properly
// instead of by a substring match that cannot tell them apart at all.
//
// The colon is NOT a separator here, and that is the whole point: it is what
// makes `md:flex-1` one token. A ternary's own colon survives as a token of
// its own because it is surrounded by spaces, which no utility ever is.
const tokens = (classes: string): string[] => classes.split(/[\s"'`${}?]+/).filter(Boolean);

// A module-scope function lifted out of a .tsx file and made callable. The
// files under test cannot be imported, but a pure helper inside them can still
// be RUN rather than merely matched - which is the difference between testing
// the renumbering rule and testing that somebody typed the word "offset".
//
// It works only while the helper keeps its type annotations in the signature
// and none in the body, and while it closes over nothing at module scope. Both
// are deliberate properties of the two helpers below, written down where they
// are defined.
const liftFunction = (src: string, name: string): ((...args: unknown[]) => unknown) => {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} is gone or renamed; the behavioural tests below cannot run`);
  const end = src.indexOf("\n}\n", start);
  assert.ok(end > start, `could not find the end of ${name}`);
  const declared = src.slice(start, end + 2);
  const body = declared.slice(declared.indexOf("{") + 1, declared.lastIndexOf("}"));
  const params = declared.slice(declared.indexOf("(") + 1, declared.indexOf(")"));
  const argName = params.split(":")[0].trim();
  return new Function(argName, body) as (...args: unknown[]) => unknown;
};

// ---------------------------------------------------------------------------
// FINDING 1 - the rows over the paper, and the paper that paid for them.
// ---------------------------------------------------------------------------

describe("Paper Mode gives the paper the phone screen", () => {
  const titleAt = runner.indexOf("{paperTitle}");
  const disclosureAt = runner.indexOf("Paper SAT, 2017–2020 format.");

  test("the title gives way to the tools beside it", () => {
    const strip = runner.slice(runner.indexOf("<QuestionBar"), runner.indexOf("</QuestionBar>"));
    assert.ok(strip.includes("{paperTitle}"), "the paper's name is not on the top strip");
    const h1 = runner.slice(runner.lastIndexOf("<h1", titleAt), runner.indexOf("</h1>", titleAt));
    const own = /^<h1 className="([^"]*)"/.exec(h1);
    assert.ok(own, "the title has no className");
    assert.ok(!tokens(own[1]).includes("shrink-0"), "shrink-0 on the title is half of the 444px bug");
    assert.ok(tokens(own[1]).includes("min-w-0"), "the title must be allowed to shrink");
    // Each of its lines ends in dots when there is no room, and never pushes.
    const lines = [...h1.matchAll(/<span\s+className=(?:"([^"]*)"|\{`([\s\S]*?)`\})/g)].map((m) => m[1] ?? m[2]);
    assert.equal(lines.length, 2, "the title is the paper's name over the place in it");
    for (const line of lines) assert.ok(tokens(line).includes("truncate"), `"${line}" can push the tools away`);

    // The strip's own half of it: the left region gives way, the right does not.
    const left = /<div className="([^"]*)">\{start\}<\/div>/.exec(bars);
    assert.ok(left, "the strip's left region has moved");
    for (const c of ["min-w-0", "flex-1"]) assert.ok(tokens(left[1]).includes(c), `the left region lost ${c}`);
    const right = /<div\s+className=\{`([\s\S]*?)`\}\s*>\s*\{end\}/.exec(bars);
    assert.ok(right && tokens(right[1]).includes("min-w-fit"), "the tools can be squeezed by the title");
  });

  test("the disclosure is a full-width paragraph with nothing beside it", () => {
    // It opens the page, in both of the page's layouts, in a plain block.
    assert.match(
      runner,
      /intro=\{\s*<>\s*<p className="[^"]*">\s*\{t\(\s*"Paper SAT, 2017–2020 format\./,
      "the disclosure is no longer the first thing on the page"
    );
    const holders = [...view.matchAll(/<div className="([^"]*)">\s*\{intro\}/g)].map((m) => m[1]);
    assert.equal(holders.length, 2, "one layout of the page does not draw it first");
    for (const holder of holders) {
      assert.ok(!tokens(holder).some((c) => /(^|:)(flex|grid)$/.test(c)), "something can stand beside the notice");
    }
  });

  test("the disclosure still carries every word the spec requires", () => {
    // Not a layout rule: SAT-TOP-BUILD-SPEC-v2.md section D requires this line
    // verbatim, and tests/copy.test.ts checks it lives inside the fullscreen
    // surface. Repeated here because this change rewrote its className, and
    // rewriting the wrong attribute is exactly how the sentence would go.
    const block = runner.slice(disclosureAt, runner.indexOf("</p>", disclosureAt));
    assert.match(block, /Paper SAT, 2017–2020 format\./);
    assert.match(block, /The section\s*\n?\s*timing and passage length differ/);
  });

  test("only the page takes the height that is left, so the paper is never squeezed", () => {
    // The strip, the page, the strip, and no fourth row between them.
    assert.match(runner, /<\/QuestionBar>\s*<div ref=\{pageRef\}/, "there is a row between the top strip and the page");
    assert.match(
      runner,
      /<\/div>\s*<nav aria-label=\{t\("Sections in this paper"\)\} className="shrink-0">/,
      "there is a row between the page and the bottom strip, or the strip can be squeezed"
    );
    for (const strip of ["top", "bottom"]) {
      const found = new RegExp(`data-bar="${strip}" className="([^"]*)"`).exec(bars);
      assert.ok(found && tokens(found[1]).includes("shrink-0"), `the ${strip} strip can be squeezed`);
    }
    const page = /<div ref=\{pageRef\} className="([^"]*)"/.exec(runner);
    assert.ok(page, "the page has moved");
    for (const c of ["min-h-0", "flex-1"]) assert.ok(tokens(page[1]).includes(c), `the page lost ${c}`);
  });

  test("everything whose height depends on its text is inside the page", () => {
    const from = runner.indexOf("ref={pageRef}");
    const to = runner.indexOf("<nav", from);
    for (const part of [
      "Paper SAT, 2017–2020 format.",
      "groups.length > 1 && (",
      "<PaperSectionView",
      'aria-label={t("Section result")}',
      "The rest could not be read from the source paper",
    ]) {
      const at = runner.indexOf(part);
      assert.ok(at > from && at < to, `"${part}" is a row of the screen again and takes its height from the paper`);
    }
  });
});

describe("below md the two panes are one continuous scroll", () => {
  test("the page scrolls on a phone, and its two panes do from md up", () => {
    const scroller = /ref=\{scrollerRef\}\s*className=\{`([\s\S]*?)`\}/.exec(runner);
    assert.ok(scroller, "the page has no scroller");
    const t = tokens(scroller[1]);
    assert.ok(t.includes("overflow-y-auto"), "nothing scrolls the paper on a phone");
    assert.ok(t.includes("md:overflow-hidden"), "from md up the panes scroll, not the page");
    // The row of passage tabs scrolls sideways, and a box that scrolls has no
    // least height of its own.
    const tabs = /groups\.length > 1 && \(\s*<div className="([^"]*)"/.exec(runner);
    assert.ok(tabs && tokens(tabs[1]).includes("shrink-0"), "the passage tabs can be squeezed to nothing");
  });
  const layoutClasses = [...view.matchAll(/className="([^"]*)"/g)]
    .map((m) => m[1])
    .filter((c) => /flex-col|overflow-y-auto|paper-pane-left/.test(c));

  test("no pane sets a height or a scroller of its own on a phone", () => {
    assert.ok(layoutClasses.length >= 4, "the paper view's layout elements have moved");
    for (const classes of layoutClasses) {
      for (const squeeze of ["min-h-0", "overflow-y-auto", "overflow-hidden"]) {
        assert.ok(
          !tokens(classes).includes(squeeze),
          `"${classes}" carries ${squeeze} unprefixed - below md the page scrolls, not the pane`
        );
      }
    }
  });

  test("the only unprefixed flex-1 left is the rule beside the question number", () => {
    // That one is horizontal and inside a question card; it has nothing to do
    // with the vertical sizing that collapsed the paper.
    const unprefixed = [...view.matchAll(/className="([^"]*)"/g)]
      .map((m) => m[1])
      .filter((c) => tokens(c).includes("flex-1"));
    assert.deepEqual(unprefixed, ["h-px min-w-4 flex-1 bg-divider"]);
  });

  test("from md up every one of them is restored", () => {
    const all = layoutClasses.join(" ");
    assert.match(all, /md:flex-1/);
    assert.match(all, /md:overflow-y-auto/);
    assert.match(all, /md:overflow-hidden/);
  });
});

// ---------------------------------------------------------------------------
// FINDING 5 - the DIRECTIONS block, measured at 261.3px on a 667px screen.
// ---------------------------------------------------------------------------

describe("the directions do not fill the phone screen before the passage does", () => {
  // FOLDED AT EVERY WIDTH. The owner, of this screen on a computer: "There's
  // too many things". The same seventy words stand above every passage, so
  // they are behind a tap everywhere, and the range line stays outside it.
  test("the long paragraph is behind a tap at every width", () => {
    assert.match(
      view,
      /id="paper-directions" hidden=\{!directionsOpen\}/,
      "the directions body must be hidden until it is asked for"
    );
    assert.doesNotMatch(view, /hidden md:block/, "the body must not force itself open from md up");
    assert.match(view, /const \[directionsOpen, setDirectionsOpen\] = useState\(false\)/);
  });

  test("the toggle is a real 44px control, at every width, that says what it does", () => {
    // The whole element, so the assertion does not depend on where className
    // happens to sit among the attributes.
    const at = view.indexOf("aria-expanded={directionsOpen}");
    assert.ok(at > -1, "the directions toggle is gone");
    const element = view.slice(view.lastIndexOf("<button", at), view.indexOf(">", view.indexOf("className=", at)));
    const found = /className="([^"]*)"/.exec(element);
    assert.ok(found, "the toggle has no className");
    const t = tokens(found[1]);
    assert.ok(t.includes("min-h-11"), "CLAUDE.md rule 6: 44px minimum");
    assert.ok(t.includes("min-w-11"), "CLAUDE.md rule 6: 44px minimum");
    assert.ok(!t.includes("md:hidden"), "the toggle is the only way to the directions on a desktop too");
    assert.match(view, /aria-controls="paper-directions"/);
    assert.match(element, /aria-label=\{directionsOpen \? t\("Hide the directions"\) : t\("Show the directions"\)\}/);
  });

  test("the line that says which questions this passage carries is never collapsed", () => {
    // The directions are formality the owner asked for; the range is the one
    // sentence a student needs before they start reading, and it is two lines.
    const body = view.indexOf('id="paper-directions"');
    const range = view.indexOf("are based on the following passage.");
    assert.ok(body > -1 && range > body, "the range line has moved");
    const between = view.slice(body, range);
    assert.ok(
      (between.match(/<\/div>/g) ?? []).length >= 1,
      "the range line is inside the collapsible block; it must sit outside it"
    );
  });
});

// ---------------------------------------------------------------------------
// FINDING 3 - "SAME_AS_P2" printed where the passage should be.
// ---------------------------------------------------------------------------

describe("a stimulus that is not a passage is never printed as one", () => {
  const passageIsReadable = liftFunction(viewRaw, "passageIsReadable") as (h: string) => boolean;

  test("the import placeholder now live in the bank is refused", () => {
    // Nine rows, 2017-05-usa-reading-p2-012 .. -020, carry this 10-character
    // string as their whole stimulus. The string exists nowhere in the repo,
    // so it is an importer's note that reached the live table.
    assert.equal(passageIsReadable("SAME_AS_P2"), false);
  });

  test("so is anything else too short to be something to read", () => {
    // Deliberately not a match on the literal "SAME_AS_P2": the next
    // placeholder will be spelled differently. The rule is a length floor,
    // and it is generous - see the next test for the margin it leaves.
    assert.equal(passageIsReadable(""), false);
    assert.equal(passageIsReadable("   "), false);
    assert.equal(passageIsReadable("<p></p>"), false);
    assert.equal(passageIsReadable("SAME AS PASSAGE 2"), false);
    assert.equal(passageIsReadable("<p>TODO: transcribe</p>"), false);
  });

  test("it suppresses no real passage in the bank, with a 12x margin", () => {
    // Every stimulus in every import file, run through the guard. This is the
    // test that stops the guard getting clever: one false positive here and a
    // student loses a passage that was there all along.
    const dir = path.join(ROOT, "scripts/data");
    let seen = 0;
    let shortest = Number.POSITIVE_INFINITY;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".json")) continue;
      const parsed = JSON.parse(readFileSync(path.join(dir, file), "utf8")) as {
        questions?: { position?: number; stimulus_html?: string | null }[];
      };
      for (const q of parsed.questions ?? []) {
        const html = q.stimulus_html;
        if (html == null || html === "") continue;
        seen += 1;
        assert.equal(
          passageIsReadable(html),
          true,
          `${file} position ${q.position} is a real passage and the guard refused it`
        );
        const text = html.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim();
        shortest = Math.min(shortest, text.length);
      }
    }
    assert.ok(seen > 300, `expected the whole reading/writing bank, saw ${seen} stimuli`);
    assert.ok(
      shortest > 2000,
      `the shortest real passage is ${shortest} characters; the floor is close enough to it to be risky`
    );
  });

  test("a stimulus that is a figure counts even with no words of its own", () => {
    assert.equal(passageIsReadable('<p><img src="https://example.test/graph.png" alt=""></p>'), true);
    assert.equal(passageIsReadable("<table><tr><td>1</td></tr></table>"), true);
  });

  test("the renderer decides whether there is a passage, not whether the column is null", () => {
    assert.match(
      view,
      /const passageMissing = [\s\S]{0,120}!passageIsReadable\(/,
      "the guard must be applied where hasPassage is decided"
    );
    // renderPassage may only be reached on the branch the guard allowed.
    const missingBranch = view.indexOf("passageMissing");
    const render = view.indexOf("renderPassage(passageForDisplay");
    assert.ok(missingBranch > -1 && render > missingBranch);
  });

  test("the student is told, in the same words the absent-question notice uses", () => {
    assert.match(view, /could not be read from the source paper/);
    const notice = view.slice(view.indexOf("passageMissing &&"));
    assert.match(
      notice.slice(0, 900),
      /could not be read from the source paper/,
      "the missing-passage branch must say so rather than render an empty pane"
    );
  });
});

// ---------------------------------------------------------------------------
// FINDING 6 - a highlight that appears only after a server round trip.
// ---------------------------------------------------------------------------

describe("a highlight appears when the pen is tapped, not when the server answers", () => {
  const handler = (() => {
    const at = runner.indexOf("async function handleSaveHighlight");
    assert.ok(at > -1, "handleSaveHighlight is gone or renamed");
    const end = runner.indexOf("\n  }\n", at);
    return runner.slice(at, end);
  })();

  test("the mark is painted before the request, not after it", () => {
    const paint = handler.indexOf("setLoadedAnnotations");
    const request = handler.indexOf("await savePastPaperHighlight");
    assert.ok(paint > -1, "nothing paints locally at all");
    assert.ok(request > -1, "the highlight is no longer saved");
    assert.ok(
      paint < request,
      "the student's selection is destroyed by dismiss() the moment they tap the pen, " +
        "so a paint that waits for the server leaves the screen with nothing on it"
    );
  });

  test("the answer still leaves for the server in the same breath (CLAUDE.md rule 5)", () => {
    // Optimistic paint must not become "save later". The write is still fired
    // inside the handler that drew the mark, with nothing debounced in front.
    assert.match(handler, /await savePastPaperHighlight\(\{/);
    assert.ok(!/setTimeout|debounce/i.test(handler), "the write must not be deferred");
  });

  test("a failed save takes the mark back off the screen", () => {
    assert.match(handler, /catch/, "the await had no catch, so failures were unhandled rejections");
    assert.match(handler, /dropPendingHighlight\(/);
  });

  test("and puts back the marks the failed one had swallowed", () => {
    // A merge is drawn before the server has agreed to it, so the highlights
    // it absorbed leave the screen at the same moment. If the write then
    // fails, those rows are still on the server and must come back - dropping
    // only the pending mark would lose work the student did earlier.
    assert.match(handler, /const swallowed = /);
    assert.match(handler, /dropPendingHighlight\(pendingId, savedFor, swallowed\)/);
    const at = runner.indexOf("function dropPendingHighlight");
    const body = runner.slice(at, runner.indexOf("\n  }\n", at));
    assert.match(body, /restore\.filter\(/, "the restored rows are never actually put back");
  });

  test("and says so, the way a failed answer already does", () => {
    assert.match(runner, /did not save/);
    assert.match(runner, /role="alert"/);
  });

  test("nothing is ever sent to the server under a client-side id", () => {
    // The id a pending mark carries is invented here; handing it to a server
    // action would be a 404-shaped error on a row that does exist.
    assert.match(runner, /function isPendingAnnotationId/);
    for (const fn of [
      "handleRestyleAnnotation",
      "handleSaveNote",
      "handleRemoveAnnotation",
    ]) {
      const at = runner.indexOf(`async function ${fn}`);
      assert.ok(at > -1, `${fn} is gone or renamed`);
      const body = runner.slice(at, runner.indexOf("\n  }\n", at));
      assert.match(body, /isPendingAnnotationId\(/, `${fn} can be called with a pending id`);
      assert.match(body, /catch/, `${fn} still throws into nowhere`);
    }
  });
});

// ---------------------------------------------------------------------------
// FINDING 7 - Check on a grid-in, unacknowledged across two round trips.
// ---------------------------------------------------------------------------

describe("pressing Check on a grid-in is acknowledged in the same frame", () => {
  const gridBranch = (() => {
    const at = runner.indexOf("async function handleCheck");
    assert.ok(at > -1, "handleCheck is gone or renamed");
    const body = runner.slice(at, runner.indexOf("\n  }\n", at));
    const elseAt = body.indexOf("} else {");
    assert.ok(elseAt > -1, "the grid-in branch of handleCheck has moved");
    return body.slice(elseAt);
  })();

  test("the press writes something visible before it waits for anything", () => {
    const flag = gridBranch.indexOf("checking: true");
    const wait = gridBranch.indexOf("await saveAnswer");
    assert.ok(flag > -1, "nothing marks the question as being checked");
    assert.ok(wait > -1, "the verdict no longer comes from the server");
    assert.ok(
      flag < wait,
      "saveFailed:false paints nothing when no alert is showing - the only pre-await " +
        "write must be one the student can see"
    );
  });

  test("the flag is cleared on every way out, including the failure", () => {
    assert.equal(
      (gridBranch.match(/checking: false/g) ?? []).length,
      3,
      "the caught failure and both verdicts each have to clear it, or Check stays dead"
    );
  });

  test("the button shows it, and cannot be pressed twice", () => {
    const at = view.indexOf("onClick={() => onCheck(q.id)}");
    assert.ok(at > -1, "Check is gone");
    const button = view.slice(at, view.indexOf("</button>", at));
    assert.match(button, /disabled=\{q\.checking \|\| /);
    assert.match(button, /aria-busy=\{q\.checking\}/);
    assert.match(button, /q\.checking \? t\("Checking…"\)/);
    // The other reason to refuse a press is for multiple choice alone. What is
    // typed into a grid-in box never reaches this button, so a rule about it
    // here would leave Check dead over an answer in plain view.
    assert.match(button, /\|\| \(q\.choices !== null && !canCheck\(q\)\)\}/);
  });

  test("a blur while the check is in flight cannot overwrite the reveal", () => {
    // saveAnswer's dedupe key is `${value}::${revealed}`, so a flush with
    // revealed:false is a SECOND write that lands after Check's revealed:true
    // one and un-reveals the attempt on the server.
    const at = runner.indexOf("async function flushDraft");
    const body = runner.slice(at, runner.indexOf("\n  }\n", at));
    assert.match(body, /st\?\.checking/, "flushDraft must stand down while a check is running");
  });
});

// ---------------------------------------------------------------------------
// FINDING 9 - a heading that contradicts the number on the card by exactly 20.
// ---------------------------------------------------------------------------

describe("a shared-information heading is numbered the way the card is", () => {
  const renumber = liftFunction(runnerRaw, "renumberSharedHeadings") as (
    items: { id: string; position: number; stemHtml: string }[]
  ) => Map<string, string>;

  const section = (stems: Record<number, string>, count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: `q-${i + 1}`,
      position: i + 1,
      stemHtml: stems[i + 1] ?? `<p>Question ${i + 1}</p>`,
    }));

  test("the January 2017 math paper, whose headings are already right, is left alone", () => {
    // Real data, not a fixture: this file is the transcription that renumbered
    // the calculator test continuously, and its three headings agree with the
    // positions. A fix that "corrects" these has broken the only paper that
    // was correct.
    const parsed = JSON.parse(
      readFileSync(path.join(ROOT, "scripts/data/2017-01-usa-math.json"), "utf8")
    ) as { questions: { position: number; stem_html: string }[] };
    const items = parsed.questions.map((q) => ({
      id: `2017-01-usa-math-${q.position}`,
      position: q.position,
      stemHtml: q.stem_html,
    }));
    assert.equal(items.length, 58);
    assert.equal(
      items.filter((q) => /Questions \d+/.test(q.stemHtml)).length,
      3,
      "the three shared-information headings are no longer in the file"
    );
    assert.deepEqual([...renumber(items).keys()], []);
  });

  test("the October 2017 calculator test is renumbered onto the chip", () => {
    // Verbatim from the live table: 2017-10-usa-math positions 38, 39 and 40
    // all carry the booklet's own "Questions 18-20", and the blue chip on the
    // card says 38.
    const stem = "<p><b>Questions 18-20 refer to the following information.</b></p><table></table>";
    const items = section({ 38: stem, 39: stem, 40: stem }, 58);
    const out = renumber(items);
    assert.equal(out.size, 3);
    for (const id of ["q-38", "q-39", "q-40"]) {
      assert.match(out.get(id)!, /Questions 38-40 refer to the following information\./);
    }
  });

  test("a two-digit heading replacing a one-digit one is rebuilt, not patched", () => {
    const stem = "<p><b>Questions 5 and 6 refer to the following information.</b></p>";
    const out = renumber(section({ 25: stem, 26: stem }, 58));
    assert.equal(out.get("q-25"), "<p><b>Questions 25 and 26 refer to the following information.</b></p>");
  });

  test("a heading only the first of its pair carries is still renumbered", () => {
    // 2018-10-usa-math-033 carries "Questions 13 and 14" and -034 does not -
    // its stem says "(See the graph accompanying the previous question.)". A
    // rule that counted how many questions repeat the heading would miss this
    // one, which is why the offset comes from where the heading FIRST appears.
    const stem = "<p><b>Questions 13 and 14 refer to the following information.</b></p>";
    const out = renumber(section({ 33: stem }, 58));
    assert.match(out.get("q-33")!, /Questions 33 and 34 refer/);
  });

  test("an en dash and a spelled-out range are both recognised", () => {
    const stem = "<p>Questions 9–11 refer to the following information:</p>";
    const out = renumber(section({ 29: stem, 30: stem, 31: stem }, 58));
    assert.match(out.get("q-29")!, /Questions 29–31 refer/);
  });

  test("a heading whose renumbering would land off the end of the section is left alone", () => {
    // The guard against inventing numbers: if 55 and 56 do not exist as
    // positions, nothing is rewritten and the printed text stands.
    const stem = "<p><b>Questions 5 and 6 refer to the following information.</b></p>";
    assert.equal(renumber(section({ 55: stem }, 20)).size, 0);
  });

  test("a sentence that merely mentions two question numbers is not a heading", () => {
    const stem = "<p>Questions 5 and 6 of the survey were answered by every student.</p>";
    assert.equal(renumber(section({ 25: stem }, 58)).size, 0);
  });

  test("both the stem on screen and the stem the explanation quotes are renumbered", () => {
    // parseRationale quotes the sentence of the question it is working on. Two
    // different stems for one question is how a screen contradicts itself.
    const uses = [...runner.matchAll(/stemOverrides\.get\(/g)];
    assert.ok(uses.length >= 2, "the renumbered stem must reach renderStem AND the slot");
    assert.match(runner, /stemHtml: stemOverrides\.get\(/);
    assert.match(runner, /html=\{stemOverrides\.get\(/);
  });
});

// ---------------------------------------------------------------------------
// FINDING 18 - STOP at the end of a test that is missing 20 of its questions.
// ---------------------------------------------------------------------------

describe("the paper does not say STOP where the transcription merely stops", () => {
  // The end of the paper is under the last question, where the booklet has it.
  // The bar at the foot of the screen holds the way on.
  const end = (() => {
    const at = runner.indexOf("afterQuestions={");
    assert.ok(at > -1, "nothing is drawn after the last question");
    return runner.slice(at, runner.indexOf("<nav", at));
  })();
  const bar = (() => {
    const at = runner.indexOf('aria-label={t("Sections in this paper")}');
    assert.ok(at > -1, "the bottom bar is gone");
    return runner.slice(at, runner.indexOf("</nav>", at));
  })();

  test("STOP is gated on the chain actually covering the printed test", () => {
    const stop = end.indexOf('>{t("STOP")}<');
    assert.ok(stop > -1, "the printed paper's STOP is gone");
    assert.equal((runner.match(/>\s*\{t\("STOP"\)\}\s*</g) ?? []).length, 1, "STOP is printed in a second place");
    // The last passage, of a test that is all here.
    const gate = end.slice(end.lastIndexOf("{", end.lastIndexOf("&& (", stop)), stop);
    assert.match(gate, /^\{sectionPosition === sectionTotal && chainCoversTest && \(/);
    // And the last passage GROUP of a paired sitting.
    assert.match(end, /^afterQuestions=\{\s*isLastGroup \? \([\s\S]*\) : null\s*\}\s*\/>/);
    // Under the questions, not over them.
    assert.match(view, /<PaperQuestionCard[\s\S]*?\/>\s*\)\)\}\s*\{afterQuestions\}/);
  });

  test("the printed shape of the paper is stated once, as data", () => {
    // A 2017-2020 Reading Test is five passages, Writing and Language four,
    // Math one unit of 58 - which is also what SECTION_CLOCK encodes.
    assert.match(runner, /reading: 5/);
    assert.match(runner, /writing: 4/);
    assert.match(runner, /math: 1/);
  });

  test("the shortfall is said in words rather than left silent", () => {
    const at = end.indexOf("sectionPosition === sectionTotal && !chainCoversTest && (");
    assert.ok(at > -1, "the short chain is not handled");
    assert.match(end.slice(at, end.indexOf("</p>", at)), /could not be read from the source paper/);
  });

  test("every other passage ends with a way on", () => {
    // The right-hand slot: the next group, then the next passage, then the
    // paper's next subject.
    const right = bar.slice(bar.indexOf("justify-end"));
    assert.match(right, /\{!isLastGroup \? \(/);
    assert.match(right, /nextSection \? \(/);
    assert.match(right, /otherSubject && \(/);
  });

  test("the booklet's timing sentence is not printed on an untimed screen", () => {
    assert.match(runner, /clock=\{null\}/, "the strip has a clock now, so the sentence is worth a second look");
    assert.doesNotMatch(runner, /If you finish before time is called/);
    assert.doesNotMatch(runner, /Do not turn to any other section/);
  });
});

// ---------------------------------------------------------------------------
// FINDING 17 - every keystroke re-parsed every explanation on screen.
// ---------------------------------------------------------------------------

describe("typing a grid-in does not re-parse every explanation on screen", () => {
  test("the explanation parses once per question, not once per keystroke", () => {
    const at = view.indexOf("function PaperExplanation");
    assert.ok(at > -1, "PaperExplanation is gone or renamed");
    const body = view.slice(at, at + 900);
    assert.match(
      body,
      /useMemo\(\s*\(\)\s*=>\s*\n?\s*parseRationale\(/,
      "parseRationale ran in the render body: a Math section is ONE group of 58 cards, " +
        "so one character re-parsed every rationale already open"
    );
  });

  test("the question slots are not rebuilt on a keystroke", () => {
    // Two fresh Sets per question per render, 58 questions, once per character.
    // sprDrafts is not a dependency of any of them.
    assert.match(runner, /const slots = useMemo\(/);
    assert.match(runner, /questions=\{slots\}/);
  });
});
