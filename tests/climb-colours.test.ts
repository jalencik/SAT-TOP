import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE COLORS, WORKED OUT AND NOT EYEBALLED.
//
// src/app/globals.css names the same colors several times over: navy, sky, the
// white question page, and the paper of the books. Two things go wrong there
// without anybody seeing it on their own screen:
//
//   - a set that leaves a name out shows the value of the set around it, so
//     pale words meant for navy land on a white page;
//   - a color that is a shade too faint is still readable on a good screen
//     indoors, and not on a cheap phone in daylight.
//
// 4.5:1 is the least for words and 3:1 for the edge of a field (WCAG 2.2 AA).

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

type Colors = Record<string, string>;

// Every rule that names a color, with its selectors one by one.
const RULES = [
  ...read("src/app/globals.css")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .matchAll(/([^{};]+)\{([^{}]*)\}/g),
]
  .map(([, selectors, body]) => ({
    selectors: selectors.split(",").map((s) => s.trim().replace(/\s+/g, " ")),
    colors: Object.fromEntries(
      [...body.matchAll(/--color-([\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])
    ) as Colors,
  }))
  .filter((rule) => Object.keys(rule.colors).length > 0);

// What one selector names, over every rule it is in. The later rule wins.
function named(selector: string): Colors {
  const rules = RULES.filter((rule) => rule.selectors.includes(selector));
  assert.ok(rules.length > 0, `globals.css has no colors under ${selector}`);
  return Object.assign({}, ...rules.map((rule) => rule.colors));
}

const NAVY = named("@theme");
const SKY = named(':root[data-theme="light"]');
const PAGE = named(':root:not([data-page="dark"]) [data-paper="page"]');
const BOOK = named('[data-paper="book"]');

// Whatever stays navy inside something lighter: a subtree that asks for it, the
// bars and menus, and the question page a student made dark.
const NAVY_AGAIN = ['[data-theme="dark"]', "[data-bar]", ':root[data-page="dark"] [data-paper="page"]'];

// The same in every set on purpose, as the comments in globals.css say: the
// menu's deep blue, the yellow button, the two sections, the sky behind the
// mountain, the bars of progress, the highlighter pen, and the ink the books are
// printed in.
const SAME_EVERYWHERE = [
  ...["bar", "sun", "on-sun", "math", "rw", "on-tile", "sky", "sky-ink", "sky-ink-2"],
  ...["step-red", "step-orange", "step-green"],
  ...["marker-yellow", "on-marker"],
  ...["book", "book-deep", "book-ink", "book-bar-ink", "book-cream", "book-note", "book-brown"],
];
// The one exception: the next step in a book is a black button.
const BOOKS_OWN = ["sun", "on-sun", "marker-blue"];

// ---------------------------------------------------------------------------

const hexOf = (set: Colors, name: string): string => {
  const value = set[name] ?? NAVY[name];
  assert.ok(value, `no set names --color-${name}`);
  const other = /^var\(--color-([\w-]+)\)$/.exec(value);
  if (other) return hexOf(set, other[1]);
  assert.match(value, /^#[0-9a-f]{6}$/i, `--color-${name} is ${value}, which this test cannot read`);
  return value;
};
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (color: number[]) => {
  const [r, g, b] = color.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
// A see-through fill over a ground: bg-red/15.
const wash = (ink: number[], ground: number[], share: number) => ink.map((c, i) => c * share + ground[i] * (1 - share));

function atLeast(least: number, set: Colors, ink: string, ground: string, share?: { of: string; at: number }) {
  const under = rgb(hexOf(set, ground));
  const behind = share ? wash(rgb(hexOf(set, share.of)), under, share.at) : under;
  const ratio = contrast(rgb(hexOf(set, ink)), behind);
  const where = share ? `a ${share.at * 100}% wash of ${share.of} over ${ground}` : ground;
  assert.ok(ratio >= least, `${ink} on ${where} is ${ratio.toFixed(2)}:1, and ${least}:1 is the least`);
}

test("the arithmetic is right: the pairs everybody knows come out as they should", () => {
  assert.equal(contrast(rgb("#000000"), rgb("#ffffff")).toFixed(1), "21.0");
  assert.equal(contrast(rgb("#ffffff"), rgb("#767676")).toFixed(2), "4.54");
});

// ---------------------------------------------------------------------------

describe("a set leaves no color out, so none can leak in from the set around it", () => {
  const own = Object.keys(NAVY).filter((name) => !SAME_EVERYWHERE.includes(name));

  test("navy names every color that is the same everywhere", () => {
    assert.deepEqual(SAME_EVERYWHERE.filter((name) => !(name in NAVY)), []);
    assert.ok(own.length >= 25, `only ${own.length} colors were read out of the navy set`);
  });

  for (const [name, set] of Object.entries({ sky: SKY, page: PAGE, book: BOOK })) {
    test(`${name} names every color navy does`, () => {
      assert.deepEqual(own.filter((color) => !(color in set)), [], `${name} shows navy's value for these`);
    });

    test(`${name} leaves alone what is the same everywhere, and invents no name`, () => {
      const allowed = name === "book" ? [...own, ...BOOKS_OWN] : own;
      assert.deepEqual(Object.keys(set).filter((color) => !allowed.includes(color)), []);
    });
  }

  for (const selector of NAVY_AGAIN) {
    test(`${selector} is the navy set again, color for color`, () => {
      assert.deepEqual(named(selector), Object.fromEntries(own.map((color) => [color, NAVY[color]])));
    });
  }

  test("the bars of a book's page have the book's colors, not the app's navy", () => {
    assert.deepEqual(named('[data-paper="book"] [data-bar]'), BOOK);
  });
});

// ---------------------------------------------------------------------------

for (const [name, set] of Object.entries({ navy: NAVY, sky: SKY, page: PAGE, book: BOOK })) {
  describe(`${name}: everything drawn can be read`, () => {
    test("the three text colors, on the page, on a card and on the item you are on", () => {
      for (const ink of ["text", "text-2", "text-3"]) {
        for (const ground of ["canvas", "surface", "lift"]) atLeast(4.5, set, ink, ground);
      }
      atLeast(4.5, set, "text", "choice");
    });

    test("the colors that are used as words, on the page and on a card", () => {
      for (const ink of ["blue", "yellow", "green", "red", "orange"]) {
        for (const ground of ["canvas", "surface"]) atLeast(4.5, set, ink, ground);
      }
    });

    test("a tag: colored words on a wash of their own color", () => {
      // 15% is the strongest wash in use (the difficulty tag, a marked choice).
      for (const ground of ["canvas", "surface"]) {
        for (const ink of ["yellow", "green", "red", "orange"]) atLeast(4.5, set, ink, ground, { of: ink, at: 0.15 });
        atLeast(4.5, set, "blue-on-wash", ground, { of: "blue", at: 0.15 });
      }
    });

    test("the edge of a field can be seen", () => {
      for (const ground of ["canvas", "surface"]) atLeast(3, set, "input-border", ground);
    });

    test("words on a filled button, a picked choice and a section's tile", () => {
      for (const [ink, ground] of [
        ["on-picked", "picked"],
        ["on-accent", "blue-button"],
        ["on-blue", "blue"],
        ["on-sun", "sun"],
        ["on-tile", "math"],
        ["on-tile", "rw"],
        ["on-yellow", "yellow"],
        ["on-marker", "marker-yellow"],
      ]) {
        atLeast(4.5, set, ink, ground);
      }
    });
  });
}

describe("the grounds that belong to one place", () => {
  test("the menu and the phone's tab bar are the deep blue, with navy's words on it", () => {
    for (const ink of ["text", "text-2", "text-3"]) atLeast(4.5, NAVY, ink, "bar");
  });

  test("the words that stand in the sky over the mountain", () => {
    for (const ink of ["sky-ink", "sky-ink-2"]) atLeast(4.5, NAVY, ink, "sky");
  });

  test("the black words on a book's orange bar", () => {
    atLeast(4.5, BOOK, "book-bar-ink", "book");
    const bar = named('[data-paper="book"] [data-bar="top"]');
    for (const ink of ["text", "text-2", "text-3", "blue", "yellow"]) {
      assert.equal(bar[ink], "var(--color-book-bar-ink)", `${ink} is not black on the orange bar`);
    }
  });
});

// The switch for the cross-out buttons stands on a lifted tile while it is on,
// with the letters ABC in it. Read out of the two screens that draw it, so the
// test follows whatever colors they give it.
describe("the ABC switch can be read while it is on", () => {
  const switchIn = (file: string) => {
    const on = /eliminateVisible \? "bg-([\w-]+) text-([\w-]+)"/.exec(read(file));
    assert.ok(on, `${file} no longer draws the switch this way`);
    return { ground: on[1], ink: on[2] };
  };

  const QUESTION = "src/components/practice/QuestionHeaderBar.tsx";
  for (const [name, set] of Object.entries({ "a white page": PAGE, "a dark page": NAVY, "a book's page": BOOK })) {
    test(`over a question on ${name}`, () => {
      const { ink, ground } = switchIn(QUESTION);
      atLeast(4.5, set, ink, ground);
    });
  }

  test("on the bar of a past paper, which is always navy", () => {
    const { ink, ground } = switchIn("src/components/practice/PastPaperRunner.tsx");
    atLeast(4.5, NAVY, ink, ground);
  });
});
