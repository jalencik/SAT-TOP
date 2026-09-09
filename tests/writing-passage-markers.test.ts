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

// ---------------------------------------------------------------------------
// A NUMBER MARKED IN THE PASSAGE THAT NO QUESTION ANSWERS TO.
//
// Readers were told to drop a question they could not transcribe rather than
// guess at it. That is the right instruction and it leaves a mark behind: the
// passage is transcribed whole, so it still carries the numbered box for a
// question the file does not have. 18 across the paper bank are missing this
// way, nearly all of them graph questions.
//
// 2017-01 Writing passage 1 is the worst of them - it marks 5 and 6 over
// underlined words, and neither question exists. On screen that was a blue
// chip identical to every answerable one, so a student hunted for a question
// that was never there and could not tell whether the paper skipped it or the
// app had lost their work.
//
// Fixed in the RENDERER, not the data (CLAUDE.md #8): the passage is faithful,
// and the numbering has to stay so a student comparing against a real printed
// paper finds the same numbers.

const view = readFileSync(
  path.join(ROOT, "src/components/practice/PaperSectionView.tsx"),
  "utf8"
);

describe("a question the transcription could not supply is shown as absent", () => {
  test("the view works out which marked numbers have no question", () => {
    assert.match(view, /const present = new Set\(questions\.map\(\(q\) => q\.position\)\)/);
    assert.match(view, /const absent = markedInPassage\.filter/);
  });

  test("their markers are re-tagged rather than removed", () => {
    // Removed, the passage would stop matching the printed paper. Left alone,
    // they look answerable.
    assert.match(view, /q-num q-num-absent/);
    assert.doesNotMatch(
      view,
      /passageHtml\.replace\(\/<span class="q-num">[^/]*\/g, ""\)/,
      "the marker must not be deleted from the passage"
    );
  });

  test("the student is told which ones, in words", () => {
    assert.match(view, /is not included here/);
    assert.match(view, /are not included here/);
  });

  test("the absent marker is drawn differently from an answerable one", () => {
    const rule = /\.prose-question \.q-num-absent\s*\{([^}]*)\}/.exec(css);
    assert.ok(rule, "globals.css has no .q-num-absent rule, so it looks identical to a real one");
    assert.match(rule[1], /background:\s*transparent/);
    assert.ok(!/#[0-9a-fA-F]{3,8}/.test(rule[1]), "raw hex in a component-level rule");
  });
});
