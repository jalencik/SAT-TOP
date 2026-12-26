import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// WHY THE NEXT QUESTION PAINTS INSTANTLY AND THEN SITS THERE WITH A HOLE IN
// IT WHERE THE GRAPH SHOULD BE.
//
// QuestionScreen already prefetches the next question's DATA BUNDLE 900ms
// after the current one settles, so pressing Next usually costs no round trip
// at all - the stem, the choices and the highlights are already in hand and
// React paints them in the same frame. Every PICTURE in that question then
// starts from nothing.
//
// MEASURED 2026-09-10 against the live bucket
// (oppisobicgggxeyhmfym.supabase.co/storage/v1/object/public/question-images),
// from a desktop connection in Warsaw - so these are a floor, not what a
// student on Uzbek mobile data pays:
//
//   COLD, a fresh connection each time (5 runs):
//     total 0.639 / 0.741 / 0.664 / 0.729 / 0.669 s
//     of which the handshake (TCP + TLS) alone was 0.435 - 0.512 s
//   WARM, the same connection reused for the next three figures:
//     total 0.473 / 0.407 / 0.452 s, and no handshake at all
//
// So a figure costs 0.4s to 0.75s HERE, and the earlier measurement on a real
// connection put it at 1.11s cold and 0.22s warm. Either way it is ROUND
// TRIPS, not bytes: the whole bank of 4,163 images is 4.5 MB, about a
// kilobyte a picture. A prefetched figure costs the student the same bytes,
// but pays for them while they are still reading, and the <img> that
// eventually renders is served from the browser's cache instead of the wire.
//
// Those objects carry `Cache-Control: public, max-age=3600` today (read off
// the live bucket on 2026-09-10; scripts/import-questions.ts now uploads
// 2592000, which takes effect per figure at its next import), so a warmed
// figure is genuinely still there a few seconds later when the student
// presses Next, rather than something the browser threw away in between.
//
// WHAT THIS FILE GUARDS. Not "is it faster" - a test cannot measure that -
// but the four decisions that make a speculative fetch safe to ship to a
// student paying for every megabyte:
//
//   1. ONE question ahead, never a window. Two ahead doubles the speculative
//      bytes and halves the odds the student ever reaches them.
//   2. No extra round trip spent LEARNING the URLs. The pictures are read out
//      of a bundle that is already in hand.
//   3. Data Saver and 2g switch it off completely.
//   4. It is bounded and it is low priority, so it cannot crowd out the
//      question the student is looking at right now.
//
// Source-text checks, for the reason tests/a11y.test.ts gives: under the
// react-server condition this runner imposes, a module that calls useState
// cannot be imported, so QuestionScreen is read rather than run. The one
// exception is the URL pattern, which is lifted out of the source and
// actually executed below - a regex is the half of this that can be wrong in
// a way that reading it will not reveal.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true, so a file's line endings on disk depend on when git last
// materialised it, not on anything in its history. Assertions here span lines,
// so normalise on read - the same trap that turned
// tests/question-image-perf.test.ts red with globals.css untouched.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const screenSource = read("src/components/practice/QuestionScreen.tsx");
// Comments stripped before every "is this absent" assertion, or this file's
// own prose about what must not appear would satisfy the search for it.
const screen = stripComments(screenSource);

// A named span of the file, so an assertion about "the warming code" cannot
// be satisfied by something on the other side of this 2,000-line component.
function region(from: string, to: string): string {
  const start = screen.indexOf(from);
  assert.notEqual(start, -1, `QuestionScreen no longer contains "${from}"`);
  const end = screen.indexOf(to, start);
  assert.notEqual(end, -1, `"${to}" no longer follows "${from}" in QuestionScreen`);
  return screen.slice(start, end);
}

// One function's body, cut at its MATCHING closing brace.
function fnBody(name: string): string {
  const start = screen.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `QuestionScreen no longer contains ${name}`);
  const open = screen.indexOf("{\n", start);
  let depth = 0;
  for (let i = open; i < screen.length; i += 1) {
    if (screen[i] === "{") depth += 1;
    else if (screen[i] === "}") {
      depth -= 1;
      if (depth === 0) return screen.slice(start, i + 1);
    }
  }
  throw new Error(`${name} has no closing brace`);
}

