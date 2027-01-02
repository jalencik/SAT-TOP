import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// THREE SMALL THINGS A PHONE GOT WRONG, EACH PINNED AS THE RULE IT BROKE.
//
//   1. The Mistakes "Sort by:" bar was a column on a phone, and a fully round
//      corner on a 150px-tall column cut through its own label and controls.
//   2. Home spent three yellows for a student in the 65-85% band.
//   3. The two text fields inside the practice screen were 14px, which makes
//      iPhone Safari zoom in on focus - on the one surface where pinch-zoom is
//      withdrawn, so the student could not zoom back out.
//
// Source-text assertions, the house pattern (tests/a11y.test.ts,
// tests/responsiveness.test.ts): these are client components and a page, and
// cannot be imported under `node --conditions=react-server`. Where the rule is
// arithmetic, the numbers are read out of the source and the arithmetic is
// done here, so the test checks the geometry rather than a spelling.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// Tailwind v4 spacing is 0.25rem a step, and the root font size is the
// browser's 16px (globals.css never sets one).
const spacing = (cls: string, prefix: string): number | null => {
  const m = new RegExp(`^${prefix}-(\\d+(?:\\.\\d+)?)$`).exec(cls);
  return m ? Number(m[1]) * 4 : null;
};

// ---------------------------------------------------------------------------
// 1 - the filters of Saved and Mistakes keep their round corners AND contents
// ---------------------------------------------------------------------------

describe("the filters of Saved and Mistakes are rounded without cutting through what they hold", () => {
  // WHAT TOOK THE PLACE OF THE PILL. The owner had asked for the bar on Mistakes
  // to be fully rounded, and on a phone that box was a column whose corners
  // crossed its own label and controls. There is no box any more: "Filter by"
  // stands on the page, and each select is a control of its own with the corners
  // every control has. So the rule is now about that one control: round, and
  // nothing it holds touches the round part.
  const list = stripComments(read("src/components/practice/SortedQuestionList.tsx"));
  const controls = stripComments(read("src/components/app/FilterControls.tsx"));

  // The row of the two selects, in the row that also has the words.
  const row = /<div className="([^"]*)">\s*<span [^>]*>\{t\("Filter by"\)\}<\/span>\s*<div className="([^"]*)">([\s\S]*?)<\/div>/.exec(list);
  const classes = (found: RegExpExecArray | null) => (found?.[1] ?? "").split(/\s+/);
  const label = classes(/<label className="([^"]*)"/.exec(controls));
  const select = classes(/<select\b[\s\S]*?className="([^"]*)"/.exec(controls));
  const arrow = classes(/<ChevronRightIcon className="([^"]*)"/.exec(controls));
  const px = (from: string[], prefix: string) => from.map((c) => spacing(c, prefix)).find((n) => n !== null) ?? NaN;

  // The first --radius-control is the site's. The books have their own further
  // down, and no filters.
  const radius = Number(/--radius-control:\s*(\d+)px/.exec(stripComments(read("src/app/globals.css")))?.[1]);
  const BORDER = 1;

  test("there is no box around the words and the two selects, so nothing to cut them", () => {
    assert.ok(row, "the row that says Filter by is not where it was - re-measure this test");
    assert.equal(row[3].split("<FilterSelect").length - 1, 2, "a type and a skill");
    for (const cls of `${row[1]} ${row[2]}`.split(/\s+/)) {
      assert.doesNotMatch(cls, /(?:^|:)(?:bg-|border|rounded|ring|shadow|p[xytrbl]?-)/, `${cls}: a box again, with corners of its own`);
    }
  });

  test("each select is round on a phone, where the owner looks", () => {
    assert.ok(select.includes("rounded-control"), `the select's corners are not the site's: ${select.join(" ")}`);
    assert.ok(radius >= 8, `a control's corner is ${radius}px, which reads as square - the owner asked for round`);
  });

  test("its words start where the corner has ended", () => {
    // Clear of the corner altogether. A point can be inside a curve and still
    // look cut by it, and this asks for no arithmetic about heights.
    const x = BORDER + px(select, "pl");
    assert.ok(x >= radius, `the corner takes ${radius}px and the words start ${x}px in`);
  });

  test("and stop short of the arrow, however long the name of the skill is", () => {
    const arrowTakes = px(arrow, "right") + px(arrow, "w");
    const wordsLeave = BORDER + px(select, "pr");
    assert.ok(wordsLeave >= arrowTakes + 4, `the words leave ${wordsLeave}px and the arrow takes ${arrowTakes}px`);
    assert.ok(select.includes("truncate"), "a long name runs on under the arrow");
    assert.ok(select.includes("appearance-none"), "the browser draws an arrow of its own beside ours");
    // It lies over the select. Without this a tap right on the arrow, the
    // likeliest place for one, opens nothing.
    assert.ok(arrow.includes("pointer-events-none"));
  });

  test("the two stand side by side on the narrowest phone, with room for their words", () => {
    // Neither may push the other off the screen when a skill has a long name.
    assert.ok(label.includes("min-w-0") && label.includes("flex-1") && select.includes("w-full"));
    const page = 320 - 2 * 20; // px-5 on both sides
    const each = (page - px((row?.[2] ?? "").split(/\s+/), "gap")) / 2;
    const room = each - 2 * BORDER - px(select, "pl") - px(select, "pr");
    // Measured in Chrome: "All types" is 65px wide in this font, and "All skills"
    // is shorter.
    assert.ok(room >= 65, `${room}px are left for "All types", which needs 65`);
  });

  test("Saved and Mistakes have the very same ones", () => {
    for (const page of ["saved", "mistakes"]) {
      const src = stripComments(read(`src/app/app/${page}/page.tsx`));
      assert.match(src, /<SortedQuestionList\b/);
      assert.doesNotMatch(src, /\bpill\b|<FilterSelect\b|<select\b/, `${page} has a look of its own for them again`);
    }
  });
});

