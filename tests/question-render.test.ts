import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { breakAtLineNumbers, expandMfenced, stripEmbeddedStyles, renderableHtml } from "../src/lib/mathml";

// HOW QUESTION HTML REACHES THE SCREEN.
//
// CLAUDE.md rule 8: "If a question renders wrong, fix the renderer - never
// edit question data to suit it." These are two renderer bugs found on
// 2026-09-06 and counted against the live bank, not estimated.

const ROOT = path.resolve(__dirname, "..");
const css = readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");

describe("a <style> block in a question cannot restyle the app", () => {
  // 137 questions carry, inside their figure's <defs>:
  //     <style type="text/css">*{stroke-linecap:butt;stroke-linejoin:round;}</style>
  // A <style> element in an HTML document is NOT scoped to the SVG it sits in
  // - it applies to the whole document. The app's icons set their caps as
  // presentation attributes, which lose to any author CSS rule even at
  // specificity 0, so every icon in the app flipped to butt caps while one of
  // those questions was open and flipped back on the next one.
  const real =
    '<svg viewBox="0 0 100 100"><defs><style type="text/css">\n*{stroke-linecap:butt;stroke-linejoin:round;}\n  </style></defs><path d="M0 0"/></svg>';

  test("the style element is removed", () => {
    const out = stripEmbeddedStyles(real);
    assert.doesNotMatch(out, /<style/i);
    assert.doesNotMatch(out, /stroke-linecap/);
  });

  test("the figure itself survives", () => {
    const out = stripEmbeddedStyles(real);
    assert.match(out, /<svg/);
    assert.match(out, /<path d="M0 0"\/>/);
  });

  test("html without a style block is returned untouched", () => {
    const plain = "<p>What is the value of <em>x</em>?</p>";
    assert.equal(stripEmbeddedStyles(plain), plain);
  });

  test("null and undefined pass through", () => {
    assert.equal(stripEmbeddedStyles(null), null);
    assert.equal(stripEmbeddedStyles(undefined), undefined);
  });

  test("a style tag with attributes, newlines or spacing is still caught", () => {
    for (const html of [
      "<style>*{a:b}</style>",
      '<style type="text/css">*{a:b}</style>',
      "<style\n  media='all'>*{a:b}</style >",
    ]) {
      assert.doesNotMatch(stripEmbeddedStyles(html), /<style/i, html);
    }
  });

  test("expandMfenced stays pure, because verify-mathml depends on that", () => {
    // scripts/verify-mathml.ts asserts expandMfenced rewrites nothing when
    // there is no <mfenced>. Folding the style strip into it would have broken
    // that for all 137 questions, which is why they are separate functions.
    assert.equal(expandMfenced(real), real);
  });

  test("renderableHtml does both", () => {
    const both = '<style>*{stroke-linecap:butt}</style><math><mfenced><mi>x</mi></mfenced></math>';
    const out = renderableHtml(both);
    assert.doesNotMatch(out, /<style/i);
    assert.doesNotMatch(out, /<mfenced/);
  });
});

describe("lists in question HTML have markers and indentation", () => {
  // 429 questions carry a <ul> or an <ol>. Tailwind's Preflight sets
  // `ol, ul, menu { list-style: none }` and zeroes all padding, and
  // .prose-question had no list rule of any kind - so every one of them
  // rendered as flush-left body text with no bullet and no indent. Worst on
  // Rhetorical Synthesis, whose whole premise is a list of notes.

  test("ul and ol get a marker back", () => {
    assert.match(css, /\.prose-question ul\s*\{[^}]*list-style:\s*disc/);
    assert.match(css, /\.prose-question ol\s*\{[^}]*list-style:\s*decimal/);
  });

  test("and an indent, which Preflight also removed", () => {
    assert.match(css, /\.prose-question ul,\s*\n\.prose-question ol\s*\{[^}]*padding-inline-start/);
  });

  // THE FOUR UNANSWERABLE QUESTIONS.
  //
  // uIds 51ccf03e, a247ffbc, 7fe82974, dfd8c207 use
  // <ol class="list_upper_roman"> for three statements and then offer choices
  // like "III only", "I and III only", "II and III only", "I, II, and III".
  // With no marker rendered, those labels referred to nothing on screen and the
  // student could only guess - and nothing looked broken, so they would assume
  // they had misread it.
  test("list_upper_roman renders roman numerals, or four questions cannot be answered", () => {
    assert.match(css, /\.prose-question ol\.list_upper_roman\s*\{[^}]*list-style:\s*upper-roman/);
  });

  test("the other numbering classes the export writes are covered too", () => {
    for (const cls of ["list_lower_roman", "list_upper_alpha", "list_lower_alpha"]) {
      assert.match(css, new RegExp(`\\.prose-question ol\\.${cls}\\s*\\{`), `${cls} has no rule`);
    }
  });

  test("a <p> inside an <li> does not add a blank line under every bullet", () => {
    // Bank HTML nests <p class="list_paragraph"> inside many <li>; left with
    // the 0.75em paragraph margin, a six-note list grew a screen taller.
    assert.match(css, /\.prose-question li > p\s*\{[^}]*margin-bottom:\s*0\s*;/);
  });

  test("the rules are unlayered, so they outrank Preflight without !important", () => {
    // Preflight lives in @layer base and unlayered CSS beats any layer. If
    // these ever move inside an @layer they stop working silently.
    const block = css.slice(css.indexOf(".prose-question ul"), css.indexOf(".prose-question figure"));
    assert.doesNotMatch(block, /@layer/);
    assert.doesNotMatch(block, /!important/);
  });
});

