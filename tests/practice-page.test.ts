import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync as readFileSyncRaw } from "node:fs";
import path from "node:path";

// Regression tests for the practice surface and the two error frames. Each
// guards a specific thing that was wrong on 2026-09-05:
//
//   * the landing hero's `sizes` was in CSS pixels but written as if it were
//     device pixels, so DPR-2/3 phones fetched the full 83.5 KB source;
//   * reloading a FINISHED run's URL silently started a fresh, unfiltered,
//     untimed 25-question session nobody asked for;
//   * the navigator grid squeezed its buttons to ~41px at 320px wide;
//   * the filter screen's Start bar was pinned to an expanded sidebar;
//   * there was no not-found.tsx or global-error.tsx, so production 404s and
//     root-layout crashes showed Next's own frame.
//
// Page and component modules cannot be imported here - under the
// react-server condition React has no createContext and every one of these
// pulls in a client component - so the page-level facts are asserted from
// source text, comments stripped. See tests/seo.test.ts for the pattern.

// NORMALISED ON READ, BECAUSE THE ASSERTIONS BELOW SLICE ON NEWLINES.
//
// This repo is core.autocrlf=true, so whether a working-tree file holds Unix
// or Windows line endings depends on when git last materialised it, not on
// anything in its history. Several assertions here find a function and then
// cut its body at a literal newline-brace-newline marker; in a Windows-ending
// file that marker does not exist, indexOf returns -1, the body becomes three
// characters, and the test fails against code that is perfectly correct.
//
// That is exactly what happened: a git checkout of another branch rewrote the
// tree, QuestionScreen.tsx stayed byte-identical in gits eyes, and two tests
// went red over a file nobody had touched. Normalising at the single point
// every assertion reads through fixes all of them at once.
const ROOT = path.resolve(__dirname, "..");
const readFileSync = (p: string, ..._rest: unknown[]): string =>
  readFileSyncRaw(p, "utf8").split("\r\n").join("\n");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("landing hero image sizes", () => {
  // Next's defaults, from node_modules/next/dist/shared/lib/image-config.js.
  // next.config.ts overrides neither list.
  const DEVICE_SIZES = [640, 750, 828, 1080, 1200, 1920, 2048, 3840];
  const IMAGE_SIZES = [16, 32, 48, 64, 96, 128, 256, 384];

  // The srcset Next emits for a `sizes` attribute, per getWidths() in
  // get-img-props.js: when `sizes` contains any vw value, the candidates are
  // every configured width at or above deviceSizes[0] x (smallest vw / 100).
  function srcsetWidths(sizes: string): number[] {
    const all = [...DEVICE_SIZES, ...IMAGE_SIZES].sort((a, b) => a - b);
    const percents = [...sizes.matchAll(/(^|\s)(1?\d?\d)vw/g)].map((m) => Number(m[2]));
    if (percents.length === 0) return all;
    const smallest = Math.min(...percents) / 100;
    return all.filter((w) => w >= DEVICE_SIZES[0] * smallest);
  }

  // What the browser picks: the smallest candidate whose width covers the
  // slot in DEVICE pixels, i.e. sizes (CSS px) x devicePixelRatio.
  function pick(widths: number[], slotCssPx: number, dpr: number): number {
    const need = slotCssPx * dpr;
    return widths.find((w) => w >= need) ?? widths[widths.length - 1];
  }

  const src = stripComments(read("src/components/landing/Hero.tsx"));
  const sizesMatch = src.match(/sizes="(\(max-width: 768px\) (\d+)px, 100vw)"/);

  test("keeps the two-slot shape: a fixed phone slot below 768px, 100vw above", () => {
    assert.ok(sizesMatch, "Hero.tsx must declare sizes=\"(max-width: 768px) <N>px, 100vw\"");
  });

  test("the phone slot never reaches past the 828w candidate at DPR 3", () => {
    assert.ok(sizesMatch);
    const phoneSlot = Number(sizesMatch[2]);
    const widths = srcsetWidths(sizesMatch[1]);
    assert.deepEqual(widths, DEVICE_SIZES, "100vw in sizes means the srcset is exactly deviceSizes");
    for (const viewport of [375, 414]) {
      for (const dpr of [1, 2, 3]) {
        const chosen = pick(widths, phoneSlot, dpr);
        assert.ok(
          chosen <= 828,
          `${viewport}px at DPR ${dpr}: sizes ${phoneSlot}px x ${dpr} = ${phoneSlot * dpr} selects ${chosen}w, must be <= 828w`
        );
      }
    }
  });

  test("the arithmetic that made 828px wrong: 828 CSS px at DPR 2 and 3 selects 1920w and 3840w", () => {
    const widths = srcsetWidths("(max-width: 768px) 828px, 100vw");
    assert.equal(pick(widths, 828, 2), 1920);
    assert.equal(pick(widths, 828, 3), 3840);
  });
});

