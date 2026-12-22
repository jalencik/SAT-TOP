import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// THE SAT TOP WATERMARK: a screenshot of a question says where it came from.
//
// The owner's students send each other screenshots of questions, and he wants
// those pictures to carry the SAT TOP name. The mark is one block of
// globals.css. It hangs off two classes that are set in OTHER files, so the way
// it breaks is silently: someone renames a class, every screen still works, and
// the mark is simply gone. That is what the first part of this file is for.
//
// The rest holds the promises that make a mark over a timed exam acceptable: it
// never takes a tap, never becomes page text, never sits on a menu, and never
// costs a question its contrast.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true, so normalize - see tests/question-figure-paint.test.ts.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const withoutComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");

const HOOKS = ["question-page", "explanation-page"];

// The body of the first rule whose selector list is exactly `selectors`.
function rule(selectors: string[], indent = ""): string {
  const at = css.indexOf(`\n${selectors.map((s) => indent + s).join(",\n")} {`);
  assert.notEqual(at, -1, `globals.css has no rule for ${selectors.join(", ")}`);
  return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
}
const mark = () => rule(HOOKS.map((hook) => `.${hook}::after`));

const encoded = (() => {
  const found = css.match(/--watermark: url\("data:image\/svg\+xml,([^"]+)"\)/);
  assert.ok(found, "globals.css no longer defines --watermark as an inline picture");
  return found[1];
})();
const picture = decodeURIComponent(encoded);

// Every component, so a new question screen cannot be missed.
const components = readdirSync(path.join(ROOT, "src"), { recursive: true, encoding: "utf8" })
  .map((file) => `src/${file.replace(/\\/g, "/")}`)
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => ({ file, src: withoutComments(read(file)) }));
const source = (file: string) => {
  const found = components.find((c) => c.file === file);
  assert.ok(found, `${file} is gone`);
  return found.src;
};
const filesWith = (pattern: RegExp) =>
  components
    .filter(({ src }) => pattern.test(src))
    .map(({ file }) => file)
    .sort();

// The <div> around `marker`, from its opening tag to its own closing tag, which
// stands at the same indentation.
function box(src: string, marker: RegExp): { tag: string; html: string } {
  const at = src.search(marker);
  assert.notEqual(at, -1, `nothing matches ${marker}`);
  const start = src.lastIndexOf("<div", at);
  const indent = src.slice(src.lastIndexOf("\n", start) + 1, start);
  const close = `\n${indent}</div>`;
  const end = src.indexOf(close, at);
  assert.ok(/^ *$/.test(indent) && end !== -1, `the <div> with ${marker} never closes`);
  const html = src.slice(start, end + close.length);
  return { tag: html.slice(0, html.search(/[^=]>/) + 2), html };
}

const QUESTION_PAGE = /className="question-page /;
const REVIEW = "src/app/app/mocks/[sessionId]/review/[n]/page.tsx";
// The screen, the box that covers the whole of it, and what draws the question.
const SCREENS = [
  ["practice", "src/components/practice/QuestionScreen.tsx", /ref=\{containerRef\}/, "QuestionBody"],
  ["the mock exam", "src/components/mock/ExamScreen.tsx", /ref=\{containerRef\}/, "QuestionBody"],
  ["the mock review", REVIEW, /data-paper="page"/, "MockReviewQuestion"],
  ["Past Papers", "src/components/practice/PastPaperRunner.tsx", /ref=\{containerRef\}/, "PaperSectionView"],
] as const;