describe("past-paper line numbers mark the line they say they mark", () => {
  // THE BUG. Passages carry <span class="line-num">5</span> at the exact word
  // where printed line 5 began - the extraction got that right. What it did
  // not keep is the printed line BREAKS: the text arrives as one continuous
  // flow. Re-wrapped into a wider column, five printed lines became three of
  // ours and the number floated to whatever visual line its word landed on.
  //
  // The owner, correctly: "there is 3 lines and next one is basically line 5,
  // which is inaccurate". A gutter of numbers that do not mark the lines beside
  // them is worse than no gutter - it looks authoritative and is wrong, and
  // questions say things like "as used in line 68".

  test("a break is forced before every marker, so the marked word starts the line", () => {
    const html = '<p>incomprehensible <span class="line-num">5</span> pages, I saw light.</p>';
    const out = breakAtLineNumbers(html);
    assert.match(out, /<br><span class="line-num">5<\/span>/);
    assert.equal((out.match(/<br>/g) ?? []).length, 1);
  });

  test("every marker gets one, and only one, break", () => {
    const html =
      '<p>a <span class="line-num">5</span> b <span class="line-num">10</span> c <span class="line-num">15</span> d</p>';
    const out = breakAtLineNumbers(html);
    assert.equal((out.match(/<br>/g) ?? []).length, 3);
  });

  // THE PROPERTY THAT MATTERS MOST, and the one an earlier version of this
  // transform broke. A stray unescaped regex (`s*` instead of `\s*`) would
  // have eaten the trailing "s" of any word sitting directly against a
  // marker - silently corrupting the passage a student reads. And because
  // AnnotatableHtml stores highlights as character offsets into this exact
  // string, removing even one character slides every saved highlight after it.
  test("NOT ONE CHARACTER of the passage text is altered", () => {
    const cases = [
      '<p>pages<span class="line-num">5</span>more</p>',
      '<p>incomprehensible <span class="line-num">5</span> pages</p>',
      '<p>a<span class="line-num">10</span>b<span class="line-num">15</span>c</p>',
    ];
    const text = (h: string) => h.replace(/<[^>]+>/g, "");
    for (const html of cases) {
      assert.equal(text(breakAtLineNumbers(html)), text(html), html);
    }
  });

  test("html with no markers is returned untouched", () => {
    const plain = "<p>A passage with no line numbers at all.</p>";
    assert.equal(breakAtLineNumbers(plain), plain);
    assert.equal(breakAtLineNumbers(null), null);
    assert.equal(breakAtLineNumbers(undefined), undefined);
  });

  test("the passage column is held near the printed measure", () => {
    // breakAtLineNumbers pins every FIFTH line exactly. The four in between
    // are not recoverable - nobody recorded where they broke - so the measure
    // is brought close to the printed column (~45-50 characters) to keep them
    // near where they were. Without this, .prose-question's 72ch re-wraps five
    // printed lines into three and counting forward from a marked line lands
    // in the wrong place.
    const css = readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    const block = css.slice(css.indexOf(".paper-passage {"), css.indexOf(".paper-passage .line-num"));
    assert.match(block, /max-width:\s*5[0-9]ch/, "the paper passage needs a printed-column measure");
  });

  test("only past papers get the treatment", () => {
    // The digital bank's questions have no printed line breaks to restore, so
    // renderableHtml stays untouched and only past-papers.ts composes this on
    // top of it.
    const pastPapers = readFileSync(path.join(ROOT, "src/lib/past-papers.ts"), "utf8");
    assert.match(pastPapers, /breakAtLineNumbers\(renderableHtml\(q\.stimulus_html\)\)/);
    const practice = readFileSync(path.join(ROOT, "src/lib/practice-session.ts"), "utf8");
    assert.doesNotMatch(practice, /breakAtLineNumbers/);
  });
});