describe("the next question's pictures are asked for before the student presses Next", () => {
  test("exactly one question ahead is warmed, never a window of several", () => {
    // A student on a metered Uzbek mobile plan pays for every speculative
    // byte. One ahead is the only depth where the odds of reaching the
    // question are near certain - they are already reading the one before it.
    // Two ahead doubles the bytes and is reached only if they answer the next
    // one too.
    assert.match(screen, /questionIds\[index \+ 1\]/);
    assert.doesNotMatch(
      screen,
      /questionIds\[index \+ [2-9]\]/,
      "something is prefetching past the immediate next question"
    );
  });

  test("nothing is fetched early just to learn where the pictures are", () => {
    // The rule that keeps this honest: the URLs are read out of a bundle that
    // is ALREADY in hand - either the one the prefetch fetched for its own
    // sake, or one already sitting in bundleCache.
    //
    // There used to be two getQuestionBundle calls, one in the load effect and
    // one in the prefetch, and that was itself a bug: neither knew about the
    // other, so a Next tapped while the prefetch was still on the wire sent the
    // same request a second time. Now there is ONE call site, inside
    // loadBundle, and every caller goes through it. What it is asked for is
    // pinned instead: the question being moved to (targetId, in goTo), the
    // question on screen (currentId, the load effect) and the one prefetch
    // (nextId). Anything else would be a round trip spent on reconnaissance.
    assert.equal(
      (screen.match(/getQuestionBundle\(/g) ?? []).length,
      1,
      "a second getQuestionBundle call appeared - every load must go through loadBundle"
    );
    const asked = [...screen.matchAll(/\bloadBundle\(([^)]*)\)/g)]
      .map((m) => m[1].trim())
      .filter((arg) => !arg.includes(":"));
    assert.ok(asked.length >= 3, "loadBundle is no longer what goTo, the load effect and the prefetch use");
    for (const arg of asked) {
      assert.ok(
        ["targetId", "currentId", "nextId"].includes(arg),
        `loadBundle(${arg}) - a question that is neither on screen, being moved to, nor the next one`
      );
    }
  });

  test("a question already on the wire is never asked for twice", () => {
    // Next 16 runs server actions one at a time. A Next tapped while the
    // prefetch was in flight used to queue a SECOND request for the same
    // question behind the first - up to three round trips for data that was
    // already arriving.
    const loader = fnBody("loadBundle");
    const cached = loader.indexOf("bundleCache.current.get(");
    const running = loader.indexOf("bundleRequests.current.get(");
    const request = loader.indexOf("getQuestionBundle(");
    assert.ok(cached !== -1 && cached < request, "the cache is not consulted before asking the server");
    assert.ok(running !== -1 && running < request, "a request in flight is not reused");
  });

  test("a prefetch that lands after the student moved on is still kept", () => {
    // The old .then checked `if (cancelled) return;` BEFORE writing the cache,
    // and moving on is exactly what cancels it - so the bundle most likely to
    // be needed next was thrown away the moment it arrived. Only the picture
    // warming may be skipped once the student has moved; the data is kept.
    const loader = fnBody("loadBundle");
    assert.match(loader, /bundleCache\.current\.set\(/, "the loader no longer caches what it fetched");
    assert.doesNotMatch(loader, /cancelled/, "the cache write depends on whether anyone is still waiting");
  });

  test("a failed request is forgotten, so Try again really asks again", () => {
    // A rejected promise left in the in-flight map would be handed straight
    // back to every later caller, and the student could never recover.
    const loader = fnBody("loadBundle");
    assert.match(loader, /bundleRequests\.current\.get\(id\) === request\) bundleRequests\.current\.delete\(id\)/);
  });

  test("Data Saver and a 2g connection switch it off completely", () => {
    // navigator.connection does not exist on every engine, so it is
    // feature-detected and its ABSENCE means "go ahead". Turning the prefetch
    // off for a browser that simply does not report a connection type would
    // punish iPhones for an API Chrome happens to have.
    const gate = region("function mayWarmFigures", "\n}");
    assert.match(gate, /saveData/, "Data Saver is not consulted");
    assert.match(gate, /"slow-2g"/, "slow-2g is not consulted");
    assert.match(gate, /"2g"/, "2g is not consulted");
    assert.match(
      gate,
      /connection[\s\S]*?return true/,
      "a browser with no navigator.connection must still get the prefetch"
    );
  });

  test("the explanation's pictures are not warmed, because the panel loads closed", () => {
    // setExplanationExpanded(false) runs on every question load, so a
    // rationale figure is bytes for a panel the student has not opened and may
    // never open. The three fields QuestionBody paints on arrival are the
    // three that get warmed.
    const collect = region("function figureSources", "\n}");
    assert.match(collect, /stimulusHtml/);
    assert.match(collect, /stemHtml/);
    assert.match(collect, /choices/);
    assert.doesNotMatch(
      collect,
      /rationaleHtml/,
      "the rationale's figures are being fetched for a panel that loads collapsed"
    );
  });

  test("a data: URI is never sent to the network", () => {
    // scripts/import-questions.ts leaves the original data-URI in the HTML
    // whenever a storage upload failed, so this is a real row in the bank and
    // not a hypothetical. Those bytes are already in the payload; asking the
    // network for them would be a second copy of something we are holding.
    const collect = region("function figureSources", "\n}");
    assert.match(collect, /https\?/, "the collector does not restrict itself to http(s) URLs");
  });

  test("it is bounded, deduplicated, and low priority", () => {
    // Bounded: the worst question in the bank carries 10 <img>s, so the
    // ceiling never bites today - it is there so a bad import cannot turn one
    // Next press into fifty requests on a phone.
    // Deduplicated: moving back and forth across a run must not re-request a
    // figure this screen has already asked for.
    // Low priority: the current question's own figures, and every tap on it,
    // outrank a picture for a question nobody is looking at yet.
    assert.match(screen, /MAX_WARMED_FIGURES\s*=\s*\d+/);
    assert.match(screen, /warmedFigures/, "there is no record of what has already been warmed");
    assert.match(screen, /fetchPriority\s*=\s*"low"/);
  });

  test("it runs on the same delay as the bundle prefetch, not during the current render", () => {
    // The warming lives inside the existing setTimeout, after the bundle has
    // resolved. Nothing about it can run while the student is still waiting
    // for the question in front of them to become tappable.
    const effect = region("const nextId = questionIds[index + 1]", "}, [index, questionIds]);");
    assert.match(effect, /setTimeout\(/);
    assert.match(effect, /\b350\b/);
    assert.doesNotMatch(effect, /await /, "the prefetch effect awaits something");
  });
});

describe("the pattern that finds a picture in a question's HTML", () => {
  // THE ONE PART OF THIS THAT CANNOT BE CHECKED BY READING IT. Lifted out of
  // the source and executed, against the two <img> shapes the bank actually
  // holds. Counted 2026-09-10 over questions/questions.db, every <img> in
  // every question's stimulus, stem, choices and rationale:
  //
  //   4,053  <img align= role= class= src= alt=>       inline formula glyphs
  //     110  <img src= alt= width= height=>            real figures
  //   -----
  //   4,163  and no third shape at all.
  //
  // Note where `src` sits in the first shape: FOURTH. A pattern anchored on
  // `<img src=` would find the 110 figures and miss all 4,053 formulas, and
  // reading the code would not tell you that.
  const declaration = screenSource.match(/const FIGURE_SRC = \/(.+)\/([a-z]*);/);
  assert.ok(declaration, "QuestionScreen no longer declares FIGURE_SRC as a regex literal");
  const [, body, flags] = declaration;
  const found = (html: string) => [...html.matchAll(new RegExp(body, flags))].map((m) => m[1]);

  const BUCKET =
    "https://oppisobicgggxeyhmfym.supabase.co/storage/v1/object/public/question-images";

  test("it finds the 110 real figures, where src comes first", () => {
    const html = `<p>The graph shows.</p><img src="${BUCKET}/03422a73/stimulus-0.webp" alt="A scatterplot" width="480" height="370">`;
    assert.deepEqual(found(html), [`${BUCKET}/03422a73/stimulus-0.webp`]);
  });

  test("it finds the 4,053 formula glyphs, where src is the fourth attribute", () => {
    const html = `<p>Solve <img align="middle" role="math" class="math-img" src="${BUCKET}/016d3534/stem-0.webp" alt="one half y equals 4"> for y.</p>`;
    assert.deepEqual(found(html), [`${BUCKET}/016d3534/stem-0.webp`]);
  });

  test("it finds every picture in a question, not just the first", () => {
    const html =
      `<img src="${BUCKET}/q/stem-0.webp" alt="a" width="10" height="10">` +
      `<img class="math-img" src="${BUCKET}/q/stem-1.webp" alt="b">` +
      `<img src='${BUCKET}/q/stem-2.webp' alt='c'>`;
    assert.deepEqual(found(html), [
      `${BUCKET}/q/stem-0.webp`,
      `${BUCKET}/q/stem-1.webp`,
      `${BUCKET}/q/stem-2.webp`,
    ]);
  });

  test("it is not fooled by the word src outside an img tag", () => {
    // The bank's HTML is the College Board's own markup and it carries plenty
    // of prose. A pattern that matched on `src=` alone would pick up a
    // <source>, an <iframe>, or the letters in a sentence.
    const html = `<p>The src attribute is not an image.</p><source src="${BUCKET}/nope.webp">`;
    assert.deepEqual(found(html), []);
  });

  test("it returns nothing for a question with no pictures at all", () => {
    // 2,841 of the 3,290 rows in the export carry no image anywhere, so the
    // common case must cost one regex pass and zero requests.
    assert.deepEqual(found("<p>Which choice best states the main idea?</p>"), []);
  });
});
