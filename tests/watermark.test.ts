import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE SAT TOP WATERMARK: a screenshot of a question says where it came from.
//
// The owner's students send each other screenshots of questions, and he wants
// those pictures to carry the SAT TOP name. The mark is one block at the end of
// globals.css. It hangs off three hooks that live in OTHER files, so the way it
// breaks is silently: someone renames a class or an id, every screen still
// works, and the mark is simply gone. That is what most of this file is for.
//
// The rest holds the promises that make a mark over a timed exam acceptable: it
// never takes a tap, never becomes page text, never sits on a menu, and never
// costs a question its contrast.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true, so normalise - see tests/question-figure-paint.test.ts.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");

const SURFACE = ".exam-surface:not(.exam-surface *)";
const HOOKS = [SURFACE, ".paper-passage", '[id^="paper-question-"]'];

// The body of the first rule whose selector list is exactly `selectors`.
function rule(selectors: string[], from = 0): string {
  const at = css.indexOf(`${selectors.join(",\n")} {`, from);
  assert.notEqual(at, -1, `globals.css has no rule for ${selectors.join(", ")}`);
  return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
}

const encoded = (() => {
  const found = css.match(/--watermark: url\("data:image\/svg\+xml,([^"]+)"\)/);
  assert.ok(found, "globals.css no longer defines --watermark as an inline picture");
  return found[1];
})();
const picture = decodeURIComponent(encoded);

