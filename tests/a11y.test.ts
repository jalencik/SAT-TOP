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
