import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CHOICE_RADIUS, type AnswerChoiceSurface } from "../src/components/practice/AnswerChoice";

// ROUNDED CORNERS, BUT NOT ON THE ONES THAT ARE PRETENDING TO BE PAPER.
//
// The owner looked at the practice screen and said the answer boxes were too
// "sharply rectangular" - he wanted them rounded so they look "more
// professional". He then drew the line himself: "everywhere except the mock
// exam and past papers man". Those two screens are imitations - one of
// Bluebook, one of a printed paper - and square corners are part of the
// imitation, so how round the box is belongs to the SCREEN it is drawn on and
// not to the component. That is why AnswerChoice takes a `surface` prop rather
// than a `rounded` boolean, and why the default is the square one.
//
// WHY 8px, AND WHERE THE CEILING ACTUALLY IS.
//
// Four things are absolutely positioned in the corners of this box and none of
// them is allowed to move - AnswerChoice.tsx exists to enforce exactly that.
// Measured off the markup in that file, each sits this far in from BOTH edges
// of its corner:
//
//   the Check pill      right-2 bottom-2                        8px
//   the Enlarge chip    a 28px chip centred in a 44px target    8px
//   the outcome band    bottom-3 left-3                        12px
//   the letter badge    px-3 plus the 1px border               13px
//
// A corner of radius r takes the fill away outside a quarter-circle drawn r px
// in from each edge, so a square corner sitting d px in from both edges is
// still wholly on the box while sqrt(2) * (r - d) <= r - that is, while
// r <= 3.414 * d. The tightest d is 8, so the hard ceiling is 27.3px. The
// tests below compute that rather than hard-coding it, because the first
// draft of this file hard-coded 8px as the ceiling and was simply wrong: at
// 12px every painted child is still whole.
//
// The ceiling is not the whole story, though, and this is the part worth
// reading twice. The shortest row the list draws is min-h-14, 56px, and
// rounded-full on a 56px row computes to a 28px corner - the ceiling, to
// within a pixel. "As round as the corners allow" and "a capsule" are the
// same number here. So a pill is out on EVERY row and not only tall ones:
// 28px on the shortest, 49.65px on a reserved-chrome row (99.3px measured at
// 375px, see AnswerChoiceList), both past 27.3px, and the Check pill and the
// Enlarge chip start hanging off the outside of the box. 8px is picked well
// under both limits: four times the 2px control radius so the change is
// unmistakable, and small enough that a 56px row keeps 40px of straight edge.
//
// The option box at 375px, for anyone checking these numbers: the answer pane
// is the 375px screen less px-6 (327px), less the 44px cross-out column and
// the 8px gap beside it - 275px. At 320px the same subtraction leaves 220px.
// A corner radius costs the text column nothing at either width - border-radius
// is paint, not layout.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

// Source-text checks with the comments taken out, for the reason
// tests/a11y.test.ts gives: this runner imposes the react-server condition, so
// a module holding hooks cannot be imported and has to be read instead.
// AnswerChoice itself holds no hooks, so its radius table is imported and
// tested for real above; the source is only read for the wiring, which is not
// a value any function returns.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const SRC = stripComments(read("src/components/practice/AnswerChoice.tsx"));

const SURFACES: AnswerChoiceSurface[] = ["practice", "exam", "paper"];

// Reads "rounded-[8px]" back as the number 8, and refuses anything that is not
// a plain pixel literal. That refusal is half the point: rounded-full, a
// rem value or an interpolated class would all fail here rather than quietly
// pass a test about geometry with a class whose geometry cannot be computed.
function radiusPx(cls: string): number {
  const match = /^rounded-\[(\d+)px\]$/.exec(cls);
  if (!match) {
    assert.fail(`${cls} must be a plain rounded-[Npx] literal, so its size can be reasoned about`);
  }
  return Number(match[1]);
}

// The two insets the ceiling is derived from, re-read from the markup on every
// run. Without these the number 8 below is just a number somebody typed.
describe("the corners the radius has to fit around are still where they were", () => {
  test("the Check pill hangs 8px in from the bottom-right", () => {
    assert.match(SRC, /className="absolute right-2 bottom-2"/);
  });

  test("the Enlarge chip is a 28px chip centred in a 44px target, so also 8px in", () => {
    assert.match(SRC, /absolute top-0 right-0 flex h-11 w-11 items-center justify-center/);
    assert.match(SRC, /flex h-7 w-7 items-center justify-center rounded-\[2px\] border border-divider/);
  });

  test("the Correct/Incorrect band and the percent sit 12px in", () => {
    assert.match(SRC, /absolute right-24 bottom-3 left-3/);
  });
});

