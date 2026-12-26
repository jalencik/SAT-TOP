import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// Regression tests for the accessibility pass that ran before the broadcast
// to ~10,000 students. Source-text checks, comments stripped, for the same
// reason tests/seo.test.ts uses them: under the react-server condition this
// runner imposes, React has no createContext and every one of these modules
// is (or pulls in) a client component, so they cannot be imported here.
//
// Each block names the finding it guards. The point of pinning these in a
// test is that every one of them is invisible to a sighted mouse user - a
// missing aria-current, a focus move that silently stops happening, a
// decorative icon that starts announcing itself again - so nothing else in
// the build would ever notice a regression.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("A11Y-06: one app-wide focus ring", () => {
  const css = stripComments(read("src/app/globals.css"));

  test("a bare :focus-visible rule draws the blue outline for every control", () => {
    assert.match(
      css,
      /^:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-blue\)[^}]*outline-offset:\s*2px/m
    );
  });

  test("the figure-only ring is gone, so the two rules never double up", () => {
    assert.doesNotMatch(css, /\[data-figure-zoom\]:focus-visible/);
  });
});

describe("A11Y-04: the sidebar names the current page", () => {
  test("the active link carries aria-current=page, not only a color class", () => {
    const src = stripComments(read("src/components/app/Sidebar.tsx"));
    assert.match(src, /aria-current=\{active \? "page" : undefined\}/);
    // The profile link compares pathname inline rather than through
    // SidebarLink, so it needs its own.
    assert.match(src, /aria-current=\{pathname === "\/app\/profile" \? "page" : undefined\}/);
    // Settings used to be a second footer link with its own copy of this. It
    // is a NavItem now - it disappeared entirely when the rail collapsed - so
    // it inherits the shared aria-current asserted above, which is the better
    // mechanism. Pinned here so moving it back to a hand-rolled link without
    // aria-current fails.
    assert.match(
      src,
      /\{ label: "Settings", href: "\/app\/settings", icon: SettingsIcon \}/,
      "Settings must go through NavItem, which supplies aria-current",
    );
  });
});

describe("A11Y-01: the mock exam announces and focuses each new question", () => {
  const src = stripComments(read("src/components/mock/ExamScreen.tsx"));

  test("the live branch has a visually-hidden h1 reading Question N of M", () => {
    // The review list flips the same h1 to its own title, hence the loose middle.
    assert.match(
      src,
      /<h1 className="sr-only">[\s\S]{0,120}?t\("Question \{n\} of \{total\}", \{ n: index \+ 1, total: questions\.length \}\)[\s\S]{0,20}?<\/h1>/
    );
  });

  test("the surface is a programmatic focus target (tabIndex -1, not a tab stop)", () => {
    assert.match(src, /ref=\{containerRef\}[^>]*tabIndex=\{-1\}/);
  });

  test("focus moves on a question change, skipping the first render, never under an overlay", () => {
    // Mirrors QuestionScreen's focusedQuestionRef pattern.
    assert.match(src, /const focusedQuestionRef = useRef<string \| null>\(null\)/);
    assert.match(src, /if \(focusedQuestionRef\.current === null\) \{\s*focusedQuestionRef\.current = id;\s*return;/);
    // Every overlay the screen can show must hold the focus move back.
    const effect = src.slice(src.indexOf("const focusedQuestionRef"), src.indexOf("containerRef.current?.focus()"));
    for (const flag of ["navOpen", "calculatorOpen", "referenceOpen", "strikeWarningVisible", "leavePrompt", "bugOpen", "terminated"]) {
      assert.match(effect, new RegExp(`\\b${flag}\\b`), `focus effect does not check ${flag}`);
    }
  });
});

describe("A11Y-07: the three ungated transitions honor prefers-reduced-motion", () => {
  test("globals.css turns the flip, the sidebar width and the score bars off under reduced motion", () => {
    const css = stripComments(read("src/app/globals.css"));
    // One rule under the existing media-query pattern, keyed on the Tailwind
    // utilities those three sites use, so a fourth site using the same
    // utility is covered the day it appears.
    const block = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[^{}]*\.transition-transform[\s\S]*?\}\s*\}/);
    assert.ok(block, "no reduced-motion block covering .transition-transform");
    assert.match(block[0], /\.transition-\\\[width\\\]/);
    assert.match(block[0], /\.transition-opacity/);
    assert.match(block[0], /transition:\s*none/);
  });

  test("the flashcard still swaps sides when the transition is removed (transform stays inline)", () => {
    const src = stripComments(read("src/components/vocabulary/FlashcardSession.tsx"));
    assert.match(src, /transform: flipped \? "rotateY\(180deg\)" : undefined/);
    assert.match(src, /transition-transform/);
  });
});

describe("A11Y-08: opening a tool panel moves focus into it, without a trap", () => {
  const src = stripComments(read("src/components/practice/FloatingPanel.tsx"));

  test("the panel is a focus target and focuses itself when it appears", () => {
    assert.match(src, /role="dialog"[\s\S]*?tabIndex=\{-1\}/);
    assert.match(src, /panelRef\.current\?\.focus\(\)/);
  });

  test("it is non-modal: no aria-modal, no Tab cycling", () => {
    assert.doesNotMatch(src, /aria-modal/);
    assert.doesNotMatch(src, /key === "Tab"/);
  });
});

describe("A11Y-10: past-paper choice inputs have real labels", () => {
  test("each choice label and choice HTML input is paired with a label htmlFor", () => {
    const src = stripComments(read("src/components/admin/PastPaperEditor.tsx"));
    const scope = String.raw`\$\{question\?\.id \?\? "new"\}-\$\{i\}`;
    for (const field of ["choice-label", "choice-html"]) {
      assert.match(src, new RegExp(`<label[^>]*className="sr-only"[^>]*htmlFor=\{\`${field}-${scope}\`\}`), `${field} has no label`);
      assert.match(src, new RegExp(`id=\{\`${field}-${scope}\`\}`), `${field} input has no matching id`);
    }
  });
});