describe("the watermark is on every screen that draws a question", () => {
  const mark = rule(HOOKS.map((hook) => `${hook}::after`));

  test("one rule draws it on all three hooks", () => {
    assert.match(mark, /background: var\(--watermark\)/);
    assert.match(mark, /position: absolute/);
    assert.match(mark, /inset: 0/);
  });

  // Fullscreen hides everything outside the element that went fullscreen, so
  // the mark has to hang off THAT element and not off something around it.
  for (const file of ["src/components/practice/QuestionScreen.tsx", "src/components/mock/ExamScreen.tsx"]) {
    test(`${path.basename(file)}: the element that goes fullscreen is the one that is marked`, () => {
      assert.match(
        read(file),
        /ref=\{containerRef\}(?:(?!<\w)[\s\S])*?className=(?:"|\{`)exam-surface /,
        "the fullscreen element is no longer an .exam-surface, so the mark is gone in fullscreen"
      );
    });
  }

  // On the mock review QuestionBody is the box that scrolls, and a mark inside
  // a scrolling box leaves the screen with it. Its parent holds still.
  test("the mock review: the box around the question carries the mark", () => {
    const still = ".min-h-full:has(> .exam-surface)";
    assert.match(
      read("src/app/app/mocks/[sessionId]/review/[n]/page.tsx"),
      /<div className="flex min-h-full flex-col">[\s\S]*<MockReviewQuestion/
    );
    assert.match(read("src/components/mock/MockReviewQuestion.tsx"), /return \(\s*<QuestionBody/);
    assert.match(read("src/components/practice/QuestionBody.tsx"), /className=\{`exam-surface [^`]*overflow-y-auto/);
    assert.match(rule([still]), /position: relative/);
    assert.match(rule([`${still}::after`]), /background: var\(--watermark\)/);
    assert.match(rule([".min-h-full > .exam-surface::after"]), /content: none/, "two marks on top of each other");
  });

  test("past papers still carry their hooks", () => {
    assert.match(read("src/components/practice/PastPaperRunner.tsx"), /className="[^"]*\bpaper-passage\b/);
    assert.match(read("src/components/practice/PaperSectionView.tsx"), /id=\{`paper-question-\$\{/);
  });

  // `fixed` is a Tailwind utility. Unlayered CSS beats it, and the exam would
  // stop covering the screen.
  test("making a surface positioned cannot unfix the exam", () => {
    const layer = css.lastIndexOf("@layer components {", css.indexOf("position: relative", css.indexOf("--watermark")));
    assert.notEqual(layer, -1);
    assert.match(rule([SURFACE, `  ${HOOKS[2]}`], layer), /position: relative/);
  });
});

describe("the watermark says who, and where to find them", () => {
  test("the picture is whole and names the site and the channel", () => {
    // A browser stops reading at a plain # and draws nothing without the
    // namespace. Both slips look fine once decoded, so look before decoding.
    assert.doesNotMatch(encoded, /#/, "write %23 in the picture, never a plain #");
    assert.match(picture, /^<svg xmlns='http:\/\/www\.w3\.org\/2000\/svg'[^>]*>[\s\S]*<\/svg>$/);
    assert.match(picture, />satop\.uz · t\.me\/SAT_Top<\/text>/);
  });
});

describe("the watermark stays out of the student's way", () => {
  const marks = [rule(HOOKS.map((hook) => `${hook}::after`)), rule([".min-h-full:has(> .exam-surface)::after"])];

  test("it never takes a tap or a text selection", () => {
    for (const mark of marks) assert.match(mark, /pointer-events: none/);
  });

  // Saved highlights are addressed by character offset over the passage's text.
  test("it adds no words to the page", () => {
    for (const mark of marks) assert.match(mark, /content: "";/);
  });

  test("it has no z-index, so menus, the calculator and dialogs stay on top", () => {
    for (const mark of [...marks, rule([`${SURFACE}::after`])]) assert.doesNotMatch(mark, /z-index/);
  });

  test("a student who asks for more contrast gets no mark", () => {
    assert.match(css, /@media \(prefers-contrast: more\) \{\s*:root \{\s*--watermark: none;/);
  });
});

describe("a question keeps its contrast under the watermark", () => {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: number[], b: number[]) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  const ink = channels(picture.match(/fill='(#[0-9a-f]{6})'/)![1]);
  const alpha = Number(picture.match(/opacity='([\d.]+)'/)![1]);
  const under = (rgb: number[]) => rgb.map((v, i) => v * (1 - alpha) + ink[i] * alpha);

  const tokens = (block: string) => (name: string) => channels(block.match(new RegExp(`--color-${name}: (#[0-9a-f]{6})`))![1]);
  const themes = {
    dark: tokens(css.slice(css.indexOf("@theme {"))),
    light: tokens(css.slice(css.indexOf(':root[data-theme="light"] {'))),
  };

  for (const [theme, token] of Object.entries(themes)) {
    for (const ground of ["canvas", "surface"]) {
      test(`${theme} theme, on ${ground}`, () => {
        const plain = token(ground);
        const marked = under(plain);
        assert.ok(ratio(marked, plain) >= 1.2, `the mark is too faint to see: ${ratio(marked, plain).toFixed(2)}:1`);
        // text is the passage and the question; text-2 is the answer choices.
        for (const name of ["text", "text-2"]) {
          // The stroke may tint the letter as well as the ground, or only the ground.
          const worst = Math.min(ratio(under(token(name)), marked), ratio(token(name), marked));
          assert.ok(worst >= 4.5, `${name} drops to ${worst.toFixed(2)}:1 under the mark`);
        }
      });
    }

    // A highlighter already costs a passage contrast, so the mark on top of one
    // is the worst case there is. Its floor is lower, and it is written down.
    test(`${theme} theme, on a yellow highlight`, () => {
      const marker = channels(css.match(/--color-marker-yellow: (#[0-9a-f]{6})/)![1]);
      const wash = Number(css.match(/\.annotation-highlight \{[^}]*?background: color-mix\(in srgb, var\(--annotation-ink\) (\d+)%/)![1]) / 100;
      const marked = under(token("canvas").map((v, i) => v * (1 - wash) + marker[i] * wash));
      const worst = Math.min(ratio(under(token("text")), marked), ratio(token("text"), marked));
      assert.ok(worst >= 4.3, `a highlighted passage drops to ${worst.toFixed(2)}:1 under the mark`);
    });
  }
});
