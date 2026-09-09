import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const css = readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");

// A WRITING AND LANGUAGE QUESTION IS UNANSWERABLE WITHOUT ITS TWO MARKS.
//
// A Reading question quotes a line number, so the passage only needs the
// number. A Writing and Language question points at a specific run of words
// inside the passage and asks what should replace it - and on the printed test
// that run is UNDERLINED with a small numbered box just before it. Take either
// mark away and "A) NO CHANGE" refers to nothing: the student is asked to
// choose a replacement for a phrase the page never identifies.
//
// So the passage HTML carries, at the exact spot:
//     <span class="q-num">7</span><u>the underlined words</u>
// and a question that asks about a LOCATION rather than a replacement carries
// the number alone.
//
// These are style rules, so what a test can honestly pin is that the two marks
// are STYLED AT ALL - a passage rendered with an unstyled q-num and a browser
// default underline is the failure this guards, and it is silent.

// Matched as a WHOLE selector, not as a substring: ".prose-question u" is a
// prefix of ".prose-question ul", so a plain indexOf finds the list rule and
// then asserts about the wrong declarations.
const rule = (selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(escaped + "\\s*\\{([^}]*)\\}").exec(css);
  assert.ok(m, `globals.css has no rule whose selector is exactly ${selector}`);
  return m[1];
};

describe("the numbered marker on a Writing and Language passage", () => {
  test("it is drawn as a marker, not left as bare text", () => {
    const q = rule(".prose-question .q-num");
    assert.match(q, /background:/, "the number must read as a box, not as prose");
    assert.match(q, /color:/);
  });

  test("it uses design tokens, never a raw hex", () => {
    const q = rule(".prose-question .q-num");
    assert.ok(!/#[0-9a-fA-F]{3,8}/.test(q), "raw hex in a component-level rule");
    assert.match(q, /var\(--color-/);
  });

  test("a student dragging a highlight does not pick the number up", () => {
    // Same reasoning as .line-num: the marker is not part of the sentence, and
    // selecting it would put a stray digit into a saved highlight.
    assert.match(rule(".prose-question .q-num"), /user-select:\s*none/);
  });

  test("the number is not yellow", () => {
    // CLAUDE.md allows yellow twice per screen, and one passage can carry
    // eleven of these markers.
    assert.ok(!/--color-yellow/.test(rule(".prose-question .q-num")));
  });
});

describe("the underlined portion", () => {
  test("it is underlined with text-decoration, so it follows a line break", () => {
    // A border-bottom would draw one flat line under the whole box, so an
    // eleven-word run wrapping on a 375px phone - which is normal - would be
    // underlined wrongly.
    const u = rule(".prose-question u");
    assert.match(u, /text-decoration:\s*underline/);
    assert.ok(!/border-bottom/.test(u), "a border cannot follow wrapped text");
  });

  test("the underline clears the descenders", () => {
    assert.match(rule(".prose-question u"), /text-underline-offset/);
  });
});