describe("the option box rounds on practice and stays square on the exam and the paper", () => {
  test("practice is visibly rounder than the 2px control radius", () => {
    assert.ok(
      radiusPx(CHOICE_RADIUS.practice) > 2,
      "practice must actually round, otherwise the owner's request is not delivered"
    );
  });

  test("the mock exam and past papers keep the square box", () => {
    // Not "some small radius" - the exact class the file used before this
    // prop existed, so those two screens are provably byte-for-byte unchanged.
    assert.equal(CHOICE_RADIUS.exam, "rounded-[2px]");
    assert.equal(CHOICE_RADIUS.paper, "rounded-[2px]");
  });

  test("nothing here is a pill", () => {
    for (const surface of SURFACES) {
      assert.doesNotMatch(
        CHOICE_RADIUS[surface],
        /rounded-full/,
        `${surface} must not be a pill - it throws the Check pill and the outcome flag out of the box`
      );
    }
  });
});

describe("the radius stays inside what is already parked in the corners", () => {
  // The largest corner a child pinned `inset` px in from both edges survives.
  // Derived, not typed in: a corner of radius r removes everything outside a
  // quarter-circle centred r in from each edge, and the child's own corner
  // point is sqrt(2) * (r - inset) from that centre.
  const maxRadiusFor = (inset: number) => inset / (1 - 1 / Math.SQRT2);

  // The tightest two, both pinned 8px in - so 27.3px.
  const CEILING = Math.min(maxRadiusFor(8), maxRadiusFor(12), maxRadiusFor(13));

  test("no surface clips the Check pill or the Enlarge chip", () => {
    for (const surface of SURFACES) {
      const r = radiusPx(CHOICE_RADIUS[surface]);
      assert.ok(
        r <= CEILING,
        `${surface} is ${r}px against a ${CEILING.toFixed(1)}px ceiling: the corner would cut ` +
          "into the Check pill and the Enlarge chip, which are pinned 8px in and cannot move"
      );
    }
  });

  test("a pill is over that ceiling on every row this list can draw", () => {
    // Not a hypothetical - this is the measurement that rejected rounded-full.
    // Tailwind's rounded-full clamps to half the shorter side, so on a row it
    // is half the row's height.
    const SHORTEST_ROW = 56; // min-h-14, a neutral row with no reserved chrome
    const RESERVED_ROW = 99.3; // measured at 375px in Past Papers
    assert.match(SRC, /min-h-16 pb-14" : "min-h-14/, "the row heights above must still be real");
    assert.ok(SHORTEST_ROW / 2 > CEILING, "even the shortest row's pill radius clears the ceiling");
    assert.ok(RESERVED_ROW / 2 > CEILING);
  });

  test("and the box still reads as a rectangle on the shortest row", () => {
    // A corner of r leaves h - 2r of straight edge on a row of height h. Ask
    // for at least half the row to stay straight, or a 56px neutral row starts
    // looking like a capsule long before it technically clips anything.
    const r = radiusPx(CHOICE_RADIUS.practice);
    assert.ok(
      56 - 2 * r >= 28,
      `${r}px leaves only ${56 - 2 * r}px of straight edge on a 56px row`
    );
  });
});

describe("an un-updated call site keeps exactly the box it had", () => {
  test("the prop defaults to a square surface", () => {
    // Three call sites reach this component and they belong to other files.
    // Until each is told which screen it is, it must draw what it drew
    // yesterday - so the default is the square one, not the new one.
    assert.match(SRC, /surface = "exam"/);
    assert.equal(CHOICE_RADIUS.exam, "rounded-[2px]");
  });
});