describe("the watermark is on every screen that draws a question", () => {
  test("one rule draws it on both hooks, over the whole of the box", () => {
    assert.match(mark(), /background: var\(--watermark\)/);
    assert.match(mark(), /position: absolute/);
    assert.match(mark(), /inset: 0/);
    // Without this the mark would measure itself against some box further out.
    assert.match(rule(HOOKS.map((hook) => `.${hook}`), "  "), /position: relative/);
  });

  test("no screen draws a question without it", () => {
    assert.deepEqual(filesWith(QUESTION_PAGE), SCREENS.map(([, file]) => file).sort());
    // MockReviewQuestion passes the question on to QuestionBody, and stands on
    // the page of the mock review.
    assert.deepEqual(
      filesWith(/<(QuestionBody|PaperSectionView|MockReviewQuestion)\b/),
      [...SCREENS.map(([, file]) => file as string), "src/components/mock/MockReviewQuestion.tsx"].sort(),
      "a new screen draws questions: give the box around them className question-page and add it here"
    );
  });

  for (const [name, file, whole, question] of SCREENS) {
    // Full screen hides everything outside the element that went full screen,
    // so the mark has to be INSIDE it and not on something around it.
    test(`${name}: the mark is inside the box that covers the screen, with the question`, () => {
      const screen = box(source(file), whole);
      assert.match(screen.tag, /\bfixed inset-0\b/);
      const page = box(screen.html, QUESTION_PAGE);
      assert.match(page.html, new RegExp(`<${question}\\b`), "the question is outside the box with the mark");
    });

    // A mark inside a scrolling box leaves the screen with it.
    test(`${name}: the box with the mark holds still`, () => {
      assert.doesNotMatch(box(source(file), QUESTION_PAGE).tag, /\boverflow-(?:y-|x-)?(?:auto|scroll)\b/);
    });
  }

  test("the official explanation carries its own where it covers the page", () => {
    assert.deepEqual(filesWith(/className="explanation-page /), ["src/components/practice/ExplanationPanel.tsx"]);
    const panel = source("src/components/practice/ExplanationPanel.tsx");
    const page = box(panel, /className="explanation-page /);
    assert.doesNotMatch(page.tag, /\boverflow-/, "the mark would scroll away with the words");
    assert.match(page.html, /<OfficialExplanation\b/);
    // The mock review shows the same explanation on the question's own page.
    for (const file of filesWith(/<OfficialExplanation\b/)) {
      if (file.endsWith("ExplanationPanel.tsx")) continue;
      assert.match(box(source(file), QUESTION_PAGE).html, /<OfficialExplanation\b/, `${file} has no mark on it`);
    }
  });

  test("on a computer it stands on the marked page, and there are not two marks", () => {
    // 64rem is `lg`, where the panel stops covering the screen.
    assert.match(css, /@media \(min-width: 64rem\) \{\s*\.explanation-page::after \{\s*content: none;/);
    assert.match(source("src/components/practice/ExplanationPanel.tsx"), /\bfixed inset-0\b[^"]*\blg:static\b/);
    for (const file of filesWith(/<ExplanationPanel\b/)) {
      assert.match(box(source(file), QUESTION_PAGE).html, /<ExplanationPanel\b/, `${file} has no mark on it`);
    }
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
  test("it never takes a tap or a text selection", () => {
    assert.match(mark(), /pointer-events: none/);
  });

  // Saved highlights are addressed by character offset over the passage's text.
  test("it adds no words to the page", () => {
    assert.match(mark(), /content: "";/);
  });

  test("it has no z-index, so menus, the calculator and dialogs stay on top", () => {
    const rules = [...css.matchAll(/([^{}]*\.(?:question|explanation)-page\b[^{}]*)\{([^{}]*)\}/g)];
    assert.equal(rules.length, 3, "a new rule about the mark: read it, then count it here");
    for (const [, selector, body] of rules) assert.doesNotMatch(body, /z-index/, selector.trim());
    for (const [, file] of SCREENS) assert.doesNotMatch(box(source(file), QUESTION_PAGE).tag, /\bz-/);
  });

  test("a student who asks for more contrast gets no mark", () => {
    assert.match(css, /@media \(prefers-contrast: more\) \{\s*:root \{\s*--watermark: none;/);
  });
});

describe("a question keeps its contrast under the watermark", () => {
  const FLOOR = 4.5;
  type Rgb = number[];

  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const luminance = (rgb: Rgb) => {
    const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: Rgb, b: Rgb) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const over = (ground: Rgb, ink: Rgb, strength: number) => ground.map((v, i) => v * (1 - strength) + ink[i] * strength);

  const INK = channels(picture.match(/fill='(#[0-9a-f]{6})'/)![1]);
  const STRENGTH = Number(picture.match(/opacity='([\d.]+)'/)![1]);
  const marked = (rgb: Rgb) => over(rgb, INK, STRENGTH);
  // The stroke may tint the letter as well as the ground, or only the ground.
  const worst = (words: Rgb, ground: Rgb) =>
    Math.min(ratio(marked(words), marked(ground)), ratio(words, marked(ground)));

  // Every body in globals.css under exactly this selector list, joined: a set
  // of colors is stated in more than one place (pink stands apart).
  const bodies = (selectors: string) =>
    [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
      .filter(([, selector]) => selector.replace(/^[\s\S]*;/, "").trim() === selectors)
      .map(([, , body]) => body)
      .join("\n");
  const PAGE = ':root:not([data-page="dark"]) [data-paper="page"]';
  const SHARED = bodies("@theme");
  const PAPER = bodies(`[data-paper="book"],\n${PAGE}`);

  // A token of a set, followed through var(--color-...) to its hex.
  const tokens = (...blocks: string[]) => {
    const find = (name: string): Rgb => {
      for (const block of [...blocks, SHARED]) {
        const values = [...block.matchAll(new RegExp(`--color-${name}:\\s*([^;]+);`, "g"))];
        if (values.length === 0) continue;
        const value = values[values.length - 1][1].trim();
        const other = value.match(/^var\(--color-([\w-]+)\)$/);
        if (other) return find(other[1]);
        assert.match(value, /^#[0-9a-f]{6}$/, `--color-${name} is ${value}`);
        return channels(value);
      }
      assert.fail(`no set names --color-${name}`);
    };
    const has = (name: string) => [...blocks, SHARED].some((block) => block.includes(`--color-${name}:`));
    return Object.assign(find, { has });
  };

  const NAVY = tokens(
    bodies(`[data-theme="dark"],\n[data-bar],\n:root[data-page="dark"] [data-paper="page"]`)
  );
  const SETS = {
    "the navy app and the dark page": NAVY,
    "the light theme": tokens(bodies(':root[data-theme="light"]')),
    "the white question page": tokens(bodies(PAGE), PAPER),
    "the paper of a book": tokens(bodies('[data-paper="book"],\n[data-paper="book"] [data-bar]'), PAPER),
  };

  for (const [name, token] of Object.entries(SETS)) {
    for (const ground of ["canvas", "surface"]) {
      test(`${name}: words on ${ground}`, () => {
        const plain = token(ground);
        const seen = ratio(marked(plain), plain);
        assert.ok(seen >= 1.2, `the mark is too faint to see: ${seen.toFixed(2)}:1`);
        for (const words of ["text", "text-2"]) {
          const least = worst(token(words), plain);
          assert.ok(least >= FLOOR, `${words} drops to ${least.toFixed(2)}:1 under the mark`);
        }
      });
    }
  }

  // The four looks of an answer choice - see BOX in AnswerChoice.tsx. The two
  // washes stand on the page. The light theme is not here: a question is never
  // drawn in it.
  const looks = source("src/components/practice/AnswerChoice.tsx").match(/const BOX[\s\S]*?\n\};/)![0];
  for (const name of ["the navy app and the dark page", "the white question page", "the paper of a book"] as const) {
    test(`${name}: the words of an answer, in each of its looks`, () => {
      const token = SETS[name];
      const found = [...looks.matchAll(/^ {2}(\w+): "([^"]+)"/gm)];
      assert.deepEqual(found.map(([, look]) => look), ["neutral", "picked", "correct", "incorrect"]);
      const low = found.flatMap(([, look, classes]) => {
        const words = classes.match(/(?:^| )text-([\w-]+)/)![1];
        const [, fill, wash] = classes.match(/(?:^| )bg-([\w-]+)(?:\/(\d+))?/)!;
        const ground = wash ? over(token("canvas"), token(fill), Number(wash) / 100) : token(fill);
        const least = worst(token(words), ground);
        return least >= FLOOR ? [] : [`${look}: ${least.toFixed(2)}:1`];
      });
      assert.deepEqual(low, [], "an answer is hard to read where the mark crosses it");
    });
  }

  // A highlighter already costs a passage contrast, so the mark on top of one is
  // the worst case there is.
  //
  // How strong a highlight is where a student sees it: of the rules in
  // globals.css that match there, the one with the most conditions, and the
  // later one of two equals.
  type Place = { theme?: "light"; page?: "dark"; paper?: "page" | "book" };
  const strengthAt = (place: Place) => {
    let best = { conditions: -1, strength: NaN };
    for (const [, list, body] of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      const wash = body.match(/background: color-mix\(in srgb, var\(--annotation-ink\) (\d+)%, transparent\)/);
      if (!wash) continue;
      for (const selector of list.split(",").map((part) => part.trim())) {
        const where = selector.match(/^(.*?) ?\.annotation-highlight$/);
        assert.ok(where, `a highlight has a strength under ${selector}, which this file cannot read`);
        const conditions = [...where[1].matchAll(/(:not\()?\[data-(theme|page|paper)="(\w+)"\]/g)];
        const holds = conditions.every(
          ([, not, about, value]) => (place[about as keyof Place] === value) === (not === undefined)
        );
        const count = (where[1].includes(":root") ? 1 : 0) + conditions.length;
        if (holds && count >= best.conditions) best = { conditions: count, strength: Number(wash[1]) / 100 };
      }
    }
    assert.ok(best.strength > 0, "a highlight has no strength here");
    return best.strength;
  };

  // The question page and the app have a color each. So a student in the light
  // theme can have a dark page, and the other way round.
  for (const [name, set, places] of [
    ["the dark page", "the navy app and the dark page", [{ page: "dark", paper: "page" }]],
    [
      "the dark page of a student in the light theme",
      "the navy app and the dark page",
      [{ theme: "light", page: "dark", paper: "page" }],
    ],
    ["the light theme", "the light theme", [{ theme: "light" }]],
    ["the white question page", "the white question page", [{ paper: "page" }, { theme: "light", paper: "page" }]],
    [
      "the paper of a book",
      "the paper of a book",
      [{ paper: "book" }, { theme: "light", paper: "book" }, { page: "dark", paper: "book" }],
    ],
  ] as [string, keyof typeof SETS, Place[]][]) {
    test(`${name}: a highlighted passage, in all three pens`, () => {
      const token = SETS[set];
      const low = ["yellow", "blue", "pink"].flatMap((pen) => {
        // var(--color-a) or var(--color-a, var(--color-b)): the second one is
        // for a set that has no a. The blue pen is written that way, because a
        // book's own --color-blue is the printed orange.
        const [, first, second] = bodies(`.annotation-highlight[data-colour="${pen}"]`).match(
          /--annotation-ink: var\(--color-([\w-]+)(?:, var\(--color-([\w-]+)\))?\)/
        )!;
        const ink = second && !token.has(first) ? second : first;
        const least = Math.min(
          ...places.map((place) => worst(token("text"), over(token("canvas"), token(ink), strengthAt(place))))
        );
        return least >= FLOOR ? [] : [`${pen}: ${least.toFixed(2)}:1`];
      });
      assert.deepEqual(low, [], "a highlighted passage is hard to read where the mark crosses it");
    });
  }
});
