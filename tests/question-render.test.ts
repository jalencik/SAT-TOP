import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expandMfenced, stripEmbeddedStyles, renderableHtml } from "../src/lib/mathml";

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
