import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// The design pass on the three public surfaces - / , /sign-in and
// /sat-mavzulari - measured four things and this file pins all four so they
// cannot drift back. Every number quoted below was measured in a browser at
// 1280x900 and at 375x812 against the real pages, not estimated.
//
// Source-text assertions, comments stripped, for the reason tests/a11y.test.ts
// gives: under the react-server condition this runner imposes, React has no
// createContext, so a page component cannot be imported here. Line endings are
// normalised because the repo is checked out with core.autocrlf=true and every
// class string below would otherwise have to be matched twice.
//
// The tap-target rules for OTHER components live in tests/a11y.test.ts
// ("R5-02", "OBS-08"). This one is here because the whole set of measurements
// belongs together; if you add a tap-target rule for a new component, either
// file is a reasonable home as long as there is only one of them.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("the sign-in legal links are 44px tap targets", () => {
  // Measured before: 33.5x16, 88.5x16 and 78.4x16 CSS pixels, at both widths.
  // CLAUDE.md rule 6 puts the floor at 44x44, and this is the first screen a
  // new student touches. After: 45.5x44, 100.5x44, 90.4x44, with
  // document.elementFromPoint at every edge of every box resolving to the
  // right link and no box overlapping its neighbour.
  // They stand in AuthFrame now, which sign-in and sign-up both use.
  const src = stripComments(read("src/components/landing/AuthFrame.tsx"));

  test("both forms stand in that frame", () => {
    for (const page of ["sign-in/[[...sign-in]]", "sign-up/[[...sign-up]]"]) {
      assert.match(stripComments(read(`src/app/${page}/page.tsx`)), /<AuthFrame\b/, page);
    }
  });

  test("each of the three links carries the full set of utilities", () => {
    const hits = src.match(/inline -mx-1\.5 px-1\.5 py-3\.5/g) ?? [];
    assert.equal(
      hits.length,
      3,
      "Terms, Acceptable Use and Privacy Policy each need the padded hit area",
    );
  });

  test("they are still inline links in a sentence, not buttons", () => {
    // py-3.5 only stays invisible while the box is inline: an inline-block or
    // a flex would push the sentence apart by 28px a line.
    assert.doesNotMatch(src, /inline-block -mx-1\.5/);
    for (const href of ["/terms", "/terms#acceptable-use", "/privacy"]) {
      assert.ok(src.includes(`href="${href}"`), `the ${href} link is gone`);
    }
  });

  test("the paragraph keeps the 44px line box the padding needs", () => {
    // Without leading-11 the two lines sit 16px apart and the 44px targets on
    // line one overlap the one on line two, which then swallows taps meant
    // for the links above it.
    assert.match(src, /<p className="[^"]*\btext-sm leading-11\b[^"]*">\s*By continuing/);
  });
});

describe("yellow appears at most twice on the footer screen", () => {
  // CLAUDE.md: "Yellow appears at most twice per screen." Measured at the foot
  // of the homepage, three yellow things were on screen at once - the sticky
  // nav's "TOP", the final call-to-action, and the footer lockup's "TOP" -
  // at 1280x900 and across scroll 10403-10803 at 375x812. The footer lockup
  // gave up its yellow; the nav and the hero keep theirs.
  const yellows = (src: string) => src.match(/\b(?:[a-z]+-)?yellow\b/g) ?? [];

  test("the footer spends no yellow at all", () => {
    assert.equal(yellows(stripComments(read("src/components/landing/Footer.tsx"))).length, 0);
  });

  test("the footer lockup still says SAT TOP", () => {
    assert.match(stripComments(read("src/components/landing/Footer.tsx")), /SAT TOP/);
  });
});

describe("long measures are capped on the text, never on a bordered box", () => {
  // The cap is in em, so one class caps 12px, 14px and 16px prose to the same
  // number of CHARACTERS. A max-w-* step in px cannot: 12px Onest fits 117
  // characters inside a max-w-2xl column, which is why capping the container
  // is not a fix.
  test("the trademark notice is capped: 117 characters on one line, now 65 + 52", () => {
    const src = stripComments(read("src/components/app/TrademarkNotice.tsx"));
    assert.match(src, /max-w-\[34em\][^"`]*text-xs/);
  });

  test("the Uzbek guides cap every run of words that has the page to itself", () => {
    // They stand in the wide column of the public pages (1088px on a computer),
    // where one uncapped line would hold 140 characters. Words inside a narrow
    // card, and the ones beside the mountain, are held by their box.
    const uncapped = (file: string) =>
      [...stripComments(read(file)).matchAll(/<(p|span)\b[^>]*className="([^"]*\bleading-relaxed\b[^"]*)"/g)]
        .map((m) => m[2])
        .filter((names) => !/max-w-\[34em\]/.test(names));
    assert.deepEqual(uncapped("src/app/sat-mavzulari/page.tsx"), []);
    assert.deepEqual(uncapped("src/app/sat-imtihon-sanalari/page.tsx"), []);
    // The one line without a cap is in the 21rem card with the numbers.
    assert.deepEqual(uncapped("src/app/sat-mavzulari/[slug]/page.tsx"), [
      "mt-4 text-sm leading-relaxed text-pretty text-text-2",
    ]);
    // A numbered step carries the cap on its words, beside the number.
    assert.match(read("src/app/sat-mavzulari/[slug]/page.tsx"), /max-w-\[34em\][^"]*">\{step\}/);
  });

  test("on a computer the topics stand in two columns, so no row is as wide as the page", () => {
    assert.match(stripComments(read("src/app/sat-mavzulari/page.tsx")), /lg:columns-2/);
  });

  test("the caps are on paragraphs, not on the columns or the cards", () => {
    // The trap this replaces: a max-w-* put on an element with a border
    // shortens the RULE and leaves the sentence exactly as long as it was.
    for (const file of ["src/app/sat-mavzulari/page.tsx", "src/app/sat-mavzulari/[slug]/page.tsx"]) {
      const src = stripComments(read(file));
      assert.doesNotMatch(src, /max-w-\[34em\][^"]*border/);
      assert.doesNotMatch(src, /border[^"]*max-w-\[34em\]/);
    }
  });

  test("the courses footnote breaks after Telegram, keeping the brand whole", () => {
    // 81 characters on one 467.7px line before. 28em rather than the 34em
    // used elsewhere: 34em breaks the line between SAT and TOP.
    const src = stripComments(read("src/components/landing/Courses.tsx"));
    assert.match(src, /max-w-\[28em\] text-xs text-text-3/);
  });
});

describe("the sections of the landing page share one measure", () => {
  // Each of them used to carry its own padding, its own width and its own title
  // size, and the checklist in Mocks opened 8px lower than its four siblings.
  // The measure now lives in Section.tsx, so there is one place to change it.
  for (const name of ["Features", "Results", "Mocks", "Teachers", "Courses"]) {
    test(`${name} is built with Section and SectionTitle`, () => {
      const src = stripComments(read(`src/components/landing/${name}.tsx`));
      assert.match(src, new RegExp(`<Section id="${name.toLowerCase()}"`));
      assert.equal((src.match(/<SectionTitle>/g) ?? []).length, 1);
      assert.doesNotMatch(src, /<section\b|<h2\b/, "a second measure of its own");
    });
  }

  test("nothing on the page is set in small capitals", () => {
    for (const name of ["Hero", "Features", "Results", "ScoreExplorer", "Mocks", "Teachers", "Courses", "FinalCta", "Footer"]) {
      assert.doesNotMatch(stripComments(read(`src/components/landing/${name}.tsx`)), /\buppercase\b/, name);
    }
  });
});
