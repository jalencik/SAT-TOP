import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// WHY A QUESTION'S PICTURE ARRIVES AS A SHEET OF WHITE PAPER, AND WHY IT
// STOPPED.
//
// The owner, 2026-09-10, three complaints in a row and all of them about the
// same screen:
//
//   "for some question it is taking too much time in loading"
//   "even answer choices for the ones that used to be in a white paper"
//   "by default, those kind of things or small images background black, you
//    know which can be changed through settings section, it should stay
//    inherently black"
//
// His screenshot is a Geometry question whose figure is a WHITE RECTANGLE with
// a black-on-white graph inside it, sitting on the #0A0C10 canvas.
//
// THE MEASUREMENT THAT SETTLES WHAT THE FILTER IS ALLOWED TO DO.
// Every raster figure in the bank was decoded and counted on 2026-09-10
// (questions/questions.db, the same 4,163 images the storage bucket holds):
//
//   110 figure <img>s.  ALL 110 fully opaque - not one carries a transparent
//                       pixel - and all 110 have a near-white dominant
//                       background, measured rgb(248,248,248). That white
//                       paper IS the white slab in the screenshot; it is baked
//                       into the picture, it is not our plate.
//     0 of the 110      carry a genuinely coloured region (>0.5% of pixels
//                       saturated above 0.35). Not one scatterplot, not one
//                       shaded region, not one coloured trend line.
//   266 inline <svg> figures, none with a background rect of its own - those
//                       are the ones the white plate exists for - and between
//                       them exactly TWO non-grey inks in the whole bank:
//                       `#176` teal (2 uses) and `red` (17 uses).
//
//   Both survive `invert(1) hue-rotate(180deg)` with a MEASURED HUE DRIFT OF
//   0 DEGREES: rgb(17,119,102) -> rgb(80,182,165), still teal; rgb(255,0,0) ->
//   rgb(255,146,146), still red. Lighter, which is the point - they are being
//   drawn on black now.
//
// So the treatment does not need a "which figures may be inverted" rule,
// because the class it would damage - a figure whose colour carries meaning -
// does not exist in this bank. That is a fact about the data, not a promise
// about the filter, so it is written down here where the next person will find
// it if the bank ever changes.
//
// WHAT ACTUALLY CHANGED. The dark-figures filter already existed and already
// shipped - it was a switch in Settings that defaulted to OFF. This pass flips
// the default: `light` becomes the thing a student opts INTO, and the shipped
// state is the one the owner asked for. Nothing about the filter itself moved.
//
// THE SECOND HALF: the question-to-question transition. Read the transition
// block below for why it is an attribute tick and not a React key.
//
// Source-text and CSS-rule checks, for the reason tests/a11y.test.ts gives:
// under the react-server condition this runner imposes, a module that calls
// useState cannot be imported, so these two components are read, not run.

const ROOT = path.resolve(__dirname, "..");

// NORMALISED, BECAUSE THE SELECTORS BELOW SPAN LINES.
// core.autocrlf=true, so what is on disk depends on when git last materialised
// the file. A multi-line selector written with \n cannot be found in a file
// stored with \r\n - that exact trap turned tests/question-image-perf.test.ts
// red this week with globals.css byte-identical in git's eyes.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const css = read("src/app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
const questionBody = stripComments(read("src/components/practice/QuestionBody.tsx"));
const answerChoice = stripComments(read("src/components/practice/AnswerChoice.tsx"));
// The three files that decide what a figure looks like BEFORE any CSS runs:
// the pre-paint script that sets the attribute, the switch that writes the
// browser copy, and the account copy that outranks both.
const layout = stripComments(read("src/app/layout.tsx"));
const toggle = stripComments(read("src/components/app/FigureThemeToggle.tsx"));
const profile = stripComments(read("src/lib/profile.ts"));

// The blocking script in <head>, as it is actually shipped to the browser.
const prePaintScript = (() => {
  const found = layout.match(/__html:\s*`([\s\S]*?)`/);
  assert.ok(found, "the root layout no longer ships a pre-paint theme script");
  return found[1];
})();