describe("A11Y-05: shared icons are decorative unless named", () => {
  const src = stripComments(read("src/components/app/icons.tsx"));

  test("the shared base hides the svg when no title or aria-label is given", () => {
    assert.match(src, /aria-hidden=\{labelled \? undefined : true\}/);
    assert.match(src, /role=\{labelled \? "img" : "presentation"\}/);
    assert.match(src, /\{title && <title>\{title\}<\/title>\}/);
  });

  test("every exported icon goes through that base, none spreads onto a bare svg", () => {
    assert.doesNotMatch(src, /<svg \{\.\.\.base\} \{\.\.\.props\}>/);
    const exported = (src.match(/export function \w+Icon\(/g) ?? []).length;
    const routed = (src.match(/<Icon \{\.\.\.props\}>/g) ?? []).length;
    assert.ok(exported >= 25, `expected the icon set, found ${exported}`);
    assert.equal(routed, exported);
  });
});

describe("A11Y-02: student-typed text wraps instead of overflowing a 375px screen", () => {
  for (const [file, needle] of [
    ["src/components/support/MessageThread.tsx", /whitespace-pre-wrap break-words[^"]*"\>\{m\.body\}/],
    ["src/components/vocabulary/WordCard.tsx", /break-words[^"]*"\>\{word\.definition\}/],
    ["src/components/vocabulary/WordCard.tsx", /break-words[^"]*"\>&ldquo;\{word\.example\}/],
    ["src/components/vocabulary/FlashcardSession.tsx", /break-words[^"]*"\>\{word\.definition\}/],
    ["src/components/vocabulary/FlashcardSession.tsx", /break-words[^"]*"\>\{word\.example\}/],
    ["src/components/vocabulary/ActivateSession.tsx", /break-words[^"]*"\>\{card\.definition\}/],
    ["src/components/vocabulary/ActivateSession.tsx", /break-words[^"]*"\>\{card\.example\}/],
    ["src/components/practice/NotesPanel.tsx", /break-words/],
  ] as const) {
    test(`${file} wraps ${needle.source.slice(-24)}`, () => {
      assert.match(stripComments(read(file)), needle);
    });
  }
});

describe("ROLE-05: the admin overview guards itself before it reads", () => {
  test("notFound() for a student runs before Promise.all, so no staff query throws into the log", () => {
    const src = stripComments(read("src/app/app/admin/page.tsx"));
    const guard = src.indexOf("if (!isStaffRole(profile.role)) notFound();");
    const reads = src.indexOf("Promise.all(");
    assert.ok(guard !== -1, "no isStaffRole guard");
    assert.ok(reads !== -1, "no Promise.all");
    assert.ok(guard < reads, "guard must run before the data reads");
    assert.match(src, /import \{ notFound \} from "next\/navigation"/);
  });
});

// ---------------------------------------------------------------------------
// Round 2: the interaction pass, run before the invite goes out to the first
// ~300 students. Same source-text technique, and the same reason for it - none
// of these is visible to a sighted mouse user, so nothing else in the build
// would notice one of them being undone.
// ---------------------------------------------------------------------------

describe("A11Y-01 (round 2): the question navigator opener says what it opens", () => {
  const src = stripComments(read("src/components/practice/ExamActionBar.tsx"));

  test("its name carries the action, not just the position readout", () => {
    // positionLabel is a ReactNode the callers assemble, so the action is
    // added as hidden text inside the button rather than as an aria-label
    // that would have to re-state a number this component cannot read.
    assert.match(src, /<span className="sr-only">\{t\("Open the question navigator"\)\}<\/span>/);
  });

  test("it declares the dialog it opens, the way MobileBottomBar's More does", () => {
    assert.match(src, /aria-haspopup="dialog"/);
  });

  test("aria-expanded tracks a prop and is never asserted as a constant", () => {
    assert.match(src, /navigatorOpen\?: boolean;/);
    assert.match(src, /aria-expanded=\{navigatorOpen\}/);
  });
});

describe("A11Y-02 (round 2): the flashcard has one real control per action", () => {
  const src = stripComments(read("src/components/vocabulary/FlashcardSession.tsx"));

  test("no role=button wrapper around the two pronounce buttons", () => {
    assert.doesNotMatch(src, /role="button"/);
  });

  test("each face carries a real button that flips the card", () => {
    assert.match(src, /\{t\("Tap to flip"\)\}\s*<\/button>/);
    assert.match(src, /\{t\("Tap to flip back"\)\}\s*<\/button>/);
  });

  test("the face turned away is inert, so it is not a tab stop", () => {
    assert.match(src, /inert=\{flipped\}/);
    assert.match(src, /inert=\{!flipped\}/);
  });
});

describe("A11Y-03: highlighting a passage has a keyboard path", () => {
  const src = stripComments(read("src/components/practice/AnnotatableHtml.tsx"));

  test("a selection made with the keyboard opens the same toolbar a mouse one does", () => {
    assert.match(src, /document\.addEventListener\("keyup", onSelectionKeyUp\)/);
    assert.match(src, /SELECTION_KEYS/);
  });

  test("each highlight is exactly one tab stop, on its first fragment", () => {
    // A highlight spanning three paragraphs is three <mark>s sharing an id.
    assert.match(src, /drawn\[0\]\.setAttribute\("tabindex", "0"\)/);
  });

  test("no role or label is put on a mark - that would replace the passage words", () => {
    assert.doesNotMatch(src, /setAttribute\("role", "button"\)/);
    assert.doesNotMatch(src, /setAttribute\("aria-label"/);
  });

  test("Enter or Space on a focused highlight opens its toolbar", () => {
    assert.match(src, /onKeyDown=\{handleKeyDown\}/);
    assert.match(src, /event\.key !== "Enter" && event\.key !== " "/);
  });

  test("the instructions sit OUTSIDE the host - an extra text node moves every offset", () => {
    const instructions = src.indexOf('className="sr-only"');
    const host = src.indexOf("ref={hostRef}");
    assert.ok(instructions !== -1, "no sr-only instructions");
    assert.ok(host !== -1 && instructions < host, "instructions must precede the annotated host");
  });
});

describe("A11Y-05 (round 2): Community speaks, without narrating the room", () => {
  const src = stripComments(read("src/components/community/CommunityChat.tsx"));

  test("a polite atomic live region carries a COUNT, never the message bodies", () => {
    assert.match(src, /aria-live="polite"/);
    assert.match(src, /aria-atomic="true"/);
    assert.match(src, /t\("\{n\} new messages? in Community", \{ n: arrivedFromOthers \}\)/);
    assert.doesNotMatch(src, /aria-live="assertive"/);
  });

  test("a failed send is an alert, in a container that was already mounted", () => {
    assert.match(src, /role="alert"/);
    assert.match(src, /empty:hidden/);
    // The old conditional render is gone: a live region that appears at the
    // same instant it gains content is announced unreliably.
    assert.doesNotMatch(src, /\{errorMsg && <p/);
  });
});

describe("A11Y-06 (round 2): the two special right triangles are told apart", () => {
  const src = stripComments(read("src/components/practice/ReferenceSheet.tsx"));

  test("each row names its own angles", () => {
    assert.match(src, /\{t\("Special right triangle"\)\}<span className="sr-only">\{t\(", 30, 60 and 90 degrees"\)\}<\/span>/);
    assert.match(src, /\{t\("Special right triangle"\)\}<span className="sr-only">\{t\(", 45, 45 and 90 degrees"\)\}<\/span>/);
  });
});

describe("A11Y-07: collapsing the sidebar keeps the unread count", () => {
  const src = stripComments(read("src/components/app/Sidebar.tsx"));

  test("the count is sr-only text present at BOTH widths", () => {
    assert.match(src, /<span className="sr-only">\{item\.badge\} \{t\("unread"\)\}<\/span>/);
    // aria-label on a plain span has no role to attach to; the chip is hidden.
    assert.doesNotMatch(src, /aria-label=\{`\$\{item\.badge\} unread`\}/);
  });

  test("the label survives collapsing, so the link is not named by the count alone", () => {
    assert.match(src, /className=\{collapsed \? "sr-only" : "flex-1"\}>\{item\.label\}/);
  });
});

describe("A11Y-08: the app's navigation landmark is named", () => {
  test("the sidebar nav says which navigation it is", () => {
    assert.match(stripComments(read("src/components/app/Sidebar.tsx")), /aria-label=\{t\("Main"\)\}/);
  });
});

describe("A11Y-10 (round 3): the paper divider is a rule, not a control", () => {
  // THIS TEST USED TO ASSERT THE OPPOSITE, and was right to at the time: the
  // Past Papers separator was a 12px tab stop while the practice screen's
  // identical handle was already a 44px grab zone, which failed CLAUDE.md's
  // 44x44 minimum and made two screens behave differently under one finger.
  //
  // The owner then removed the premise: "that line in the middle should not be
  // draggable". A printed SAT does not let you resize the column, and that
  // 44px grab zone sat between the passage and the questions catching swipes
  // meant for the text underneath it. So the accessible-handle rule no longer
  // applies, because there is no handle. What must hold instead is that
  // nothing left behind pretends to be one.
  const paper = stripComments(read("src/components/practice/PaperSectionView.tsx"));

  test("nothing in the paper view is draggable or focusable as a separator", () => {
    assert.doesNotMatch(paper, /cursor-col-resize/, "no resize affordance may remain");
    assert.doesNotMatch(paper, /role="separator"/, "a plain rule is not a separator control");
    assert.doesNotMatch(paper, /onPointerDown/, "nothing here should start a drag");
  });

  test("the drag machinery is gone rather than merely hidden", () => {
    // A disabled handle that still ships its listeners is the same bug with a
    // longer fuse: the next person to restore the markup gets the behavior
    // back by accident.
    for (const gone of ["setPercent", "draggingRef", "pointermove", "setPointerCapture"]) {
      assert.ok(!paper.includes(gone), `${gone} should have been removed with the handle`);
    }
  });

  test("the split still has a width, it is just no longer movable", () => {
    assert.match(paper, /--paper-split/);
    assert.match(paper, /defaultSplitPercent/);
  });
});

describe("UI-07: the hero's proof figures announce their label once", () => {
  const src = stripComments(read("src/components/landing/Hero.tsx"));

  test("the label is the dt itself, not an sr-only dt plus a visible span", () => {
    assert.doesNotMatch(src, /<dt className="sr-only">/);
    assert.match(src, /<dt[^>]*>\{label\}<\/dt>/);
    // The value may count up to itself (CountUp, Dec 26); it is still the dd's only content.
    assert.match(src, /<dd[^>]*>\s*(?:\{value\}|<CountUp value=\{value\} \/>)\s*<\/dd>/);
    // Value above label visually, label first in the DOM order a dl needs.
    assert.match(src, /flex-col-reverse/);
  });
});

describe("OBS-08: the Errors filter is a real 44px control", () => {
  const src = stripComments(read("src/app/app/admin/errors/page.tsx"));

  test("the resolved-filter link meets the 44px minimum", () => {
    assert.match(src, /min-h-11/);
  });
});

// ---------------------------------------------------------------------------
// Third accessibility pass. Same source-text technique and the same reason for
// it (see the header): every module below is a client component and cannot be
// imported under this runner's react-server condition.
//
// Each of these pins a RULE, not a spelling. Where a check has to look at a
// literal it is a literal a student would notice going missing - an attribute
// a screen reader reads, a class that draws a focus ring, a breakpoint a
// 320px phone lands on - never an identifier that could be renamed without
// anything changing on screen.
// ---------------------------------------------------------------------------

describe("R6-01: the explanation panel is only a modal when it is an overlay", () => {
  const src = stripComments(read("src/components/practice/ExplanationPanel.tsx"));

  test("dialog behavior is gated on the panel actually covering the screen", () => {
    // The gate itself: useDialog's `open` must not be the raw `expanded`
    // prop, because from lg up the panel is docked BESIDE the question and
    // aria-modal would hide that question from assistive tech while the focus
    // trap stopped a keyboard student tabbing back to it.
    const call = src.slice(src.indexOf("useDialog({"), src.indexOf("labelledBy"));
    assert.doesNotMatch(call, /open:\s*expanded\s*,/, "useDialog is still opened by `expanded` alone");
    assert.match(call, /open:\s*isOverlay/);
    // And the gate has to know about the same breakpoint the layout uses: the
    // className switches to lg:static, so 64rem is where it stops being an
    // overlay. A different number here would make the two disagree.
    assert.match(src, /min-width:\s*64rem/);
    assert.match(src, /lg:static/);
  });

  test("the ARIA on the panel follows the same gate, not the prop", () => {
    assert.match(src, /\{\.\.\.\(isOverlay\s*\?\s*dialogProps/);
    // Docked, it is a landmark rather than a dialog.
    assert.match(src, /role:\s*"complementary"/);
  });

  test("the panel is named by its own title, and its cross says what it closes", () => {
    assert.match(src, /labelledBy:\s*"explanation-panel-title"/);
    assert.match(src, /<h2 id="explanation-panel-title"/);
    assert.match(src, /aria-label=\{t\("Close the explanation"\)\}/);
    assert.doesNotMatch(src, /aria-label="Close"/);
    assert.doesNotMatch(src, /aria-label=\{t\("Close"\)\}/);
  });

  test("the media query is read through a store, so hydration cannot disagree", () => {
    // FlashcardSession's idiom. An effect + setState would render the wrong
    // branch once on every load, which for a dialog means a real focus trap
    // for one frame.
    assert.match(src, /useSyncExternalStore\(/);
  });
});

describe("R6-02: the app chrome is inert for the length of a mock exam", () => {
  const shell = stripComments(read("src/components/app/AppShellClient.tsx"));
  const exam = stripComments(read("src/components/mock/ExamScreen.tsx"));

  test("the shell exports a lock and the exam holds it while it is mounted", () => {
    assert.match(shell, /export function lockAppChrome\(\)/);
    assert.match(exam, /lockAppChrome/);
    // Held for the whole mount, released on unmount - an effect returning the
    // releaser with no dependencies is the only shape that does that.
    assert.match(exam, /useEffect\(\(\)\s*=>\s*lockAppChrome\(\),\s*\[\]\)/);
  });

  test("all three pieces of chrome a student could Tab into are covered", () => {
    // The skip link is the first tab stop on the page, the sidebar holds
    // eleven destinations, the mobile bar holds five. Painting the exam over
    // them never took any of them out of the tab order.
    const inertUses = shell.match(/inert=\{chromeInert\}/g) ?? [];
    assert.equal(
      inertUses.length,
      3,
      "expected the skip link, the sidebar and the mobile bar to be inert"
    );
    for (const marker of ['href="#main"', "<Sidebar", "<MobileBottomBar"]) {
      assert.ok(shell.includes(marker), marker + " is no longer in the shell");
    }
  });

  test("the lock counts holders rather than flipping a boolean", () => {
    // Two overlapping holders (a remount during a resync) must not have the
    // first one out hand the sidebar back while an exam is still on screen.
    assert.match(shell, /chromeLockCount\s*\+=\s*1/);
    assert.match(shell, /Math\.max\(0,\s*chromeLockCount\s*-\s*1\)/);
  });
});

describe("R6-03: the list of questions is the dialog it claims to be", () => {
  // Practice, a book and the mock exam all open the same list.
  const screens = ["src/components/mock/ExamScreen.tsx", "src/components/practice/QuestionScreen.tsx"].map(
    (file) => [file, stripComments(read(file))] as const
  );
  const nav = stripComments(read("src/components/practice/QuestionNavigator.tsx"));
  const bar = stripComments(read("src/components/practice/ExamActionBar.tsx"));

  test("the opener announces a dialog, and the same press closes what it opened", () => {
    assert.match(bar, /aria-haspopup="dialog"/);
    for (const [file, src] of screens) {
      assert.match(src, /onOpenNavigator=\{\(\)\s*=>\s*setNavOpen\(\((\w+)\)\s*=>\s*!\1\)\}/, `${file} only opens it`);
      assert.match(src, /navigatorOpen=\{navOpen\}/, `${file} does not say whether it is open`);
      assert.match(src, /\{navOpen && \(\s*<QuestionNavigator\b/, `${file} opens some other list`);
    }
  });

  test("the panel has real dialog semantics and a name", () => {
    assert.match(nav, /useDialog\(\{/);
    assert.match(nav, /labelledBy:\s*"question-navigator-title"/);
    assert.match(nav, /<h2 id="question-navigator-title"/);
    assert.match(nav, /\{\.\.\.dialogProps\}/);
  });

  test("its close button says which of the screen's four crosses it is", () => {
    assert.doesNotMatch(nav, /aria-label="Close"/);
    assert.match(nav, /aria-label=\{t\("Close the question navigator"\)\}/);
  });
});

describe("R6-04: keyboard highlighting keeps focus after every action", () => {
  const src = stripComments(read("src/components/practice/AnnotatableHtml.tsx"));

  test("create, restyle and delete all ask for focus back", () => {
    // Five call sites minimum: applyColour and applyUnderline each ask twice
    // (existing vs new) and applyDelete once.
    const requests = src.match(/requestFocusBack\(/g) ?? [];
    assert.ok(requests.length >= 5, "only " + requests.length + " focus requests");
    for (const fn of ["applyColour", "applyUnderline", "applyDelete"]) {
      const body = src.slice(src.indexOf("function " + fn + "("));
      const end = body.indexOf("\n  }");
      assert.match(body.slice(0, end), /requestFocusBack\(/, fn + " drops focus");
    }
  });

  test("a restyled highlight is refocused by id, and everything else by the passage", () => {
    assert.match(src, /requestFocusBack\(popover\.annotation\.id\)/);
    assert.match(src, /requestFocusBack\(null\)/);
    // The passage has to be a script-focus target for the null case to work,
    // without becoming a tab stop of its own.
    assert.match(src, /ref=\{hostRef\}[\s\S]{0,800}?tabIndex=\{-1\}/);
  });

  test("focus is restored again AFTER the repaint that destroys the old node", () => {
    // The repaint rewrites innerHTML, so a restore that only ran at press
    // time would be undone a network round trip later.
    const repaint = src.slice(src.indexOf("host.innerHTML = html;"));
    assert.match(repaint.slice(0, 1200), /pendingFocusRef\.current/);
  });
});

describe("R6-05: the My Words difficulty filters have a visible focus ring", () => {
  const src = stripComments(read("src/app/app/vocabulary/my-words/page.tsx"));

  test("the label wears the ring for its sr-only checkbox", () => {
    // The real control is clipped to 1x1 by sr-only, so the app-wide
    // :focus-visible outline lands on a pixel nobody can see.
    assert.match(src, /className="sr-only"/);
    assert.match(src, /has-\[:focus-visible\]:outline-2/);
    assert.match(src, /has-\[:focus-visible\]:outline-blue/);
    assert.match(src, /has-\[:focus-visible\]:outline-offset-2/);
  });
});

describe("R6-06: no ARIA role promises a keyboard contract that is not there", () => {
  const menu = stripComments(read("src/components/practice/MoreMenu.tsx"));
  const annot = stripComments(read("src/components/practice/AnnotatableHtml.tsx"));

  test("the exam overflow menu is a labeled group of plain buttons", () => {
    for (const lie of ['role="menu"', 'role="menuitem"', 'aria-haspopup="menu"']) {
      assert.ok(!menu.includes(lie), lie + " still promises arrow-key navigation");
    }
    assert.match(menu, /role="group"/);
    assert.match(menu, /aria-label=\{t\("More options"\)\}/);
  });

  test("the highlight strip is a labeled group, not a toolbar", () => {
    // role="toolbar" means one tab stop and left/right arrows between the
    // controls. The arrows here belong to the text selection.
    assert.ok(!annot.includes('role="toolbar"'));
    assert.match(annot, /role="group"\s*\n?\s*aria-label=\{t\("Highlight this text"\)\}/);
    for (const lie of ['role="menuitem"', 'aria-haspopup="menu"']) {
      assert.ok(!annot.includes(lie), lie + " survives in the underline picker");
    }
  });

  test("both popups exist in the DOM while closed, so aria-controls resolves", () => {
    // An aria-controls pointing at a node that only exists while open is a
    // dangling id for the whole time the relationship matters.
    assert.match(menu, /hidden=\{!open\}/);
    assert.match(annot, /hidden=\{!underlineMenu\}/);
    assert.match(menu, /aria-controls=\{actionsId\}/);
    assert.match(annot, /aria-controls=\{underlineOptionsId\}/);
  });
});

describe("R5-04: the underline picker is clamped inside the passage", () => {
  const src = stripComments(read("src/components/practice/AnnotatableHtml.tsx"));

  test("it hangs from the trigger's right edge, not its left", () => {
    // The strip is already clamped to the passage's right edge by anchor(),
    // so a 160px dropdown opening rightwards from a trigger 157px along a
    // 301px strip ran off the screen at 375px.
    const picker = src.slice(src.indexOf("id={underlineOptionsId}"));
    assert.match(picker.slice(0, 500), /absolute top-full right-0/);
    assert.doesNotMatch(picker.slice(0, 500), /top-full left-0/);
  });
});

describe("R5-01 / R6-08 / R6-09: the public nav fits, is named, and can be left", () => {
  const src = stripComments(read("src/components/landing/LandingNav.tsx"));

  test("something in the bar can shrink, so no width can clip the hamburger", () => {
    // Every control on the right has a 44px floor and keeps shrink-0; the
    // wordmark is the one thing that gives way, and below its breakpoint it
    // is not drawn at all. Without a shrinkable item the overflow went to the
    // hamburger - the only navigation a phone gets.
    const logoStart = src.indexOf("aria-label={words.home}");
    const logo = src.slice(Math.max(0, logoStart - 300), logoStart + 600);
    assert.doesNotMatch(logo, /min-h-11 shrink-0 items-center gap-2\.5/);
    assert.match(logo, /min-w-0/);
    assert.match(src, /ml-auto flex shrink-0 items-center/);

    // THE BREAKPOINT IS NOT A FREE CHOICE, which is what the earlier version
    // of this test got wrong: it pinned the literal string min-[360px] and so
    // pinned the SHAPE of the code rather than the reason for it. That let a
    // real defect sit under a green test. Measured on the live site at 375px
    // on 2026-09-06, before the fix:
    //
    //     span clientWidth 76px, scrollWidth 80px  ->  rendered "SAT T..."
    //
    // The brand name was drawn clipped, with an ellipsis, on the first screen
    // of the product - because 360 was picked as "where 320 stops being the
    // constraint" and nobody checked the wordmark actually FITS above it.
    // It needs 80px and did not get 80px until 375.
    //
    // So the rule this test defends is: the wordmark may only be revealed at
    // a width where it genuinely fits. Raise the breakpoint freely; lowering
    // it below the measured floor brings the clipped brand back.
    const reveal = src.match(/hidden truncate[^"]*min-\[(\d+)px\]:block/);
    assert.ok(reveal, "the wordmark must stay hidden below a min-width breakpoint");
    assert.ok(
      Number(reveal[1]) >= 375,
      `the wordmark is revealed at ${reveal[1]}px but needs 375px to fit uncut - measured, not guessed`
    );

    // And the headroom that makes 375 true rather than lucky: the row gap and
    // the brand gap drop to 8px below sm, and the CTA to px-3. In a 375px row
    // with 20px at the sides that leaves 90px for a wordmark that needs 80.
    assert.match(src, /items-center gap-2 px-5 sm:gap-3/, "the header row must tighten below sm");
    assert.match(src, /px-3 text-sm font-semibold hover:brightness-110 sm:px-4/, "the CTA must give back 8px below sm");
  });

  test("where the wordmark is not drawn, the mark alone is still 44px wide", () => {
    // Below 375px the link holds nothing but a 28px mark.
    assert.match(logoLink(), /max-\[374px\]:px-2/);
    assert.match(logoLink(), /min-h-11/);
    function logoLink() {
      const end = src.indexOf("aria-label={words.home}");
      return src.slice(src.lastIndexOf("<Link", end), end);
    }
  });

  test("every public page gets a skip control that MOVES FOCUS to the content", () => {
    // Rendered in the bar all 32 public pages share, styled sr-only until
    // focused like the signed-in shell's.
    assert.match(src, /onClick=\{skipToContent\}[\s\S]{0,600}?\{words\.skip\}/);
    assert.match(src, /skip: "Skip to content"/);
    assert.match(src, /sr-only focus-visible:not-sr-only/);
    // The half that makes a skip control work rather than merely scroll: the
    // landmark has to be a focus target before focus is put on it.
    const jump = src.slice(src.indexOf("function skipToContent()"));
    assert.match(jump.slice(0, 500), /querySelector<HTMLElement>\("main"\)/);
    assert.match(jump.slice(0, 500), /setAttribute\("tabindex", "-1"\)/);
    assert.match(jump.slice(0, 500), /main\.focus\(\)/);
  });

  test("the nav landmarks are named and the sheet answers Escape", () => {
    assert.match(src, /<nav aria-label="Main"/);
    assert.match(src, /aria-label="Main menu"/);
    const escape = src.slice(src.indexOf('event.key !== "Escape"'));
    assert.match(escape.slice(0, 300), /menuButtonRef\.current\?\.focus\(\)/);
    assert.match(escape.slice(0, 300), /setMenuOpen\(false\)/);
  });

  test("the sheet is hidden rather than unmounted, so aria-controls resolves", () => {
    assert.match(src, /id="landing-menu"\s*\n?\s*hidden=\{!menuOpen\}/);
    assert.match(src, /aria-controls="landing-menu"/);
  });
});

describe("R5-02: the course title is a 44px tap target", () => {
  const src = stripComments(read("src/app/courses/page.tsx"));

  test("the title link is not a bare 24px line of text any more", () => {
    const link = src.slice(src.indexOf("href={`/courses/${course.id}`}"));
    assert.match(link.slice(0, 300), /min-h-11/);
  });
});

describe("R6-10: a new flashcard announces itself", () => {
  const src = stripComments(read("src/components/vocabulary/FlashcardSession.tsx"));

  test("the card counter is a live region carrying the word", () => {
    // Previous/Next swap the card's contents without moving focus, so nothing
    // reached a screen reader at all.
    assert.match(src, /role="status" aria-live="polite"/);
    const region = src.slice(src.indexOf('role="status"'));
    assert.match(region.slice(0, 400), /t\("Card \{n\} of \{total\}", \{ n: index \+ 1, total: words\.length \}\)/);
    assert.match(region.slice(0, 400), /sr-only">: \{word\.word\}/);
  });
});

// ---------------------------------------------------------------------------
// A FAILED SEND HAS TO BE HEARD, NOT JUST SEEN (2026-09-06).
//
// Four student-facing surfaces rendered their error paragraph for the FIRST
// time in the same paint that gave it content. Most screen readers do not
// announce that: a node appearing with text already in it is not a change to
// an existing region, it is new content nobody was asked to watch. So a
// student who cannot see the screen submitted a bug report, a support reply or
// a word edit, it failed, and nothing was ever said.
//
// role="alert" is announced even on first mount, which is exactly the
// difference. The same fix was already applied elsewhere in this app
// (CommunityChat, AddVocabWordModal, TargetScoreCard, PastPapersList,
// ExamCountdown); these four were missed.

describe("a failed send is announced, not only colored red", () => {
  const surfaces = [
    "src/components/app/BugReportModal.tsx",
    "src/components/app/ContactSupportPanel.tsx",
    "src/components/support/MessageThread.tsx",
    "src/components/vocabulary/WordCard.tsx",
  ];

  for (const file of surfaces) {
    test(`${file.split("/").pop()} announces its failure`, () => {
      const src = read(file);
      // Every red error paragraph in these files must carry the role. Counting
      // rather than spot-checking, because WordCard has two of them and the
      // second one was the easier to miss.
      const errorParagraphs = (src.match(/<p[^>]*className="[^"]*text-red[^"]*"/g) ?? []).length;
      const announced = (src.match(/<p\s+role="alert"/g) ?? []).length;
      assert.ok(
        announced >= errorParagraphs && announced > 0,
        `${file} has ${errorParagraphs} red error paragraph(s) and ${announced} announced`
      );
    });
  }
});

// ---------------------------------------------------------------------------
// WHY THE ANSWER CHOICES ARE NOT A RADIOGROUP, deliberately.
//
// A pre-launch audit proposed converting AnswerChoice from aria-pressed
// buttons to role="radiogroup" + role="radio", on the grounds that a screen
// reader "never hears 2 of 4". Checked against the markup, that is not what
// happens, and the change would have cost more than it bought:
//
//   * Position IS announced. The options are real <li> elements inside a real
//     <ul>, which is what conveys "list, 4 items" and each item's place in it.
//     role="radiogroup" on that <ul> would REPLACE list semantics, not add to
//     them.
//   * Selection IS announced, by aria-pressed, which this file's own comments
//     say was chosen deliberately.
//   * The outcome IS announced: "Correct" and "Incorrect" are real text nodes
//     inside the button, not color and not an aria-hidden icon.
//   * An eliminated option is a disabled button, which screen readers announce
//     as unavailable, and the cross-out control beside it carries its own
//     aria-label.
//
// And role="radio" sets an expectation this component does not meet: arrow
// keys moving within the group and a single tab stop. Declaring the role
// without the roving tabindex would leave a screen-reader user pressing arrows
// that do nothing - a worse experience than the one being replaced.
//
// This test pins what is actually there, so the proposal is not re-made from
// the same reasoning. If roving tabindex is ever implemented, change both.

describe("the answer choices keep list-and-toggle semantics on purpose", () => {
  const list = read("src/components/practice/AnswerChoiceList.tsx");
  const choice = read("src/components/practice/AnswerChoice.tsx");

  test("options are real list items in a real list", () => {
    assert.match(list, /<ul className="exam-choice-region/);
    assert.match(choice, /return \(\s*<li\b/);
    assert.doesNotMatch(list, /role="radiogroup"/);
  });

  test("selection state is on the control itself", () => {
    assert.match(choice, /aria-pressed=\{selected\}/);
  });

  test("the result is a word, never only a color", () => {
    assert.match(choice, /boxState === "correct" \? t\("Correct"\) : t\("Incorrect"\)/);
  });
});

// ---------------------------------------------------------------------------
// ONE PRODUCT, ONE MOUNTAIN (2026-09-07).
//
// SAT TOP had two different mountains, and the split ran down the middle of
// the product. MountainMark - the founder's own glyph, traced from
// LANDING-PAGE-SPEC.pdf - was on the landing nav, hero, footer, final CTA,
// the error and 404 frames, and every loading screen. A DIFFERENT shape
// (`m3 19 6.5-11L13 13l2-3 6 9H3Z` plus a filled circle) was on sign-in,
// sign-up, the app sidebar of every signed-in page, the mock exam screen and
// the practice top bar.
//
// So a student saw the real mark before signing in, and a different mountain
// for the entire time they were actually using the product - including on both
// exam screens. The fix was not a redesign: the wrong shape was replaced by
// the right one, unchanged.

describe("the SAT TOP mark is one shape, everywhere", () => {
  const CANONICAL = 'd="M4 19 9.4 6l3.1 6.1L16 8.4 20 19Z"';
  const mark = read("src/components/landing/MountainMark.tsx");
  const icons = read("src/components/app/icons.tsx");

  test("MountainMark still carries the founder's silhouette", () => {
    // Tall left peak (9.4,6) -> inward notch (12.5,12.1) -> shorter right peak
    // (16,8.4) -> flat base. If this line ever changes, the brand changed.
    assert.ok(mark.includes(CANONICAL), "the canonical path must not be reinterpreted");
    assert.match(mark, /fill="none"/, "the center is hollow - it is an outline, not a solid");
  });

  test("MountainIcon renders the same silhouette, not a second one", () => {
    const fn = icons.slice(icons.indexOf("export function MountainIcon"));
    assert.ok(fn.slice(0, 900).includes(CANONICAL), "the app chrome must use the real mark");
  });

  test("the old divergent mountain is gone entirely", () => {
    // Comment-stripped: the comment above MountainIcon quotes the old path
    // verbatim to explain what was replaced, so a raw-source check fails on
    // the explanation rather than on the thing it explains.
    const code = stripComments(icons);
    assert.doesNotMatch(code, /m3 19 6\.5-11L13 13l2-3 6 9H3Z/, "the second shape must not come back");
    // The little filled circle belonged to that other mark and to nothing else.
    const fn = code.slice(code.indexOf("export function MountainIcon"));
    assert.doesNotMatch(fn.slice(0, 400), /<circle/);
  });
});

describe("a tap is answered in the first frame, not after a blank pause", () => {
  // THIS USED TO PIN THE OPPOSITE: the loader held itself invisible for 300ms,
  // on the reasoning that "most /app routes resolve in a few hundred
  // milliseconds" and a mark shown briefly would read as a glitch. Measured on
  // 2026-09-30 that premise was false - a dynamic /app page takes 0.50-0.58s
  // median on desktop broadband before any mobile latency - so on the phones
  // this audience uses, nearly every tap showed a blank screen, then the logo,
  // then the page. The owner: "it's not smooth enough when you're tapping the
  // buttons". The loader now shows in the first painted frame.
  const css = read("src/app/globals.css");
  const loader = read("src/components/app/LoadingMountain.tsx");
  const block = css.slice(css.indexOf(".animate-loader-appear {"));

  test("the branded loader has no invisible delay before it shows", () => {
    assert.match(loader, /animate-loader-appear/);
    const rule = block.slice(0, block.indexOf("}"));
    assert.doesNotMatch(rule, /\d+ms\s+ease[\w-]*\s+\d+ms/, "a delay came back after the duration");
    const duration = Number((rule.match(/loader-appear (\d+)ms/) ?? [])[1]);
    assert.ok(duration > 0 && duration <= 120, `the fade is ${duration}ms; it should be at most 120ms`);
    // The fade starts from a visible opacity, never from nothing.
    const keyframes = css.slice(css.indexOf("@keyframes loader-appear"));
    assert.doesNotMatch(keyframes.slice(0, 120), /from \{\s*opacity: 0;/);
  });

  test("reduced motion shows the loader at full opacity with no fade", () => {
    assert.match(block.slice(0, 500), /prefers-reduced-motion: reduce/);
    assert.match(block.slice(0, 500), /\.animate-loader-appear \{\s*animation: none;/);
  });
});

// CONTRAST, COMPUTED RATHER THAN EYEBALLED.
//
// The text tokens themselves are readable on every ground they stand on. What
// broke was dimming a whole card with opacity to mean "no matches": opacity
// multiplies every descendant, so the text inside went with it. At 50% the two
// quieter text tokens fall under 4.5:1 in every set of colors on the site.
//
// On the Question Bank filter screen that meant every topic with no matching
// questions faded to near-invisible gray-on-gray - including the row that
// says "0 matches", which is the one thing the student needs to read there.
describe("dimming never takes text below AA", () => {
  // Read out of globals.css, so a color that is changed there is measured here.
  const css = stripComments(read("src/app/globals.css")).split("\r\n").join("\n");
  function tokensOf(selector: string): Record<string, string> {
    const at = css.indexOf(`${selector} {`);
    assert.notEqual(at, -1, `globals.css has no "${selector}" set`);
    const body = css.slice(at, css.indexOf("\n}", at));
    const stated = [...body.matchAll(/--color-([\w-]+):\s*(?:(#[0-9a-f]{6})|var\(--color-([\w-]+)\))\s*;/gi)];
    // The books' ink is named once, in @theme, and pointed at from their set.
    return Object.fromEntries(stated.map((m) => [m[1], m[2] ?? tokensOf("@theme")[m[3]]]));
  }
  const SETS = {
    navy: tokensOf("@theme"),
    "a bar or a dark page": tokensOf('\n:root[data-page="dark"] [data-paper="page"]'),
    sky: tokensOf(':root[data-theme="light"]'),
    "the white page": tokensOf(':root:not([data-page="dark"]) [data-paper="page"]'),
    "a book": tokensOf('\n[data-paper="book"] [data-bar]'),
  };

  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance = (hex: string) => {
    const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
    return 0.2126 * channel(n(1)) + 0.7152 * channel(n(3)) + 0.0722 * channel(n(5));
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const over = (fg: string, bg: string, alpha: number) => {
    const n = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
    const mix = (i: number) => Math.round(n(fg, i) * alpha + n(bg, i) * (1 - alpha));
    return `#${[1, 3, 5].map((i) => mix(i).toString(16).padStart(2, "0")).join("")}`;
  };

  test("the body-text tokens pass AA on the page and on a card, in every set of colors", () => {
    for (const [set, tokens] of Object.entries(SETS)) {
      for (const bg of ["canvas", "surface"]) {
        for (const fg of ["text", "text-2", "text-3"]) {
          assert.ok(tokens[fg] && tokens[bg], `${set} does not state ${fg} or ${bg}`);
          const r = contrast(tokens[fg], tokens[bg]);
          assert.ok(r >= 4.5, `${fg} on ${bg} of ${set} is ${r.toFixed(2)}:1, below 4.5:1`);
        }
      }
    }
  });

  test("opacity-50 over the secondary tokens would fail, which is why it is not used on text", () => {
    // This is the arithmetic that makes the rule below non-negotiable rather
    // than a matter of taste.
    for (const [set, tokens] of Object.entries(SETS)) {
      for (const fg of ["text-2", "text-3"]) {
        const r = contrast(over(tokens[fg], tokens.surface, 0.5), tokens.surface);
        assert.ok(r < 4.5, `${fg} of ${set} at half strength is ${r.toFixed(2)}:1`);
      }
    }
  });

  test("the filter tree signals 'no matches' without dimming its text", () => {
    const tree = read("src/components/practice/FilterTree.tsx");
    // A disabled control may still use opacity - it is not readable content
    // and its state is exposed to assistive tech separately.
    assert.match(tree, /domainEmpty\s*\?/, "an empty topic no longer looks any different");
    assert.match(tree, /skillEmpty\s*\?/, "an empty skill no longer looks any different");
    const contentDimming = tree.match(/(domainEmpty|skillEmpty)\s*\?\s*"[^"]*opacity-[^"]*"/g) ?? [];
    assert.deepEqual(
      contentDimming,
      [],
      "an empty row is dimmed with opacity, which drops its own '0 matches' text below AA",
    );
  });
});

// FOCUS MODE PAINTS OVER THE APP; IT MUST ALSO TAKE IT OUT OF THE TAB ORDER.
//
// Practice always covers the screen, and a past paper does while it is in paper
// mode: `fixed inset-0` over the sidebar, the nav and the mobile bottom bar.
// Covering is a
// visual fact only: every one of those links stayed focusable and stayed in
// the accessibility tree. A student sitting a past paper with a keyboard
// pressed Tab and the first stop was "Skip to content", then every sidebar
// link - none of them visible, so focus vanished off screen with no way to
// tell where it had gone.
//
// lockAppChrome() takes the menu away for real. Each screen holds it for exactly
// as long as it covers the app: practice until its summary, a past paper while
// useFocusMode is active.
describe("a screen that covers the app chrome makes it inert, not merely hidden", () => {
  const hook = read("src/components/practice/useFocusMode.ts");

  test("the hook holds the chrome lock while it is active", () => {
    assert.match(
      hook,
      /lockAppChrome/,
      "focus mode covers the nav but leaves it tabbable and in the accessibility tree",
    );
    // Held only while active, and released on exit - not for the life of the
    // component, which would leave the sidebar inert on an ordinary screen.
    assert.match(
      hook,
      /if \(!active\) return;\s*return lockAppChrome\(\);\s*\}, \[active\]\)/,
      "the lock must be conditional on active",
    );
  });

  test("a past paper gets the lock from the hook, for paper mode only", () => {
    // A lock of its own would keep the menu dead after "Exit paper mode", when
    // the paper stands inside the app again.
    const paper = stripComments(read("src/components/practice/PastPaperRunner.tsx"));
    assert.match(paper, /useFocusMode\(containerRef/);
    assert.match(paper, /focus\.active \? "fixed inset-0/, "paper mode no longer covers the screen");
    assert.doesNotMatch(paper, /lockAppChrome/, "the runner should inherit the lock from useFocusMode");
  });

  test("practice covers the screen from its first frame, so it holds a lock of its own until the summary", () => {
    const screen = stripComments(read("src/components/practice/QuestionScreen.tsx"));
    assert.match(screen, /ref=\{containerRef\}[\s\S]{0,300}?className="[^"]*\bfixed inset-0\b/);
    // The summary stands inside the app, so finishing gives the menu back.
    assert.match(
      screen,
      /useEffect\(\(\) => \{\s*if \(finished\) return;\s*return lockAppChrome\(\);\s*\}, \[finished\]\)/,
      "the menu under a practice question can be reached with Tab"
    );
  });

  test("a finished mock question covers the screen too, and holds the lock while it is open", () => {
    const review = stripComments(read("src/components/mock/MockReviewQuestion.tsx"));
    assert.match(review, /useEffect\(\(\)\s*=>\s*lockAppChrome\(\),\s*\[\]\)/);
  });
});

// THREE SCREENS THAT MISLED OR STRANDED A STUDENT, from the launch audit.
describe("no destination is reachable only from an expanded sidebar", () => {
  const sidebar = read("src/components/app/Sidebar.tsx");

  test("Settings is a nav row, not a footer icon that disappears when collapsed", () => {
    // Collapsing the rail removed the only /app/settings link at >=768px -
    // the mobile bottom bar's copy is md:hidden - and the collapse preference
    // persists in localStorage, so it stayed gone. The figure-theme control
    // has no other door.
    assert.match(
      sidebar,
      /\{ label: "Settings", href: "\/app\/settings", icon: SettingsIcon \}/,
      "Settings must be a NavItem so it survives the collapsed rail",
    );
    assert.doesNotMatch(
      sidebar,
      /\{!collapsed && \(\s*<Link\s+href="\/app\/settings"/,
      "the footer link is back, and it vanishes when the rail collapses",
    );
  });
});

describe("an empty filter result is not reported as an empty library", () => {
  const page = read("src/app/app/vocabulary/my-words/page.tsx");

  test("the empty state accounts for the difficulty chips, not just search", () => {
    // listWords treats an ungraded word as "unrated", and a word has no
    // rating until it is graded in Flashcards - so on a student's first visit
    // after saving words, three of the four chips match nothing. The screen
    // said "No words saved yet" directly under "25 words saved".
    assert.match(
      page,
      /\{q \|\| selected\.length > 0 \?/,
      "the empty state still branches on the search box alone",
    );
  });
});

describe("a practice sitting is capped", () => {
  const page = read("src/app/app/practice/page.tsx");

  test("Mistakes and Saved hand over one sitting, not the whole backlog", () => {
    // 200 mistakes in one go is a set nobody finishes, and a question list with
    // 200 tiles. The Question Bank's own practice route already caps this.
    assert.match(page, /const SESSION_SIZE = \d+;/);
    // The slice moved to the least-recently-practiced end so the sitting
    // rotates - see the dedicated test in practice-page.test.ts. What this one
    // guards is only that a cap exists at all.
    assert.match(page, /\.slice\(start, start \+ SESSION_SIZE\)/);
    // initialIndex is relative to the slice; not re-basing opens the wrong
    // question.
    assert.match(page, /initialIndex=\{0\}/, "the index must be re-based to the slice");
  });
});

describe("motion and paging invariants", () => {
  test("the endless animations stop under prefers-reduced-motion", () => {
    // Two of them never end by themselves. animate-spin (Tailwind's own) sits
    // on the mock exam's submitting screen, where a student is most likely to
    // be staring at it and least able to leave. animate-mountain-fill is the
    // loading screen.
    const css = stripComments(read("src/app/globals.css")).split("\r\n").join("\n");
    const gates = css
      .split("@media (prefers-reduced-motion: reduce) {")
      .slice(1)
      .map((rest) => rest.slice(0, rest.indexOf("\n}")));
    for (const name of ["animate-spin", "animate-mountain-fill"]) {
      assert.ok(
        gates.some((gate) => new RegExp(`\\.${name}\\b[^{}]*\\{[^}]*animation:\\s*none`).test(gate)),
        `${name} is not gated`
      );
    }
  });

  test("the past-paper result count is paged, not silently truncated at 1000 rows", () => {
    // PostgREST caps an unbounded select at 1,000 rows with no error. The
    // failure here is not slowness - it is a WRONG NUMBER printed as fact on
    // the card that tells a student how they did.
    //
    // This used to guard readPaperScoreAverages, the mean of the composite
    // scores students typed in by hand. The owner deleted that whole idea -
    // "students should not add their scores themselves, rather, it should
    // calculate automatically" - so the read this guards is now the one that
    // counts their actual answers, which grows far faster than the score table
    // ever would have. Same cap, same silence, higher stakes.
    const lib = read("src/lib/past-papers.ts");
    const fn = lib.slice(lib.indexOf("async function readMyPastPaperResults"));
    const body = fn.slice(0, fn.indexOf("\n}"));
    assert.match(body, /fetchAllRows</, "the result read is unpaged");
    assert.match(body, /\.order\("id"\)/, "a paged read needs a unique tiebreak");
  });
});

describe("ARIA that promises nothing it cannot keep", () => {
  test("the answer-choice toggles are a group, not a tablist with no panels", () => {
    // They declared role="tablist"/role="tab" with aria-selected but controlled
    // no tabpanel, had no aria-controls, no roving tabindex and no arrow-key
    // handler. A screen reader announced "tab, 1 of 4, selected" and Left/Right
    // did nothing. aria-pressed on plain buttons is what FilterTree already
    // uses for this exact shape.
    const src = stripComments(read("src/components/practice/OfficialExplanation.tsx"));
    const at = src.indexOf('aria-label={t("Answer choices")}');
    assert.notEqual(at, -1, "the choice buttons have no group name");
    const scope = src.slice(at, src.indexOf("</button>", at));
    assert.doesNotMatch(scope, /role="tab"/, "the choice buttons still claim to be tabs");
    assert.doesNotMatch(scope, /aria-selected/, "aria-selected belongs to a real tab");
    assert.match(scope, /aria-pressed=\{isOn\}/);
    assert.match(src, /role="group"\s*\n\s*aria-label=\{t\("Answer choices"\)\}/);
  });

  test("every full-screen exam state has a heading", () => {
    // The results, submitting and ejection screens once had no h1 at all, so a
    // screen-reader user landing on them had nothing to orient by.
    const src = stripComments(read("src/components/mock/ExamScreen.tsx"));
    for (const title of ["Submitting your answers", "Module ended - focus mode", "This mock is being updated"]) {
      assert.ok(src.includes(`>{t("${title}")}</h1>`), `"${title}" is not a heading`);
    }
    // The results hand their title to the header they share with practice.
    const header = src.slice(src.indexOf("<ResultHeader"), src.indexOf("</ResultHeader>"));
    assert.match(header, /title=\{[^}]*t\("Attempt ended early"\)[^}]*t\("Exam complete"\)[^}]*\}/);
    assert.match(
      stripComments(read("src/components/climb/ResultHeader.tsx")),
      /<h1\b[^>]*>\{title\}<\/h1>/,
      "the title of the results is not a heading"
    );
    // And every other whole screen: each one is drawn in a Shell. Only the
    // "Loading" line has none, and that one is a status.
    const shells = src.split("<Shell>").slice(1).map((rest) => rest.slice(0, rest.indexOf("</Shell>")));
    assert.ok(shells.length >= 6, `expected the exam's whole screens, found ${shells.length}`);
    for (const shell of shells) {
      assert.match(
        shell,
        /<h1\b|<ResultHeader\b|role="status">\s*\{t\("Loading/,
        `a screen with no heading: ${shell.slice(0, 200)}`
      );
    }
  });
});

describe("async results announce themselves", () => {
  test("Vocabulary Activate announces the card change", () => {
    // The counter is the only thing on screen that says a new card arrived.
    // FlashcardSession, its sibling in the same feature, already does this.
    const src = read("src/components/vocabulary/ActivateSession.tsx");
    assert.match(src, /role="status" aria-live="polite"[\s\S]{0,80}t\("Card \{n\} of \{total\}", \{ n: index \+ 1/);
  });

  test("a graded course quiz announces its score", () => {
    const src = read("src/components/app/CourseQuiz.tsx");
    const block = src.slice(src.indexOf("{result && ("), src.indexOf("{result && (") + 400);
    assert.match(block, /role="status"/);
    assert.match(block, /aria-live="polite"/);
  });
});

describe("the landing Score report is a valid definition list", () => {
  // Lighthouse (mobile, 2026-10-01) failed sattop.uz on `definition-list` and
  // `dlitem`: each SectionBar wrapped its dt/dd pair in an inner div and put
  // the bar and the "scale" note beside it, so a screen reader met a dl whose
  // groups held div and p children and dt/dd items with no dl parent. HTML
  // allows exactly one wrapper per group, holding ONLY dt and dd.
  const src = stripComments(read("src/components/landing/ScoreExplorer.tsx"));
  const body = src.slice(src.indexOf("function SectionBar"));

  // The direct children of the element that opens the returned JSX, by tag
  // name. Good enough for this component: no self-closing tags in the group's
  // own children, and the scan tracks depth so nested markup is skipped.
  function directChildTags(jsx: string): string[] {
    const start = jsx.indexOf("return (");
    const tags = [...jsx.slice(start).matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)];
    const children: string[] = [];
    let depth = 0;
    for (const [, closing, name, selfClosing] of tags) {
      if (closing) {
        depth -= 1;
        if (depth === 0) break;
        continue;
      }
      if (depth === 1) children.push(name);
      if (!selfClosing) depth += 1;
    }
    return children;
  }

  test("each group holds only dt and dd", () => {
    const children = directChildTags(body);
    assert.ok(children.length > 0, "found no children - the scan is broken");
    for (const tag of children) {
      assert.ok(tag === "dt" || tag === "dd", `group child <${tag}> is not allowed in a dl`);
    }
    assert.ok(children.includes("dt") && children.includes("dd"));
  });
});

// T2: the page-not-found screen had no <main>, and 35 signed-in pages shared
// one name in the browser tab, which is also what a screen reader says first.
describe("every page has one <main> and a name of its own", () => {
  const appDir = path.join(ROOT, "src/app");
  const source = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
  const pages = (readdirSync(appDir, { recursive: true }) as string[])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /(^|\/)page\.tsx$/.test(file));

  test("a screen that replaces the whole page brings its own <main>", () => {
    // Outside the app nothing around them has one. Inside it the frame does,
    // so there the same picture stays a <div>.
    assert.match(source("src/components/climb/OffPath.tsx"), /const Frame = full \? "main" : "div";/);
    for (const whole of ["src/app/not-found.tsx", "src/app/error.tsx"]) assert.match(source(whole), /<OffPath\s+full\b/, whole);
    for (const inside of ["src/app/app/not-found.tsx", "src/app/app/error.tsx"]) {
      assert.doesNotMatch(source(inside), /<OffPath\s+full\b|<main/, inside);
    }
    assert.equal((source("src/app/global-error.tsx").match(/<main[\s>]/g) ?? []).length, 1);
  });

  test("every page names itself in the browser tab", () => {
    assert.ok(pages.length > 50, "the pages were not found");
    const nameless = pages.filter((file) => {
      const src = source(`src/app/${file}`);
      if (/export (const metadata\b|(async )?function generateMetadata\b)/.test(src)) return false;
      // A page that only sends the visitor on is never in a tab.
      return /return[\s(]*</.test(src);
    });
    assert.deepEqual(nameless, []);
  });

  test("and no two pages of the student's menu share a name", () => {
    const names = pages
      .filter((file) => /^app\/(?!admin)[^[]*page\.tsx$/.test(file))
      // The name is either written out or, on a translated page, the English
      // line handed to t() inside generateMetadata - the same name in English.
      .map((file) => {
        const m =
          /export const metadata(?:: Metadata)? = \{\s*title: "([^"]+)"|export async function generateMetadata\([^)]*\)[^{]*\{[\s\S]*?title: t\("([^"]+)"/.exec(
            source(`src/app/${file}`)
          );
        return m?.[1] ?? m?.[2];
      })
      .filter((name) => name !== undefined);
    assert.ok(names.length >= 17, `only ${names.length} names`);
    assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
  });
});