describe("practice route: a finished or retired session id", () => {
  const src = stripComments(read("src/app/app/question-bank/[section]/practice/page.tsx"));

  test("redirects to the section's filter screen with a notice instead of drawing a new run", () => {
    assert.match(
      src,
      /if \(sid && !resumed\) \{\s*redirect\(`\/app\/question-bank\/\$\{section\}\?notice=finished`\);\s*\}/,
      "a sid that did not resolve must leave for the filter screen, not fall through to createPracticeSession"
    );
  });

  test("checks the sid before the fresh-start branch that creates a session", () => {
    const redirectAt = src.indexOf("?notice=finished");
    const createAt = src.indexOf("createPracticeSession(sec");
    assert.ok(redirectAt > 0 && createAt > 0);
    assert.ok(redirectAt < createAt, "the notice redirect must come before the session is created");
  });

  test("still resumes an active session by its id", () => {
    assert.match(src, /const resumed = sid \? await getResumableSession\(sid, sec\) : null;/);
  });
});

describe("filter screen (FilterTree)", () => {
  const src = read("src/components/practice/FilterTree.tsx");
  const code = stripComments(src);

  test("shows the finished-session notice when the URL carries ?notice=finished", () => {
    assert.match(code, /useSearchParams\(\)/);
    assert.match(code, /searchParams\.get\("notice"\) === "finished"/);
    assert.ok(
      src.includes("That session is finished - pick filters to start a new one."),
      "the notice text must match what the practice route's redirect promises"
    );
  });

  test("the Start bar tracks the sidebar at both of its widths", () => {
    // The bar is position: fixed, so it has to be told the sidebar's width,
    // and Sidebar exposes no attribute or CSS variable for its state - the
    // offset is keyed off the width class itself through an arbitrary variant.
    //
    // READ OFF Sidebar.tsx rather than hardcoded. The rail widened from w-64
    // to w-72 to fit the profile controls on one row, and a hardcoded
    // md:left-64 here would have left this bar 32px adrift of the rail with
    // nothing failing - it is a fixed element, so nothing else would notice.
    const sidebar = readFileSync(
      path.join(ROOT, "src/components/app/Sidebar.tsx"),
      "utf8"
    );
    const widths = /collapsed \? "w-(\d+)" : "w-(\d+)"/.exec(sidebar);
    assert.ok(widths, "cannot read the sidebar's two width classes");
    const [, collapsedW, expandedW] = widths;

    const bar = code.match(/className="fixed inset-x-0 bottom-14[^"]*"/)?.[0] ?? "";
    assert.ok(
      bar.includes(`md:left-${expandedW}`),
      `the sidebar is w-${expandedW} expanded, so the bar must start at md:left-${expandedW}`
    );
    assert.ok(
      bar.includes(`md:[nav.w-${collapsedW}~div_&]:left-${collapsedW}`),
      `collapsed the sidebar is w-${collapsedW}, so the bar must follow nav.w-${collapsedW}`
    );
  });
});

describe("question navigator grid at 320px", () => {
  const src = stripComments(read("src/components/practice/QuestionNavigator.tsx"));

  test("uses 5 columns by default, 6 from 360px, 8 from sm", () => {
    assert.match(src, /grid grid-cols-5 gap-2 min-\[360px\]:grid-cols-6 sm:grid-cols-8/);
  });

  test("the layout arithmetic keeps every box at or above 44px", () => {
    // The dialog is w-full max-w-lg with a 1px border each side and p-4, so
    // the grid's width is viewport - 2 - 32. gap-2 is 8px.
    const gridWidth = (viewport: number) => viewport - 2 - 32;
    const boxWidth = (viewport: number, cols: number) => (gridWidth(viewport) - (cols - 1) * 8) / cols;
    assert.ok(boxWidth(320, 5) >= 44, `5 cols at 320px: ${boxWidth(320, 5)}px`);
    assert.ok(boxWidth(320, 6) < 44, `6 cols at 320px would be ${boxWidth(320, 6)}px - the bug`);
    assert.ok(boxWidth(360, 6) >= 44, `6 cols at 360px: ${boxWidth(360, 6)}px`);
    assert.ok(boxWidth(375, 6) >= 44, `6 cols at 375px: ${boxWidth(375, 6)}px`);
    // sm is 640px; max-w-lg (512px) is the binding width from there on.
    assert.ok(boxWidth(512, 8) >= 44, `8 cols at max-w-lg: ${boxWidth(512, 8)}px`);
  });
});

describe("error frames", () => {
  test("not-found.tsx exists, is a server component, has one h1 and three 44px links", () => {
    assert.ok(existsSync(path.join(ROOT, "src/app/not-found.tsx")));
    const src = stripComments(read("src/app/not-found.tsx"));
    assert.doesNotMatch(src, /"use client"/);
    assert.equal((src.match(/<h1[\s>]/g) ?? []).length, 1);
    for (const href of ['href="/"', 'href="/sat-mavzulari"', 'href="/sign-in"']) {
      const link = src.slice(src.indexOf(href), src.indexOf(">", src.indexOf(href)));
      assert.ok(link.length > 0, `${href} must be present`);
      assert.ok(link.includes("min-h-11"), `${href} must be a 44px target`);
    }
    // Tokens, not raw hex: this file renders inside the root layout, so
    // globals.css is loaded and there is no excuse.
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,6}\b/);
  });

  test("global-error.tsx is a client component that owns html and body and offers reset", () => {
    assert.ok(existsSync(path.join(ROOT, "src/app/global-error.tsx")));
    const src = read("src/app/global-error.tsx");
    assert.ok(src.trimStart().startsWith('"use client"'));
    const code = stripComments(src);
    assert.match(code, /<html lang="en"/);
    assert.match(code, /<body/);
    assert.match(code, /onClick=\{reset\}/);
    assert.match(code, /min-height:\s*44px/);
    assert.match(code, /href="\/"/);
    // It cannot use Tailwind classes - globals.css is not loaded when the
    // root layout has failed - so the palette is inlined from CLAUDE.md.
    assert.match(code, /#0A0C10/i);
    assert.match(code, /#2450C7/i);
  });
});