// ---------------------------------------------------------------------------
// 2 - Home spends at most two yellows
// ---------------------------------------------------------------------------

describe("Home never shows more than two yellows (CLAUDE.md design tokens)", () => {
  // Home AND every component under it, however deep. The page used to hold all
  // of its yellow itself; now some of it is a file away, and counting only the
  // page would never find a third one. text-on-sun is the dark ink ON the yellow
  // and is not counted.
  const HOME = "src/app/app/page.tsx";
  // Since January 2027 the mountain on Home is the owner's climb, drawn in code.
  const MOUNTAIN = "src/components/climb/ClimbScene.tsx";
  const spent = new Map<string, string[]>();
  (function count(file: string) {
    if (spent.has(file)) return;
    const src = stripComments(read(file));
    spent.set(file, src.match(/\b(?:text|bg|border|fill|stroke|ring|outline|decoration)-(?:sun|yellow)\b/g) ?? []);
    for (const [, name] of src.matchAll(/from\s+"((?:@\/components|\.\.?)\/[^"]+)"/g)) {
      const base = name.startsWith("@/") ? `src/${name.slice(2)}` : path.posix.join(path.posix.dirname(file), name);
      const next = [`${base}.tsx`, `${base}.ts`].find((p) => existsSync(path.join(ROOT, p)));
      if (next) count(next);
    }
  })(HOME);

  test("the count reaches what Home draws", () => {
    for (const file of [MOUNTAIN, "src/components/climb/SectionTile.tsx", "src/components/app/StreakCard.tsx"]) {
      assert.ok(spent.has(file), `${file} is not under Home any more - is the count still looking in the right place?`);
    }
  });

  test("the worst case is two: the one main button, and the flag on the summit", () => {
    const yellow = [...spent].flatMap(([file, found]) => found.map((cls) => `${cls} in ${file}`));
    assert.ok(yellow.length <= 2, `Home can show ${yellow.length} yellows: ${yellow.join(", ")}`);
    // The button is a yellow box, so that it is the thing to press. No number and
    // no icon may take that from it: the Saved tile once spent two on its own.
    const button = stripComments(read(HOME)).match(/function NextStep\([\s\S]*?\n\}/)?.[0] ?? "";
    assert.match(button, /\bbg-sun\b/, "the thing to do next is not the yellow thing on the screen");
    for (const [file, found] of spent) {
      if (found.length > 0) assert.ok([HOME, MOUNTAIN].includes(file), `${file} spends yellow on Home`);
    }
  });

  test("and there is one flag at a time, whatever the width", () => {
    // The way up is drawn twice, for a phone's picture and for a wide one, and
    // the window hides one of them. (tests/flows.test.ts holds the two copies of
    // the button to the same rule.)
    const banner = stripComments(read("src/components/climb/ClimbBanner.tsx"));
    const cuts = [...banner.matchAll(/<ClimbScene[\s\S]*?className="([^"]*)"/g)].map((m) => m[1].split(/\s+/));
    assert.equal(cuts.length, 2, "cannot find the two cuts of the way up");
    const [wide, phone] = cuts;
    // Hidden below md and shown from md, against shown below md and hidden from it.
    assert.ok(wide.includes("hidden") && wide.includes("md:block"), "the wide way up is not hidden on a phone");
    assert.ok(phone.includes("md:hidden") && !phone.includes("hidden"), "the phone's way up is not the one a phone sees");
  });
});

