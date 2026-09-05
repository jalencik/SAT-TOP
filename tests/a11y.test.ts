import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  test("the active link carries aria-current=page, not only a colour class", () => {
    const src = stripComments(read("src/components/app/Sidebar.tsx"));
    assert.match(src, /aria-current=\{active \? "page" : undefined\}/);
    // The two footer links compare pathname inline rather than through
    // SidebarLink, so they need their own.
    assert.match(src, /aria-current=\{pathname === "\/app\/profile" \? "page" : undefined\}/);
    assert.match(src, /aria-current=\{pathname === "\/app\/settings" \? "page" : undefined\}/);
  });
});

describe("A11Y-01: the mock exam announces and focuses each new question", () => {
  const src = stripComments(read("src/components/mock/ExamScreen.tsx"));

  test("the live branch has a visually-hidden h1 reading Question N of M", () => {
    // The review list flips the same h1 to its own title, hence the loose middle.
    assert.match(src, /<h1 className="sr-only">[\s\S]{0,120}?Question \{index \+ 1\} of \{questions\.length\}[\s\S]{0,20}?<\/h1>/);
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

describe("A11Y-07: the three ungated transitions honour prefers-reduced-motion", () => {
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
    assert.match(src, /<span className="sr-only">Open the question navigator<\/span>/);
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
    assert.match(src, /Tap to flip\s*<\/button>/);
    assert.match(src, /Tap to flip back\s*<\/button>/);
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
    assert.match(src, /new message\$\{/);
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
    assert.match(src, /Special right triangle<span className="sr-only">, 30, 60 and 90 degrees<\/span>/);
    assert.match(src, /Special right triangle<span className="sr-only">, 45, 45 and 90 degrees<\/span>/);
  });
});

describe("A11Y-07: collapsing the sidebar keeps the unread count", () => {
  const src = stripComments(read("src/components/app/Sidebar.tsx"));

  test("the count is sr-only text present at BOTH widths", () => {
    assert.match(src, /<span className="sr-only">\{item\.badge\} unread<\/span>/);
    // aria-label on a plain span has no role to attach to; the chip is hidden.
    assert.doesNotMatch(src, /aria-label=\{`\$\{item\.badge\} unread`\}/);
  });

  test("the label survives collapsing, so the link is not named by the count alone", () => {
    assert.match(src, /className=\{collapsed \? "sr-only" : "flex-1"\}>\{item\.label\}/);
  });
});

describe("A11Y-08: the app's navigation landmark is named", () => {
  test("the sidebar nav says which navigation it is", () => {
    assert.match(stripComments(read("src/components/app/Sidebar.tsx")), /aria-label="Main"/);
  });
});

describe("A11Y-10 (round 2): both split dividers are the same control", () => {
  const paper = stripComments(read("src/components/practice/PaperSectionView.tsx"));

  test("the Past Papers handle is the 44px grab zone the practice one already is", () => {
    assert.match(paper, /w-11 shrink-0 cursor-col-resize touch-none select-none/);
    assert.doesNotMatch(paper, /w-3 shrink-0 cursor-col-resize/);
  });

  test("Home resets it, and its arrow keys do not leak to the screen behind it", () => {
    assert.match(paper, /event\.key !== "Home"\) return;/);
    assert.match(paper, /setPercent\(defaultSplitPercent\)/);
    assert.match(paper, /event\.stopPropagation\(\)/);
  });
});

describe("UI-07: the hero's proof figures announce their label once", () => {
  const src = stripComments(read("src/components/landing/Hero.tsx"));

  test("the label is the dt itself, not an sr-only dt plus a visible span", () => {
    assert.doesNotMatch(src, /<dt className="sr-only">/);
    assert.match(src, /<dt[^>]*>\{label\}<\/dt>/);
    assert.match(src, /<dd[^>]*>\{value\}<\/dd>/);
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