// ---------------------------------------------------------------------------
// Leaving a question must not un-answer it (2026-09-06).
//
// Two defects, one cause: Next has never been gated on having pressed Check,
// and both the submit and the tally lived only inside handleCheck.
//
//   1. A typed grid-in answer was NEVER SENT. handleCheck is the only place
//      that submitted an SPR value, so a student who typed 3/4 and tapped
//      Next had it wiped by goTo and no question_attempts row was ever
//      written. Tapping an MCQ choice saves immediately, so the two question
//      types disagreed about what counts as answering - and the one that lost
//      the answer is the one with no tap to make.
//
//   2. An MCQ answer was SAVED BUT NOT COUNTED. handlePick wrote the attempt,
//      but only handleCheck called recordResult, so a student who picked and
//      moved on had the answer in the database and nowhere in the session
//      tally. The summary undercounted, the navigator drew the question as
//      unanswered, and recordCheckpoint wrote that undercount to the
//      Performance page permanently.
//
// Gating Next would have been the wrong fix: coming back to a question later
// is something students are meant to do. The answer is flushed on the way out
// instead.

describe("an answer survives tapping Next", () => {
  const screen = readFileSync(
    path.join(path.resolve(__dirname, ".."), "src/components/practice/QuestionScreen.tsx"),
    "utf8"
  );
  // Sliced to the MATCHING closing brace, not to a fixed number of characters.
  // A fixed window is how a source-text test quietly stops testing anything:
  // 3000 characters from the start of goTo runs past its end and into
  // handleAdvance, which also calls flushPendingAnswer - so "goTo flushes"
  // would have passed with the call deleted from goTo entirely.
  const fn = (name: string) => {
    const at = screen.search(new RegExp(`(async )?function ${name}\\(`));
    assert.notEqual(at, -1, `${name} not found`);
    const open = screen.indexOf("{", at);
    let depth = 0;
    for (let i = open; i < screen.length; i += 1) {
      if (screen[i] === "{") depth += 1;
      else if (screen[i] === "}") {
        depth -= 1;
        if (depth === 0) return screen.slice(at, i + 1);
      }
    }
    throw new Error(`${name} has no closing brace`);
  };

  test("each function body stops where the function does", () => {
    // Guards the guard. If this ever fails, every assertion below is reading
    // some other function's code and proving nothing about its own.
    assert.doesNotMatch(fn("goTo"), /function handleAdvance/);
    assert.doesNotMatch(fn("flushPendingAnswer"), /function goTo/);
    assert.doesNotMatch(fn("handleAdvance"), /function handleRestart/);
  });

  test("navigating away flushes whatever the student had entered", () => {
    // Delete this one line and a grid-in answer is silently discarded again.
    assert.match(
      fn("goTo"),
      /flushPendingAnswer\(\)/,
      "goTo backs Next, Previous and the question navigator - all three lose the answer without this"
    );
  });

  test("the grid-in path actually submits, not just records", () => {
    const flush = fn("flushPendingAnswer");
    assert.match(flush, /questionType === "spr"/);
    assert.match(
      flush,
      /saveAnswer\(q\.id, value\)/,
      "an SPR answer has never been written anywhere else; recording it locally would fix the tally and still lose the answer"
    );
    // A failed write must say so rather than let the student walk away
    // believing it was stored - CLAUDE.md non-negotiable #5.
    assert.match(flush, /setSaveFailure\(\{ questionId: q\.id, number: index \+ 1 \}\)/);
  });

  test("the recorded time belongs to the question that was answered", () => {
    // REGRESSION, found by attacking this session's own changes. Moving the
    // clock into a store made clock.questionSeconds() a LIVE read of a single
    // shared counter, and goTo deliberately does not await this function - it
    // calls clock.resetQuestion() and navigates while the submit is still in
    // flight. Reading the clock after the await therefore recorded however
    // long the student had been looking at the NEXT question. The old
    // `seconds` state was frozen per render and got this right by accident.
    const flush = fn("flushPendingAnswer");
    const readAt = flush.indexOf("const elapsed = clock.questionSeconds()");
    const awaitAt = flush.indexOf("await saveAnswer");
    assert.notEqual(readAt, -1, "the elapsed time must be captured, not read live");
    assert.notEqual(awaitAt, -1, "the write must still be awaited here, or this test proves nothing");
    assert.ok(readAt < awaitAt, "it must be captured BEFORE the write is awaited");
    assert.doesNotMatch(
      flush,
      /seconds: clock\.questionSeconds\(\)/,
      "reading the live clock when the promise resolves times the wrong question"
    );
  });

  test("a late save failure cannot paint an error over the next question", () => {
    // REGRESSION from the same change. goTo fires the flush without waiting,
    // so a dropped connection - the normal case on Uzbek mobile data -
    // resolves its catch AFTER the student has moved on. A bare boolean said
    // "that answer did not save" over the NEXT question, which had saved
    // fine, and could even overwrite a successful save there with a false
    // alarm. Tagged with the question id, exactly like loadFailure above it,
    // so the warning cannot outlive the thing it describes.
    assert.match(
      screen,
      /useState<\{ questionId: string; number: number \} \| null>/,
      "the failure has to carry WHICH question, and the number to call it by"
    );
    assert.doesNotMatch(screen, /\bsaveFailed\b/, "the untagged boolean must be gone entirely");
  });

  test("and it is still visible after the student has moved on", () => {
    // The opposite mistake, which the first version of this fix made.
    // Rendering the banner ONLY when it matched the current question made it
    // unreachable: goTo advances the index before the fire-and-forget flush
    // can reject, so a dropped answer went completely silent. Correct
    // attribution and invisibility are both wrong - it has to name the
    // question, wherever the student happens to be standing.
    assert.doesNotMatch(
      screen,
      /\{saveFailure\?\.questionId === currentId && \(/,
      "gating the render on the current question hides every navigation-time failure"
    );
    assert.match(screen, /\{saveFailure && \(/);
    assert.match(screen, /Question \{saveFailure\.number\}: that answer did not save\./);
  });

  test("and the student can act on it in one tap", () => {
    // Honest but unactionable is not good enough on a phone. The banner
    // correctly stays on every question until the answer is actually given
    // again - so without a way back to that question, it is a nag the student
    // can only clear by hunting for it by hand.
    assert.match(screen, /onClick=\{\(\) => goTo\(saveFailure\.number - 1\)\}/);
    assert.match(screen, /Go to question \{saveFailure\.number\}/);
  });

  test("Past Papers flushes its grid-ins too", () => {
    // The bug this whole describe is about existed in TWO components, and was
    // fixed in one. PastPaperRunner has the identical shape: handleCheck is
    // the only place that submits an SPR value, typing only touches a local
    // draft map (sprDraftsRef), and goToGroup navigates between passages without
    // flushing. Multiple choice was never affected there either, for the same
    // reason - a pick submits immediately - which is exactly what makes the
    // gap easy to miss.
    const runner = readFileSync(
      path.join(path.resolve(__dirname, ".."), "src/components/practice/PastPaperRunner.tsx"),
      "utf8"
    );
    // THE FIRST VERSION OF THIS FIX WAS DEAD CODE, and this test passed for it.
    //
    // It flushed on passage navigation. Measured on the live table:
    //   math : 174 questions, 39 grid-ins,   0 with a stimulus
    //   rw   : 250 questions,  0 grid-ins, 250 with a stimulus
    // Groups form from consecutive questions sharing a stimulus and the
    // passage nav only renders when groups.length > 1 - so a Math section is
    // always one group and never shows it, while grid-ins exist ONLY in Math.
    // The control that triggered the save and the answer type that needed
    // saving could never appear on the same screen.
    //
    // A source-text assertion cannot see that. It proved the function existed
    // and was called; it could not prove the call ever happens. That is the
    // limit of every test in this file and the reason this comment is here.
    //
    // Blur is the invariant that holds regardless of which controls the data
    // happens to render: a draft can only exist if the box was focused, and
    // every way out of it blurs it first.
    assert.match(runner, /async function flushDraft\(questionId: string\)/);
    assert.match(runner, /onSprBlur=\{\(id\) => void flushDraft\(id\)\}/);
    const view = readFileSync(
      path.join(path.resolve(__dirname, ".."), "src/components/practice/PaperSectionView.tsx"),
      "utf8"
    );
    assert.match(view, /onBlur=\{\(\) => onSprBlur\(q\.id\)\}/);

    // Kept as well, for a Math paper that ever arrives carrying a shared
    // figure - correct in advance rather than a bug waiting to be re-found.
    assert.match(runner, /async function flushGroupDrafts\(fromIndex: number\)/);
    assert.match(runner, /void flushGroupDrafts\(groupIndex\);/);

    // Recording the answer must not reveal the rationale for a question the
    // student never asked to be shown.
    const fn = runner.slice(
      runner.indexOf("async function flushDraft"),
      runner.indexOf("async function flushGroupDrafts")
    );
    assert.doesNotMatch(fn, /checked: true/);
  });

  test("an already-answered question is not re-recorded", () => {
    const flush = fn("flushPendingAnswer");
    // A question opened from Mistakes or Saved loads with checked = true (see
    // the bundle effect: setChecked(attempt.selectedChoice !== null)). Without
    // this guard, merely scrolling through them would write results for
    // attempts the student never touched in this session.
    assert.match(flush, /if \(!q \|\| checked\) return null/);
    // A choice the student crossed out themselves was never their answer.
    assert.match(flush, /eliminated\.has\(pendingChoice\)/);
  });

  test("the last question makes it into the permanent checkpoint", () => {
    const advance = fn("handleAdvance");
    // Fire-and-forget here would race: recordCheckpoint writes the row the
    // Performance page shows forever, and it reads the tally immediately.
    assert.match(advance, /await flushPendingAnswer\(\)/);
    // `results` in that closure is pre-flush state, so the row has to be
    // merged in explicitly rather than read back out of state.
    assert.match(advance, /const finalResults = flushed \? mergeResult\(results, flushed\) : results/);
    assert.match(
      advance,
      /finalResults\.map\(\(r\) => \(\{ questionId: r\.questionId, correct: r\.correct \}\)\)/,
      "the checkpoint must be written from the merged tally, not the stale one"
    );
  });
});

describe("the save warning is cleared by fixing it, not by ignoring it", () => {
  // Comment-stripped, because the comment explaining the old bug quotes the
  // old code verbatim - and a doesNotMatch against the raw file therefore
  // fails on the explanation rather than on the thing it explains.
  const screen = stripComments(read("src/components/practice/QuestionScreen.tsx"));

  test("clearing is scoped to the question the warning is about", () => {
    // The third way this same bug came back. An unconditional
    // setSaveFailure(null) in handlePick and handleCheck undid the fix from
    // one line away: question 5's grid-in fails on the way out, the banner
    // correctly names question 5, the student does the most natural thing
    // there is and answers question 6 - and answering 6 wiped the warning
    // about 5. The answer is still missing from the server and nothing says
    // so any more. That is the original silent loss, restored through the
    // clearing logic.
    assert.doesNotMatch(
      screen,
      /setSaveFailure\(null\)/,
      "an unconditional clear discards a warning about a different question"
    );
    assert.match(screen, /function clearSaveFailureFor\(questionId: string\)/);
    assert.match(
      screen,
      /setSaveFailure\(\(prev\) => \(prev && prev\.questionId !== questionId \? prev : null\)\)/
    );
  });

  test("both interaction paths use it", () => {
    // handlePick and handleCheck are the two places a student re-answers.
    assert.equal((screen.match(/clearSaveFailureFor\(question\.id\)/g) ?? []).length, 2);
  });
});

describe("a grid-in is written once, and is not lost when the phone takes over", () => {
  const runner = stripComments(read("src/components/practice/PastPaperRunner.tsx"));

  test("blur and Check share one write and one outcome", () => {
    // blur fires BEFORE a button's click - a mousedown moves focus off the
    // still-focused input - so typing a grid-in and tapping Check submitted
    // the same value TWICE, on the most common interaction this screen has.
    //
    // The duplicate round trip is the small half. The dangerous half: the two
    // calls could split, the blur's write succeeding and the Check's failing,
    // leaving the answer correctly stored on the server while the student was
    // shown "that answer did not save" and never got their reveal.
    assert.match(runner, /function saveAnswer\(\s*questionId: string,\s*value: string,\s*revealed = false\s*\)/);
    assert.match(runner, /if \(existing && existing\.value === key\) return existing\.run;/);
    // Both SPR callers must go through it, or the dedupe is decorative.
    // Check reveals; the blur flush does not - and that difference is part of
    // the key, so Check can never be served the flush's un-revealing write.
    assert.match(runner, /await saveAnswer\(id, draft, true\)/);
    assert.match(runner, /await saveAnswer\(questionId, draft\)/);
    assert.match(runner, /const key = `\$\{value\}::\$\{revealed\}`/);
  });

  test("a failed write is not remembered as done", () => {
    // Otherwise retrying the same value hands back the old rejection instead
    // of trying again - a student on a dropped connection could never recover.
    assert.match(runner, /pendingSaveRef\.current\[questionId\]\?\.run === run\) delete/);
  });

  test("a wrong answer flushed on blur still counts as an attempt", () => {
    // wrongChoices gates both the "Not quite - try another" badge and the
    // "Show the answer" escape hatch, which mean "a real attempt was made and
    // missed". Typing an answer and moving on is a real attempt. Without this
    // the state was half-updated - isCorrect said wrong, the screen said
    // nothing - and the student had earned a way out they could not see.
    const fn = runner.slice(
      runner.indexOf("async function flushDraft"),
      runner.indexOf("const flushAllDraftsRef")
    );
    assert.match(fn, /wrongChoices: already\.includes\(draft\) \? already : \[\.\.\.already, draft\]/);
  });

  test("backgrounding the browser flushes too", () => {
    // Element blur covers every exit inside the app. It does NOT fire when the
    // OS backgrounds the browser - app switch, screen lock, incoming call -
    // and on low-end Android a backgrounded tab is routinely discarded, which
    // remounts the component with sprDraftsRef empty and no warning, because
    // there was never a failed save.
    //
    // Not a save-on-unmount (CLAUDE.md rule 5): visibilitychange is something
    // the student did, and it fires while the page can still make the request.
    assert.match(runner, /document\.addEventListener\("visibilitychange", onVisibilityChange\)/);
    assert.match(runner, /document\.visibilityState === "hidden"\) flushAllDraftsRef\.current\(\)/);
    assert.match(runner, /document\.removeEventListener\("visibilitychange", onVisibilityChange\)/);
  });
});

describe("a wrong grid-in can actually be tried again", () => {
  const runner = stripComments(read("src/components/practice/PastPaperRunner.tsx"));

  test("the live draft wins over the stored answer", () => {
    // sprValueFor read selectedChoice FIRST, and ?? only falls through on
    // null/undefined - so the moment anything wrote that field, the controlled
    // input stopped accepting keystrokes: React reverted every character back
    // to the stored value on re-render. The student could not type a second
    // attempt at all, and their only way forward was "Show the answer" - which
    // defeats the whole "Not quite - try another" rule.
    //
    // The drafts are a ref now (a keystroke sets no runner state), so the
    // draft is read through `.current`.
    assert.match(
      runner,
      /sprValueFor=\{\(id\) => sprDraftsRef\.current\[id\] \?\? states\[id\]\?\.selectedChoice \?\? ""\}/
    );
  });

  test("a missed grid-in does not write selectedChoice", () => {
    // Same contract handleCheck already keeps: a grid-in has no option to
    // strike through, so a miss must leave the box open for another value.
    const fn = runner.slice(
      runner.indexOf("async function flushDraft"),
      runner.indexOf("const flushAllDraftsRef")
    );
    assert.match(fn, /\?\s*\{ selectedChoice: draft \}/);
    assert.doesNotMatch(
      fn,
      /updateState\(questionId, \{\s*selectedChoice: draft,/,
      "writing selectedChoice unconditionally is what froze the input"
    );
  });
});

describe("in Past Papers, only Check reveals the answer", () => {
  const runner = stripComments(read("src/components/practice/PastPaperRunner.tsx"));

  test("picking an option saves it and judges nothing", () => {
    // handlePick wrote isCorrect straight into state, and `solved` is derived
    // from it - so tapping the right option turned the choice green, revealed
    // the answer and locked the list BEFORE Check was ever pressed. The Check
    // pill then vanished, because AnswerChoiceList only shows it while the row
    // is unlocked. The owner saw the consequence: "why you are making first
    // question as inherent correct and showing me its explanation man, it
    // should be concealed".
    const fn = runner.slice(runner.indexOf("async function handlePick"), runner.indexOf("async function handleCheck"));
    assert.match(fn, /await submitSequenced\(id, label\);/);
    assert.doesNotMatch(
      fn,
      /updateState\(id, \{ isCorrect \}\)/,
      "a bare pick must not decide whether the answer is right"
    );
  });

  test("Check is what sets it, for both outcomes", () => {
    const fn = runner.slice(runner.indexOf("async function handleCheck"));
    // Matched loosely on purpose: what must hold is that Check is the only
    // place isCorrect is written for a multiple-choice question, not the exact
    // shape of the object it is written in. serverCorrect now travels beside
    // it, and pinning the literal made adding that field look like a
    // regression.
    assert.match(fn.slice(0, 2500), /updateState\(id, \{ isCorrect: true,[^}]*checked: true \}\)/);
    assert.match(fn.slice(0, 2500), /isCorrect: false,/);
  });
});

describe("switching subject in Past Papers costs two round trips, not four", () => {
  const lib = stripComments(read("src/lib/past-papers.ts"));

  test("the three reads that only need the sections run together", () => {
    // The owner: "when I am actually moving in between Math and English, it is
    // kinda lagging... no matter how many times I am clicking it is being
    // unclickable". Switching subject was a full server navigation into
    // listPastPaperSections, which waited for sections, THEN papers, THEN a
    // question count, THEN two more reads. Everything after the first depends
    // only on the sections and none of them writes anything.
    //
    // THE TWO READS NAMED HERE CHANGED, AND THE SUITE'S TITLE IS NOW HALF
    // RIGHT. Parallelising was the first fix and it was not enough - "it is
    // still lagging... specifically in between switching between math reading
    // and writing" - so the subject switch no longer reaches the server at all
    // (tests/past-papers-list.test.ts pins that). These reads still run once
    // per VISIT, and they still must not run one after another: the two
    // hand-typed-score reads became the two counted-result reads when the owner
    // deleted the typed score.
    const fn = lib.slice(lib.indexOf("export async function listPastPaperSections"));
    const parallel = fn.indexOf("await Promise.all([");
    assert.notEqual(parallel, -1, "the independent reads must be issued together");
    const block = fn.slice(parallel, parallel + 900);
    assert.match(block, /from\("past_papers"\)/);
    assert.match(block, /readMyPastPaperResults/);
    assert.match(block, /readSectionTakerCounts/);
  });

  test("the question count is paged, not capped at 1000", () => {
    // It asked for one row per question purely to count them. PostgREST caps
    // an unbounded select at 1000 with no error, so a growing bank would
    // quietly start reporting fewer questions than a section holds.
    const fn = lib.slice(lib.indexOf("export async function listPastPaperSections"));
    assert.match(fn.slice(0, 2500), /fetchAllRows<\{ section_id: string \}>/);
  });
});

describe("the paper's question number and section boundary", () => {
  const view = stripComments(read("src/components/practice/PaperSectionView.tsx"));
  const runner = stripComments(read("src/components/practice/PastPaperRunner.tsx"));

  test("the number box cannot shift the stem between 1, 9, 10 and 52", () => {
    // The printed paper sets each question number in a filled box with a rule
    // running to the column edge - that is what makes a page of questions
    // scannable. The failure mode to design out is a box that grows with the
    // digit count, because then the stem below slides sideways from question 9
    // to question 10.
    //
    // min-w-8 reserves two digits' width and tabular-nums makes every digit
    // the same width, so 1 and 52 occupy an identical box. shrink-0 stops the
    // rule beside it squeezing the number.
    // Anchored on the box's own class string, not on the first {q.position}
    // in the file - that one belongs to questionRange further up, and slicing
    // from it would test the wrong element entirely.
    const box = view.match(/className="flex h-7 min-w-8[^"]*"/);
    assert.ok(box, "the number box was not found");
    assert.match(box[0], /min-w-8/);
    assert.match(box[0], /tabular-nums/);
    assert.match(box[0], /shrink-0/);
  });

  test("a rule runs from the number, as the booklet draws it", () => {
    assert.match(view, /<span aria-hidden className="h-px min-w-4 flex-1 bg-divider" \/>/);
  });

  // The CONTINUE/STOP foot and the section links under it are now ONE bar at
  // the bottom of the paper (the owner: "There's too many things"). These pin
  // the printed paper's boundary inside that bar; tests/paper-mode-phone.test.ts
  // pins the gate on a chain that does not cover the whole test.
  const bar = (() => {
    const at = runner.indexOf('aria-label="Sections in this paper"');
    assert.ok(at > -1, "the bottom bar is gone");
    return runner.slice(at, runner.indexOf("</nav>", at));
  })();

  test("STOP appears only at the end of the section, never between passages", () => {
    // Page 361 of the source shows passage 1 of the June 2017 Reading Test
    // ending with CONTINUE, not STOP. A STOP after every passage would tell
    // the student the test had ended five times.
    const stop = bar.indexOf(">STOP<");
    assert.ok(stop > -1, "the printed paper's STOP is gone");
    const condition = bar.slice(bar.lastIndexOf("{", bar.lastIndexOf("sectionPosition", stop)), stop);
    assert.match(condition, /isLastGroup && sectionPosition === sectionTotal/);
  });

  test("every other passage ends with the way on - the CONTINUE made pressable", () => {
    // The old foot printed a CONTINUE arrow nobody could press, with the real
    // link one row below it. The filled button on the right of the bar is the
    // same instruction, and it does the thing it says.
    const right = bar.slice(bar.indexOf("justify-end"));
    assert.match(right, /\{nextSection\.label\} →/);
    assert.match(right, /bg-blue-button|className=\{barOn\}/);
  });

  test("no timing instruction on a screen with no clock", () => {
    // "If you finish before time is called..." is the booklet's sentence for a
    // timed room. This screen is untimed practice, so it was an instruction
    // about nothing - and "Do not turn to any other section" sat beside a
    // button whose job is to turn to the next one.
    assert.doesNotMatch(runner, /If you finish before time is called/);
    assert.doesNotMatch(runner, /Do not turn to any other section/);
  });
});

// "PRACTICE THIS SET AGAIN" SHOWED THE LAST QUESTION UNDER "QUESTION 1 OF N".
//
// goTo clears question/attempt/pendingChoice/sprValue/checked synchronously
// before the new question's fetch lands, and its own comment says exactly why:
// "the old stem, old picked choice and even a stale 'Correct'/'Not quite'
// banner stay on screen under the new question number."
//
// handleRestart set the index back to 0 and cleared none of it. Question 1's
// bundle was evicted from the cache when it was answered, so a real fetch runs
// - up to the 15s load timeout - and for that whole window the header, the
// progress dashes and the action bar read "1 of N" while the body still shows
// the LAST question, with the student's pick highlighted, the answer revealed
// and the green "Correct" banner up. On a set that yielded a single question,
// currentId never changes and it never clears at all.
describe("restarting a set does not leave the last question on screen", () => {
  const screen = read("src/components/practice/QuestionScreen.tsx");

  test("the two entry points share one clearing step", () => {
    // Extracted rather than copied: the bug was that goTo had the clearing and
    // handleRestart did not, so duplicating it is how this comes back.
    assert.match(
      screen,
      /function clearQuestionView\(\)/,
      "there is no shared clearing step",
    );
    const restart = screen.slice(screen.indexOf("function handleRestart"));
    assert.match(
      restart.slice(0, 1200),
      /clearQuestionView\(\)/,
      "handleRestart still leaves the previous question rendered",
    );
    const goTo = screen.slice(screen.indexOf("function goTo("));
    assert.match(goTo.slice(0, 2500), /clearQuestionView\(\)/, "goTo no longer clears");
  });

  test("restarting does not re-record the run it just finished", () => {
    // handleRestart must not flush: the run is over and already recorded.
    const restart = screen.slice(screen.indexOf("function handleRestart"));
    const body = restart.slice(0, restart.indexOf("\n  }\n"));
    assert.doesNotMatch(body, /flushPendingAnswer/, "a restart must not submit anything");
  });
});

// TWO WAYS THE QUESTION BANK COULD TRAP A STUDENT, both found by the launch
// audit on 2026-09-07.
describe("Check stays usable after a wrong grid-in", () => {
  const screen = read("src/components/practice/QuestionScreen.tsx");

  test("a miss on a grid-in does not latch `checked`", () => {
    // handleCheck opens with `if (!question || checked) return;`. setChecked(true)
    // ran unconditionally at the end, for BOTH branches - so a wrong grid-in
    // set checked and killed the button for that question for ever. The
    // student erases 3/4, types 0.75, presses Check, and nothing happens
    // again, with no message explaining why.
    //
    // A multiple-choice miss was always fine: picking a different option
    // resets `checked`. A grid-in has no option to re-pick, so nothing reset
    // it. PastPaperRunner's own grid-in branch already gets this right - it
    // leaves the box open on a miss - and this now matches it.
    const fn = screen.slice(screen.indexOf("async function handleCheck"));
    const body = fn.slice(0, fn.indexOf("\n  // Everything the body of the screen"));
    // Split at the multiple-choice branch. Everything before it is the grid-in
    // path, which must latch only on a correct answer; the multiple-choice
    // path may still latch unconditionally, because re-picking resets it.
    const sprBranch = body.slice(0, body.indexOf("} else {"));
    assert.match(
      sprBranch,
      /setChecked\(isCorrect\)/,
      "the grid-in branch must latch only when the answer is right",
    );
    assert.doesNotMatch(
      sprBranch,
      /setChecked\(true\)/,
      "the grid-in branch must never latch on a miss",
    );
    // And it must stop before the shared unconditional latch below.
    assert.match(sprBranch.split("\n").slice(-3).join("\n"), /return;/);
  });
});

describe("restarting a one-question set does not hang", () => {
  const screen = read("src/components/practice/QuestionScreen.tsx");

  test("handleRestart re-triggers the fetch it just invalidated", () => {
    // handleRestart clears the rendered question (so the last question does
    // not sit under "Question 1 of N"), but the loading effect is keyed on
    // [currentId, loadAttempt]. When Saved or Mistakes holds exactly ONE
    // question, index is already 0 and currentId does not change - so nothing
    // re-fetches and the screen shows "Loading..." for ever.
    //
    // loadAttempt exists for exactly this: re-fetching the SAME currentId.
    const fn = screen.slice(screen.indexOf("function handleRestart"));
    const body = fn.slice(0, fn.indexOf("\n  }"));
    assert.match(
      body,
      /setLoadAttempt\(/,
      "clearing the question without bumping loadAttempt strands a single-question set",
    );
    assert.match(body, /clearQuestionView\(\)/, "it must still clear the stale question");
  });
});

describe("a capped sitting still reaches the whole backlog", () => {
  const page = read("src/app/app/practice/page.tsx");

  test("the sitting is taken from the least-recently-practised end", () => {
    // getAttemptQuestionList orders updated_at DESCENDING, which is right for
    // browsing and wrong for a capped sitting: the 50 just worked are still at
    // the front, so "Practice them all (183)" would serve the same 50 for ever
    // and the other 133 would be unreachable from that button. A mistake never
    // leaves the list either - wrong_count is never decremented - so the
    // backlog does not shrink its way out of it.
    //
    // The tail is the batch left alone longest; answering it writes a fresh
    // updated_at that moves it to the front, so the next sitting differs.
    assert.match(page, /const leastRecentFirst = \[\.\.\.ids\]\.reverse\(\);/);
    assert.match(page, /leastRecentFirst\.slice\(start, start \+ SESSION_SIZE\)/);
    assert.doesNotMatch(
      page,
      /const sitting = ids\.slice\(/,
      "slicing the head serves the same questions every time",
    );
  });
});

describe("re-opening a question you got wrong lets you actually fix it", () => {
  const screen = read("src/components/practice/QuestionScreen.tsx");

  test("a stored answer only counts as checked if it was CORRECT", () => {
    // The load path set `checked` from "is there any stored answer", not from
    // "was it right". For a grid-in that is a trap with a false reward:
    //
    //   1. load       checked = true, sprValue = the wrong answer
    //   2. banner     "Not quite"
    //   3. student types the RIGHT answer
    //   4. answeredCorrectly is computed LIVE from sprValue (:1317-1323), so
    //      the banner flips to green "Correct", the answer is revealed and
    //      the input locks
    //   5. nothing was ever sent to the server - handleCheck returns early on
    //      `checked`, so no save ran
    //
    // The student is congratulated, the row stays wrong, and the question
    // stays in Mistakes. Multiple choice escaped it because re-picking resets
    // `checked`; a grid-in has nothing to re-pick.
    assert.match(
      screen,
      /setChecked\(attempt\.isCorrect === true\)/,
      "loading any stored answer as checked makes a wrong grid-in unfixable",
    );
    assert.doesNotMatch(
      screen,
      /setChecked\(attempt\.selectedChoice !== null\)/,
      "this is the load-path twin of the wrong-grid-in latch fixed on the check path",
    );
  });

  test("the banner is still driven by the live value, which is why the flag matters", () => {
    // If answeredCorrectly ever stops reading sprValue, this fix moves.
    assert.match(screen, /const answeredCorrectly =\s*\n\s*checked &&/);
    assert.match(screen, /question\.questionType === "spr" \? sprValue/);
  });
});

describe("a question that will never load is not a dead end", () => {
  const screen = read("src/components/practice/QuestionScreen.tsx");

  test("the failure screen offers a way forward, not only a retry", () => {
    // "Try again" re-calls the same server action, so anything failing
    // DETERMINISTICALLY strands the student. One such cause is ordinary:
    // assertNotInLiveExam throws for a question belonging to a mock they have
    // in progress, and Next strips a thrown server-action message in
    // production, so the client cannot tell that apart from a dropped
    // request. A mock stays live up to 24h after being abandoned
    // (ABANDONED_AFTER_MS), and exam-containment measured 441 of 3,287
    // questions locked that way - about one in eight.
    const block = screen.slice(screen.indexOf("This question did not load"));
    const frame = block.slice(0, 2600);
    assert.match(frame, /Skip to the next question/);
    assert.match(frame, /goTo\(index \+ 1\)/);
    // Only when there IS a next question.
    assert.match(frame, /index < questionIds\.length - 1 &&/);
  });

  test("the message no longer blames the connection alone", () => {
    const block = screen.slice(screen.indexOf("This question did not load"));
    assert.match(
      block.slice(0, 700),
      /mock exam you have in progress/,
      "the second cause is common enough that naming it saves a support message",
    );
  });
});