// The declarations of the first rule whose selector list contains `selector`.
// Deliberately dumb - comments are already gone and no rule in this file nests
// - so a failure here means the rule moved, not that the parser missed it.
// Same helper as tests/question-image-perf.test.ts, on purpose: two files
// reading the same stylesheet two different ways is how they start disagreeing.
function declarations(selector: string): string {
  const at = css.indexOf(selector);
  assert.notEqual(at, -1, `globals.css has no rule whose selector list contains "${selector}"`);
  const open = css.indexOf("{", at);
  const close = css.indexOf("}", open);
  assert.ok(open !== -1 && close !== -1, `unterminated rule for "${selector}"`);
  return css.slice(open + 1, close);
}

// Specificity as (ids, classes+attributes+pseudo-classes, types) - the only
// thing that decides which of two rules on the same element wins.
function specificity(selector: string): [number, number, number] {
  const inner = selector.replace(/:not\(([^)]*)\)/g, "$1");
  const ids = inner.match(/#[\w-]+/g)?.length ?? 0;
  const classes =
    (inner.match(/\.[\w-]+/g)?.length ?? 0) +
    (inner.match(/\[[^\]]*\]/g)?.length ?? 0) +
    (inner.match(/:(?!not\b)[\w-]+/g)?.length ?? 0);
  const types = inner.match(/(^|[\s>+~])[a-z][\w-]*/gi)?.length ?? 0;
  return [ids, classes, types];
}

const atLeast = (a: [number, number, number], b: [number, number, number]) =>
  a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] >= b[2];

// The opt-OUT selector. The whole flip lives in this one string: the ink is
// armed for a root that has NOT been told to draw figures light, rather than
// for one that has been told to draw them dark.
const DEFAULT_ON_SELECTOR = ':root:not([data-theme="light"]):not([data-figure-theme="light"])';