describe("the wrapper and the button round together", () => {
  // The wrapper is the element carrying bg-surface; the button is the element
  // carrying the border. Round only one of them and the card colour keeps its
  // square corners underneath, so four small tabs of surface poke out past the
  // new curve. They have to read the SAME expression, not merely the same
  // value, or a later edit can move one and not the other.
  // Both are read as the opening tag rather than as a matched className value:
  // the button's className nests a template literal inside itself
  // (`${STATE_BOX[boxState]} text-text`), which no simple backtick-to-backtick
  // match survives.
  const wrapperTag = SRC.slice(SRC.indexOf("<div"), SRC.indexOf("data-choice-figure"));
  const afterButton = SRC.slice(SRC.indexOf("<button"));
  const buttonTag = afterButton.slice(0, afterButton.indexOf(">"));

  test("the wrapper takes its radius from the shared expression", () => {
    assert.ok(wrapperTag.includes("${radius}"), "the bg-surface wrapper must use ${radius}");
    assert.doesNotMatch(
      wrapperTag,
      /rounded-/,
      "the wrapper must not hard-code a radius beside the one the prop chose"
    );
  });

  test("the option button takes its radius from the same expression", () => {
    // Guards the slice above: if the tag ever stops being the option button
    // this assertion fails rather than the radius check passing vacuously.
    assert.match(buttonTag, /aria-pressed=\{selected\}/);
    assert.ok(buttonTag.includes("${radius}"), "the bordered button must use ${radius}");
    assert.doesNotMatch(buttonTag, /rounded-/);
  });

  test("that expression is the surface table and nothing else", () => {
    assert.match(SRC, /const radius = CHOICE_RADIUS\[surface\]/);
  });
});

describe("Tailwind can see every class this file can produce", () => {
  // Tailwind reads source files as plain text and generates only the classes
  // it can literally find in them. A class assembled at runtime compiles fine,
  // type-checks fine, ships, and renders nothing at all.
  test("each radius is written out as a complete string literal", () => {
    for (const surface of SURFACES) {
      assert.ok(
        SRC.includes(`"${CHOICE_RADIUS[surface]}"`),
        `${CHOICE_RADIUS[surface]} must appear in the source as a whole quoted string`
      );
    }
  });

  test("no radius class is built out of a template literal", () => {
    assert.doesNotMatch(SRC, /rounded-[^\s"`]*\$\{/);
  });
});

describe("rounding the box did not round anything that has to stay a circle", () => {
  test("the letter badge and the cross-out mark are still circles", () => {
    // Both are circles on purpose - the owner's spec asks for "a small circle
    // containing that choice's letter with a line struck through it" - and a
    // change about the box's corners must not sweep them up.
    assert.match(SRC, /h-7 w-7 shrink-0 items-center justify-center rounded-full border/);
    assert.match(SRC, /h-6 w-6 items-center justify-center rounded-full border border-input-border/);
  });
});

// ---------------------------------------------------------------------------
// A RADIUS NOTHING ASKS FOR IS NOT A ROUNDED BOX.
//
// The first cut of this change added the surface prop, the radius map and a
// full suite of tests - and the owner would have seen absolutely nothing
// different, because `surface` defaults to the square "exam" value and NOT ONE
// call site in the whole of src passed it. Every test passed. The feature did
// not exist.
//
// That is the failure mode worth pinning here: the prop is plumbing, and
// plumbing is only worth anything if something is connected to it. These tests
// assert the CONNECTION, screen by screen, because that is what the owner
// actually asked for - "everywhere except the mock exam and past papers man".

const read2 = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

describe("the screens that should be round are round, and the two that should not are not", () => {
  test("practice asks for the rounded box", () => {
    const src = read2("src/components/practice/QuestionScreen.tsx");
    assert.match(
      src,
      /choiceSurface="practice"/,
      "the practice runner is the screen the owner wanted rounded - without this the change is invisible"
    );
  });

  test("the mock exam does not", () => {
    const src = read2("src/components/mock/ExamScreen.tsx");
    assert.doesNotMatch(
      src,
      /choiceSurface="practice"/,
      "the exam imitates Bluebook and keeps square corners"
    );
  });

  test("past papers does not, and says so rather than relying on the default", () => {
    const src = read2("src/components/practice/PaperSectionView.tsx");
    assert.doesNotMatch(src, /surface="practice"/, "a printed paper keeps square corners");
    assert.match(
      src,
      /surface="paper"/,
      "stated explicitly so a future change to the default cannot quietly round the booklet"
    );
  });

  test("the prop actually reaches the option, through both components in the way", () => {
    // QuestionBody renders the list, the list renders each choice. A break in
    // either link puts the radius back to square with every test still green -
    // which is exactly what happened the first time.
    const body = read2("src/components/practice/QuestionBody.tsx");
    assert.match(body, /choiceSurface/, "QuestionBody must accept it");
    assert.match(body, /surface=\{choiceSurface\}/, "QuestionBody must forward it to the list");
    const list = read2("src/components/practice/AnswerChoiceList.tsx");
    assert.match(list, /surface\?:\s*AnswerChoiceSurface/, "the list must accept it");
    assert.match(list, /surface=\{surface\}/, "the list must forward it to each option");
  });
});
