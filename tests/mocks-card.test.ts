import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// SCOPED TO THE CARD, NOT THE PAGE.
//
// Both assertions below used to run against the whole file, and both were
// satisfied by markup that is not the card at all: `border-divider bg-surface
// rounded-[2px]` by the empty-state div, and the heading-font rule by the page
// <h1>. Proven vacuous by mutation - stripping the <li> of its border, surface
// and radius entirely, and rewriting the card title to 12px grey, both left
// the suite fully green. The card box IS the change; nothing was pinning it.
function cardBlock(): string {
  const src = source();
  const start = src.indexOf("<li");
  const end = src.indexOf("</li>", start);
  if (start < 0 || end < 0) throw new Error("card <li> not found - the card format is gone");
  return src.slice(start, end);
}

// THE MOCKS SCREEN HAD NO BRAND ON IT, AND FIVE YELLOWS.
//
// Two defects, one screen, and they are the same defect twice:
//
//   1. Each card's eyebrow was a generic stopwatch glyph. The owner: "for both
//      mocks and question banks you are gonna make sure that small yellow
//      mountain icon is gonna stay there to show that it is our brand". The
//      mountain is on the sidebar, the sign-in page, the exam top bar and the
//      loading screen - and was absent from the one list a student opens
//      before sitting a 2h14m exam.
//
//   2. The yellow that should have been carrying the brand was spent on the
//      status line instead. "Start the mock" rendered in text-yellow on every
//      mock the student had not opened, so a fresh account saw five yellow
//      lines. CLAUDE.md: "Yellow appears at most twice per screen."
//
// A page module cannot be imported under `node --conditions=react-server`, so
// these read the SOURCE, the same way tests/copy.test.ts and tests/seo.test.ts
// do. That is a real limit, not a shortcut: what follows can prove which
// classes and which identifiers are in the file, and cannot prove what a
// browser paints. The 320px/375px behaviour is asserted here only as far as
// the layout classes go.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

// This file's comments quote the classes they are explaining ("used to be
// text-yellow"), so every assertion runs against the source with comments
// removed - otherwise a comment about the old yellow fails the test that
// counts the yellows.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const PAGE = "src/app/app/mocks/page.tsx";
const source = () => stripComments(read(PAGE));

describe("the brand mark is on the mocks cards", () => {
  test("the card renders the shared MountainIcon", () => {
    const src = source();
    assert.match(src, /import\s*\{[^}]*\bMountainIcon\b[^}]*\}\s*from\s*"@\/components\/app\/icons"/);
    assert.match(src, /<MountainIcon\b/);
  });

  // The mountain outline already exists in three places: src/app/icon.svg (the
  // favicon), MountainMark.tsx (landing, errors, loading) and icons.tsx's
  // MountainIcon (app chrome). Three is one too many already. A fourth copy
  // pasted into a page is how a brand mark starts drifting - one of them gets
  // nudged and nobody notices which.
  test("the path data is not copied into the page a fourth time", () => {
    assert.doesNotMatch(source(), /M4 19/);
  });

  test("the mountain is the yellow one, as the owner asked", () => {
    const src = source();
    const line = src.split("\n").find((l) => l.includes("<MountainIcon"));
    assert.ok(line, "no MountainIcon call site");
    assert.match(line, /text-yellow/);
  });
});

describe("yellow appears once, and it is the brand", () => {
  // CLAUDE.md's rule, as an assertion. Every yellow utility in the file is
  // counted - text-, bg-, border-, fill-, stroke- - because the rule is about
  // how much yellow the eye lands on, not which property carries it.
  const yellows = (src: string) => src.match(/\b(?:[a-z]+-)?yellow\b/g) ?? [];

  test("the file spends its yellow on exactly one thing", () => {
    assert.equal(yellows(source()).length, 1);
  });

  test("and that one thing is the mountain", () => {
    const src = source();
    const line = src.split("\n").find((l) => yellows(l).length > 0);
    assert.ok(line, "no yellow at all - the brand mark lost its colour");
    assert.match(line, /MountainIcon/);
  });

  // The status line keeps its words. It is only the colour that moved: the
  // owner asked for the untouched state to be readable and inviting, and it
  // still says so - in the neutral text colour, directly above a filled blue
  // button that says Start exam.
  test("an untouched mock still carries the owner's invitation", () => {
    assert.match(source(), /"Start the mock"/);
  });

  // The other three states are unchanged, and they are the states where a
  // colour is carrying meaning rather than decoration.
  test("the states that mean something keep their colours", () => {
    const src = source();
    assert.match(src, /"text-red"/);
    assert.match(src, /"text-blue"/);
    assert.match(src, /"text-green"/);
  });
});