// ---------------------------------------------------------------------------
// 3 - no iPhone zoom-on-focus inside the practice screen
// ---------------------------------------------------------------------------

describe("text fields on the practice screen are 16px, so iOS does not zoom on focus", () => {
  // iOS Safari zooms the whole page when a field under 16px takes focus.
  // maximum-scale=1 used to suppress that, but it also blocked zoom for
  // low-vision students and was removed (src/app/app/layout.tsx). Both of
  // these fields render inside .exam-surface, where touch-action withdraws
  // pinch - so the zoom could not be pinched back out. A 16px field is the
  // fix that costs nobody anything.
  //
  // Every size class counts, breakpoint-prefixed ones too: an iPad is iOS
  // Safari at sm and md widths.
  const SIZE: Record<string, number> = { xs: 13, note: 13, sm: 14, base: 16, lg: 18, xl: 20 };
  const sizeOf = (cls: string): number | null => {
    const bare = cls.replace(/^[a-z0-9-]+:/, "");
    const named = /^text-(xs|note|sm|base|lg|xl)$/.exec(bare);
    if (named) return SIZE[named[1]];
    const px = /^text-\[(\d+(?:\.\d+)?)px\]$/.exec(bare);
    return px ? Number(px[1]) : null;
  };

  for (const file of ["src/components/practice/NotesPanel.tsx", "src/components/practice/AiExplainPanel.tsx"]) {
    const src = stripComments(read(file));
    const fields = [
      ...src.matchAll(/<(textarea|input)\b[\s\S]*?className=(?:"([^"]*)"|\{`([^`]*)`\})/g),
    ].map((m) => ({ tag: m[1], classes: (m[2] ?? m[3]).trim().split(/\s+/) }));

    test(`${file} has a text field to check`, () => {
      assert.ok(fields.length > 0, "no <textarea> or <input> found - the parser or the file changed");
    });

    test(`${file}: every text field is at least 16px at every width`, () => {
      for (const { tag, classes } of fields) {
        const sizes = classes.map(sizeOf).filter((n): n is number => n !== null);
        assert.ok(sizes.length > 0, `a <${tag}> sets no font size, so it inherits whatever is around it`);
        for (const s of sizes) {
          assert.ok(s >= 16, `a <${tag}> is ${s}px somewhere - iOS zooms the page when it takes focus`);
        }
      }
    });
  }

  test("the owner's autosave line is untouched", () => {
    const notes = stripComments(read("src/components/practice/NotesPanel.tsx"));
    assert.match(notes, />\{t\("Notes are saved automatically\."\)\}</);
  });
});