describe("a figure is dark on arrival, and white paper is what you switch to", () => {
  test("the ink is armed with no attribute on the page at all", () => {
    // A student who has never opened Settings has no data-figure-theme
    // anywhere - not on <html>, not in localStorage - so the default has to be
    // carried by the ABSENCE of the attribute. Keyed on :not([...="light"])
    // and not on :not([data-figure-theme]) so that a student who explicitly
    // chose dark, and therefore HAS the attribute, keeps it too.
    const ink = declarations(DEFAULT_ON_SELECTOR);
    assert.match(ink, /--figure-ink:\s*invert\(1\) hue-rotate\(180deg\)/);
  });

  test("the switch still switches, in both directions", () => {
    // Never ship a preference that silently does nothing. `light` turns the
    // ink off by failing the :not() above; `dark` turns it on even for a
    // student using the LIGHT site theme, which the default deliberately does
    // not cover.
    assert.match(css, /:root\[data-figure-theme="dark"\]/);
    assert.ok(
      css.includes(DEFAULT_ON_SELECTOR),
      "the default-on selector is gone, so figures are back to opt-in"
    );
  });

  test("the default does not follow a student onto the light canvas", () => {
    // :not([data-theme="light"]) is load-bearing. On the light theme the page
    // is #f2f4f8 and a College Board figure is already black on white - there
    // is nothing to fix, and inverting it would BE the bug.
    assert.ok(
      DEFAULT_ON_SELECTOR.includes(':not([data-theme="light"])'),
      "the default-on rule would invert figures on the light canvas too"
    );
  });

  test("the plate and frame under the filter are still the pre-inverted pair", () => {
    // They are painted on the same element the filter runs on, so what is
    // declared here is what gets inverted: #ebebeb arrives as #141414 (one
    // notch off --color-surface) and #a3a3a3 as #5c5c5c. Declaring the values
    // the student should END UP seeing would show them the opposite.
    const ink = declarations(DEFAULT_ON_SELECTOR);
    assert.match(ink, /--color-figure-plate:\s*#ebebeb/);
    assert.match(ink, /--color-figure-frame:\s*#a3a3a3/);
  });

  test("nothing but the ink variable reaches a figure", () => {
    // The card rule is the single place --figure-ink is consumed for a
    // question figure. If a second filter ever appeared on the same element
    // the inversion would double back on itself and the white slab would
    // return, in a rule nobody was looking at.
    const card = declarations(".prose-question svg,\n.prose-question img");
    assert.match(card, /filter:\s*var\(--figure-ink, none\)/);
    assert.equal(
      (css.match(/filter:\s*var\(--figure-ink/g) ?? []).length,
      3,
      "the figure card, the zoom plate and the settings preview are the only three consumers"
    );
  });

  test("a picture that has not landed still paints nothing bright", () => {
    // The pending rule is INSIDE the filter, so any colour written there
    // arrives on screen inverted - a dark value would land as a bright one,
    // i.e. as the same white slab this whole pass is about. transparent is
    // the only value that is right on both sides of the filter.
    const pending = declarations(
      ".question-figures img:not([data-img-loaded]),\n.choice-figures img:not([data-img-loaded])"
    );
    assert.match(pending, /background-color:\s*transparent/);
    assert.doesNotMatch(
      pending,
      /#[0-9a-fA-F]{3,8}|rgb|hsl|var\(--color/,
      "a colour here is inverted before the student sees it"
    );
  });
});

describe("an inline formula is a glyph, not a figure, and does not follow the switch", () => {
  test("the 4,053 formula images opt out of the ink by value, not by specificity", () => {
    // Set on the ELEMENT so it beats the :root value through the custom
    // property cascade. Written as `filter: none` at this strength it would
    // have killed the dark-SITE-theme invert in the next rule instead.
    const carveOut = declarations(
      ".prose-question .math-container img,\n.prose-question img.math-img"
    );
    assert.match(carveOut, /--figure-ink:\s*none/);
  });

  test("the site theme still decides how a formula is drawn", () => {
    assert.match(css, /:root\[data-theme="dark"\] \.prose-question img\.math-img/);
  });
});

describe("an answer choice's picture is treated exactly like a stem's", () => {
  test("the choice host carries prose-question, which is what the filter keys on", () => {
    // .choice-figures alone reaches NOTHING: the only rule that carries
    // `filter: var(--figure-ink)` is `.prose-question svg, .prose-question
    // img`. Drop prose-question off this span and every answer-choice graph in
    // the bank - 48 of them, four on each of 12 math questions - goes back to
    // being a white slab inside a dark option box, with the stem's figure
    // directly above it correctly dark.
    assert.match(answerChoice, /className="prose-question choice-figures /);
  });

  test("no choice-only rule paints or filters a figure on its own", () => {
    // .choice-figures does appear in this file - it is half of both
    // pending-state selector lists - and that is fine, because every one of
    // those lists names .question-figures in the same breath. What must never
    // appear is a rule that gives an answer choice its OWN plate or its own
    // filter, because that is a second place for the two halves of the same
    // question to drift apart, and the owner would see it as "the graph above
    // is black but the four under it are white".
    const rules = [...css.matchAll(/([^{}]*\.choice-figures[^{}]*)\{([^{}]*)\}/g)];
    assert.ok(rules.length > 0, ".choice-figures has no rules at all");
    for (const [, selector, body] of rules) {
      assert.match(
        selector,
        /\.question-figures/,
        `"${selector.trim()}" has no .question-figures twin in the same selector list`
      );
      assert.doesNotMatch(
        body,
        /--figure-ink|filter\s*:/,
        `"${selector.trim()}" gives an answer choice an ink of its own`
      );
    }
  });
});

describe("the question-to-question transition", () => {
  // WHY AN ATTRIBUTE TICK AND NOT A REACT KEY.
  //
  // QuestionBody is NOT remounted between questions - its own scroll-reset
  // effect exists precisely because the panes persist - so there is no mount
  // for a CSS animation to hang off. A `key` would create one, at the cost of
  // tearing down and rebuilding the passage, the stem and every answer choice
  // on every Next, which is work added to the exact moment the owner says is
  // too slow.
  //
  // A CSS animation restarts when its animation-NAME changes and at no other
  // time, so the two rules below carry two identical-but-differently-named
  // keyframes and the component flips one attribute between them. Zero React
  // tree churn, zero DOM churn, one attribute write.
  const TICK_A = '.animate-question-in[data-question-tick="0"]';
  const TICK_B = '.animate-question-in[data-question-tick="1"]';

  test("both panes animate, and they are the panes whose content changes", () => {
    // The passage on the left and the stem/choices on the right. headerBar and
    // actionBar sit OUTSIDE the animated box on purpose - Previous, Next and
    // the timer must not blink every time a question changes.
    assert.equal(
      (questionBody.match(/animate-question-in/g) ?? []).length,
      2,
      "the passage pane and the answer pane are the two that carry it"
    );
    assert.match(questionBody, /data-question-tick=\{questionTick\}/);
  });

  test("the tick flips on a new question and on nothing else", () => {
    // Flipped in the render-time reset branch that already resets the split -
    // React's documented way to react to a changed prop - so it cannot fire on
    // a re-render caused by picking an answer or dragging the divider.
    const branch = questionBody.slice(questionBody.indexOf("if (splitOwnerId !== question.id)"));
    assert.match(
      branch.slice(0, 400),
      /setQuestionTick\(/,
      "the tick is not flipped where the question actually changes"
    );
  });

  test("the two rules really do carry two different keyframes", () => {
    const a = declarations(TICK_A);
    const b = declarations(TICK_B);
    const nameOf = (decl: string) => decl.match(/animation:\s*([\w-]+)/)?.[1];
    assert.ok(nameOf(a), `no animation on ${TICK_A}`);
    assert.notEqual(
      nameOf(a),
      nameOf(b),
      "same animation-name on both ticks means the second question does not animate at all"
    );
    for (const name of [nameOf(a), nameOf(b)]) {
      assert.match(css, new RegExp(`@keyframes ${name}\\b`), `@keyframes ${name} is missing`);
    }
  });

  test("it is over inside 150ms", () => {
    for (const sel of [TICK_A, TICK_B]) {
      const ms = Number(declarations(sel).match(/animation:[^;]*?(\d+)ms/)?.[1]);
      assert.ok(Number.isFinite(ms), `no duration in ms on ${sel}`);
      assert.ok(ms <= 150, `${sel} runs for ${ms}ms, over the 150ms budget`);
    }
  });

  test("it cannot delay a tap, because it only ever touches opacity", () => {
    // A transform would move a 44px target under a thumb that is already
    // travelling; visibility or pointer-events would make the question briefly
    // untappable. Opacity does neither - the element is hit-testable at
    // opacity 0.
    const a = declarations(TICK_A);
    const name = a.match(/animation:\s*([\w-]+)/)?.[1] ?? "";
    for (const kf of [name, declarations(TICK_B).match(/animation:\s*([\w-]+)/)?.[1] ?? ""]) {
      const at = css.indexOf(`@keyframes ${kf}`);
      assert.notEqual(at, -1);
      const body = css.slice(at, css.indexOf("\n}", at));
      assert.match(body, /opacity/);
      assert.doesNotMatch(
        body,
        /transform|visibility|pointer-events|width|height|margin|padding|display/,
        `@keyframes ${kf} moves or hides something a student may already be tapping`
      );
    }
  });

  test("prefers-reduced-motion switches it off BY NAME, and outranks the ticks", () => {
    // globals.css nulls .animate-ring, .animate-rise, .animate-pop,
    // .animate-spin, .animate-mountain-fill, .animate-loader-appear,
    // .animate-fade-in, .animate-scale-in and .animate-slide-in-right by name.
    // An animation those rules cannot see is a bug, and a gate that loses on
    // specificity to the rule it is gating is the same bug wearing a hat: the
    // tick rules are two compound parts each, so a bare `.animate-question-in`
    // here would never win.
    const gates = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/g)];
    const gate = gates.find((g) => g[1].includes("animate-question-in"));
    assert.ok(gate, ".animate-question-in is not switched off under prefers-reduced-motion");
    assert.match(gate[1], /animation:\s*none/);
    const gateSelector = gate[1].slice(0, gate[1].indexOf("{")).trim().replace(/,$/, "");
    assert.ok(
      atLeast(specificity(gateSelector), specificity(TICK_A)),
      `"${gateSelector}" is weaker than "${TICK_A}", so reduced motion loses`
    );
  });
});

describe("nothing stored means DARK, in every place that resolves the value", () => {
  // The CSS default is only one of three answers to "what does this student
  // see", and it is the last one consulted. Before it there is a blocking
  // script that may stamp an attribute onto <html>, and behind both there is
  // an account row. All three have to agree that absent means dark, or the
  // flip of 2026-09-10 is a coin toss decided by whichever one speaks first.

  test("the pre-paint script stamps an attribute only for the two words it knows", () => {
    // ABSENT OR UNRECOGNISED MUST SET NOTHING. The stylesheet's default is
    // keyed on the ABSENCE of data-figure-theme="light", so the one way this
    // script can break the shipped default is by writing an attribute for a
    // value it does not understand. It writes only for the literal 'light' and
    // the literal 'dark'; anything else - empty, missing, 'auto', a value from
    // some future version - falls through and the stylesheet decides.
    const figureBranch = prePaintScript.slice(prePaintScript.indexOf("data-figure-theme") - 200);
    assert.match(
      prePaintScript,
      /f==='light'\|\|f==='dark'/,
      "the figure-theme branch no longer gates on the two known words"
    );
    assert.ok(
      figureBranch.includes("setAttribute('data-figure-theme',f)"),
      "the script writes something other than the value it just checked"
    );
    assert.doesNotMatch(
      prePaintScript,
      /data-figure-theme['"],'light'/,
      "the script hardcodes a light default onto the page"
    );
  });

  test("the account copy narrows an unknown value to dark, not to light", () => {
    // profiles.figure_theme is NOT NULL and check-constrained to the two
    // words, but lib/profile.ts still has to pick a side for a row it cannot
    // read, and which side it picks IS the default for every student whose
    // browser has nothing stored. It was the other way round when light was
    // the shipped default; reversing the switch without reversing this would
    // have left the account quietly voting light for ever.
    assert.match(
      profile,
      /figure_theme === "light" \? "light" : "dark"/,
      "an unreadable figure_theme no longer resolves to dark"
    );
  });

  test("the three answers agree, so no screen can disagree with another", () => {
    // Stated as one assertion because the failure this guards against is not
    // any single file being wrong - it is two of them being right in
    // different directions, which shows up as "Settings says dark and my
    // questions are white" and is invisible in any one file on its own.
    assert.ok(
      css.includes(DEFAULT_ON_SELECTOR),
      "the stylesheet's no-attribute default is no longer the inverting one"
    );
    assert.match(prePaintScript, /f==='light'\|\|f==='dark'/);
    assert.match(profile, /figure_theme === "light" \? "light" : "dark"/);
  });
});

describe("a browser that stored 'light' before the flip does not get to keep it", () => {
  // THE BUG THIS CLOSES, in the words of the person who would report it:
  // "Settings says dark figures are on and every question is still white."
  //
  // Light was the shipped default until 2026-09-10, and FigureThemeToggle
  // wrote that default out as an explicit 'light' into localStorage the first
  // time a student opened Settings. The account rows were all backfilled to
  // 'dark' (20260910200000), and the stylesheet now defaults to dark - but the
  // pre-paint script reads localStorage, finds that pre-flip 'light', stamps
  // data-figure-theme="light" onto <html> before the first frame, and the
  // student's questions stay on white cards on every screen. Nothing in the
  // app rewrites that copy until they happen to open Settings again.
  //
  // THE FIX IS A VERSION ON THE KEY, and the reason it has to be a version
  // rather than a one-off "ignore light once" rule is the sentence the
  // migration ends on: from 2026-09-10, a stored 'light' means a student
  // chose it. A rule that discarded 'light' would keep discarding the real
  // choices made from now on. A new key discards the old value exactly once -
  // there is nothing under the new name yet - and then never interferes again.
  const key = toggle.match(/const STORAGE_KEY = "([^"]+)"/)?.[1] ?? "";

  test("the key carries a version, so the pre-flip value lives under a name nothing reads", () => {
    assert.ok(key, "FigureThemeToggle no longer declares STORAGE_KEY");
    assert.match(
      key,
      /^sat-top-figure-theme-v[2-9]\d*$/,
      `"${key}" is not a versioned figure-theme key, so a pre-flip 'light' is still read`
    );
  });

  test("the script that runs before first paint reads the versioned key and nothing else", () => {
    // The whole defect was one getItem. A fallback to the old key "so nobody
    // loses their setting" would restore the bug in full.
    assert.ok(
      prePaintScript.includes(`getItem('${key}')`),
      "the pre-paint script reads a different key than the switch writes"
    );
    assert.ok(
      !prePaintScript.includes("getItem('sat-top-figure-theme')"),
      "the pre-paint script still reads the pre-flip key"
    );
  });

  test("the stale value is cleared rather than left to confuse the next person", () => {
    // Not required for correctness - nothing reads it any more - but a dead
    // key sitting in devtools next to a live one is exactly the thing that
    // sends the next person looking in the wrong place, which is the failure
    // mode CLAUDE.md is written against.
    assert.ok(
      prePaintScript.includes("removeItem('sat-top-figure-theme')"),
      "the pre-flip key is left in every student's browser for ever"
    );
  });

  test("a choice made AFTER the flip is written under the versioned key, so it is permanent", () => {
    // The half that is easy to get wrong: bumping the key in the reader and
    // not in the writer would mean the switch saves to a name nothing reads,
    // and a student who genuinely wants the white card would find it gone on
    // every reload with no way to make it stick.
    const writer = toggle.slice(toggle.indexOf("export function applyFigureTheme"));
    assert.match(writer.slice(0, 400), /localStorage\.setItem\(STORAGE_KEY, theme\)/);
    assert.ok(
      !toggle.includes('"sat-top-figure-theme"'),
      "the switch still writes the pre-flip key somewhere"
    );
  });
});

describe("the switch's help text describes the switch as it is now", () => {
  // A control that is already ON, above a sentence explaining what turning it
  // on would do, is worse than no help text at all - it tells the student the
  // opposite of what they are looking at. The wording was reversed on
  // 2026-09-10 along with the default; this is what stops it drifting back.
  const help = (() => {
    const at = toggle.indexOf('id="figure-theme-help"');
    assert.notEqual(at, -1, "the help paragraph lost its id, so aria-describedby points at nothing");
    return toggle.slice(at, toggle.indexOf("</p>", at)).replace(/\s+/g, " ");
  })();

  test("it says how to turn the setting OFF, because it ships on", () => {
    assert.match(help, /Turn this off/i, "the help text does not say how to undo the default");
  });

  test("it never offers to turn on something that is already on", () => {
    assert.doesNotMatch(
      help,
      /turn (this|it) on/i,
      "the help text describes the pre-2026-09-10 direction"
    );
  });

  test("it describes the shipped state as the dark one", () => {
    // Present tense, about what the student is looking at right now - not
    // "this draws them light on dark instead", which describes a state they
    // would first have to reach.
    assert.match(help, /are drawn light on dark/i);
    assert.match(help, /white card/i, "the help text does not say what the other state is");
  });

  test("the preview caption names both states, so the switch is never ambiguous", () => {
    assert.match(toggle, /Preview: dark figures are on\./);
    assert.match(toggle, /Preview: figures on the white card\./);
  });
});