describe("the card is the Past Papers box, populated with mock numbers", () => {
  test("one column on a phone, widening only from sm", () => {
    const src = source();
    assert.match(src, /grid-cols-1/);
    assert.match(src, /sm:grid-cols-2/);
    assert.match(src, /lg:grid-cols-3/);
    // Nothing may force a second column below sm - 320px and 375px are both
    // below it, so a single column is the only possible layout there.
    assert.doesNotMatch(src, /\b(?:xs|min-\[[^\]]*\]):grid-cols-[2-9]/);
  });

  test("the box is a solid surface panel, like the past-paper boxes", () => {
    const card = cardBlock();
    assert.match(card, /border-divider/);
    assert.match(card, /bg-surface/);
    assert.match(card, /rounded-\[2px\]/);
  });

  test("the head is a heading-font title with metadata under it", () => {
    // The title and the definition list are IN the card, so those are asserted
    // against the card. Before this they were asserted against the whole file,
    // where the page's own <h1> satisfied the heading rule - so rewriting the
    // card title to 12px grey left the suite green.
    const card = cardBlock();
    assert.match(card, /font-heading[^"]*text-text/);
    assert.match(card, /<dl\b/);
    // The dt/dd pair lives in the shared MetaRow helper above rather than
    // inline in the card, so it stays a file-level check. Scoping it to the
    // card would fail for a reason that is not a defect - the opposite mistake
    // to the one being fixed here, and just as useless.
    assert.match(source(), /<dt\b/);
    assert.match(source(), /<dd\b/);
  });

  test("one full-width filled button per card", () => {
    const src = source();
    assert.match(src, /min-h-11 w-full[^"]*bg-blue-button/);
  });
});

describe("a 2h14m score keeps its route back", () => {
  // The regression that would cost a student the most. listMocks surfaces ONE
  // session and lets an in_progress attempt win it, so keying the results link
  // off sessionId means pressing "Take again" hides the score of the exam the
  // retake is a retake of. See tests/mock-history.test.ts for the picker
  // itself; this asserts the card is still wired to it.
  test("the results link is built from lastResultSessionId, not sessionId", () => {
    const src = source();
    const href = src.match(/href=\{`\/app\/mocks\/\$\{([^}]+)\}`\}/);
    assert.ok(href, "the card no longer links to a session at all");
    assert.match(href[1], /lastResultSessionId/);
  });

  test("the link is rendered whenever a finished attempt exists", () => {
    assert.match(source(), /mock\.lastResultSessionId\s*&&/);
  });

  test("the label says whose result it is", () => {
    const src = source();
    assert.match(src, /"View results"/);
    assert.match(src, /"View last result"/);
    // The comparison that decides between them: the banked result belongs to
    // THIS attempt only when they are the same session.
    assert.match(src, /lastResultSessionId === mock\.sessionId/);
  });

  test("the four action labels all survive", () => {
    const src = source();
    for (const label of ["Start over", "Resume", "Take again", "Start exam"]) {
      assert.match(src, new RegExp(`"${label}"`));
    }
  });
});

describe("the phone rules hold", () => {
  test("every control on the card is at least 44px tall", () => {
    const src = source();
    // min-h-11 is 2.75rem = 44px. Both the button and the results link carry
    // it; a control that lost it would be a 32px tap target on a phone.
    const controls = src.match(/min-h-11/g) ?? [];
    assert.ok(controls.length >= 2, `expected 2 44px controls, found ${controls.length}`);
    assert.doesNotMatch(src, /min-h-(?:[0-9]|10)\b/);
  });

  test("no raw hex anywhere - tokens only", () => {
    assert.doesNotMatch(source(), /#[0-9a-fA-F]{3,8}\b/);
  });

  // Tailwind's scanner reads source text; it cannot resolve a class assembled
  // at runtime. The status tone is picked by selecting between whole literal
  // strings ("text-yellow", "text-green"), which the scanner does see. A class
  // built as `text-${tone}` would compile and then render colourless.
  test("no colour class is assembled from a template literal", () => {
    assert.doesNotMatch(source(), /(?:text|bg|border)-\$\{/);
  });
});