// THE NUMBER BESIDE A LINE HAS TO BE THE NUMBER THE PAPER PRINTED.
//
// The owner's words: "if the question is saying word 'audacion' in the line
// 67, student should be able to find that in between 65 and 70 ... it should
// be identical with the official ones, THIS IS ABSOLUTE NECESSITY MAN, IT
// SHOULD NOT MISLEAD STUDENT."
//
// All 129 markers on the eight scanned 2017 passages were checked against the
// scanned PDF pages rendered as images, twice, by readers working from
// separately rendered crops. Eighteen were wrong: 2017-06-p3 had a uniform
// one-line lag running from marker 15 to marker 75, and three other passages
// each had isolated slips. scripts/fix-line-markers-2017.ts moved them; this
// pins the result so a re-extraction cannot quietly undo it.
describe("the 2017 line markers stay where the scan puts them", () => {
  const fixes = JSON.parse(
    readFileSync(path.join(ROOT, "scripts/line-marker-fixes-2017.json"), "utf8"),
  ) as { file: string; fixes: { marker: number; current: string; corrected: string }[] }[];

  test("the repair set is the one that was verified against the scans", () => {
    // A silently emptied fix list would make every assertion below vacuous.
    assert.equal(fixes.length, 4, "four passages needed corrections");
    assert.equal(
      fixes.reduce((n, f) => n + f.fixes.length, 0),
      18,
      "eighteen markers were confirmed wrong against the rendered pages",
    );
  });

  for (const { file, fixes: perFile } of fixes) {
    test(`${file} carries the corrected markers, on every question`, () => {
      const doc = JSON.parse(
        readFileSync(path.join(ROOT, "scripts/data", file), "utf8"),
      ) as { questions: { stimulus_html: string }[] };

      // A reading set repeats one passage on every question it draws. Fixing
      // only questions[0] was the live hazard here, so this checks the lot.
      assert.ok(doc.questions.length > 1, "a reading set has several questions");
      for (const q of doc.questions) {
        for (const fix of perFile) {
          assert.ok(
            q.stimulus_html.includes(fix.corrected),
            `marker ${fix.marker} is not in its corrected position`,
          );
          assert.ok(
            !q.stimulus_html.includes(fix.current),
            `marker ${fix.marker} is back in its old, wrong position`,
          );
        }
      }
    });
  }
});

describe("every past-paper passage numbers its lines the way a paper does", () => {
  // Printed SAT reading passages number every fifth line, ascending, starting
  // at 5. A marker set that breaks that shape is corrupt whatever the words
  // around it say - and this catches a whole class of drift the eighteen
  // hand-verified fixes above cannot, because it covers all 24 sittings.
  const dir = path.join(ROOT, "scripts/data");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));

  test("markers run 5, 10, 15 ... with none missing, doubled or out of order", () => {
    let checked = 0;
    const broken: string[] = [];
    for (const file of files) {
      const doc = JSON.parse(readFileSync(path.join(dir, file), "utf8")) as {
        questions: { stimulus_html?: string | null }[];
      };
      for (const q of doc.questions) {
        const html = q.stimulus_html;
        if (!html || !html.includes("line-num")) continue;
        const seq = [...html.matchAll(/<span class="line-num">(\d+)<\/span>/g)].map((m) =>
          Number(m[1]),
        );
        checked += 1;
        const expected = seq.map((_, i) => (i + 1) * 5);
        if (seq.join() !== expected.join()) broken.push(`${file}: ${seq.join(",")}`);
      }
    }
    assert.ok(checked > 100, `expected the whole past-paper bank, saw ${checked} passages`);
    assert.deepEqual(broken, [], "these passages have a broken line-number sequence");
  });
});
