import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE PRACTICE QUESTION SCREEN, MADE TO FEEL INSTANT ON A CHEAP PHONE.
//
// The audit of 2026-10 measured what a student on Uzbek mobile data actually
// waited for on the screen they use most, and every item below is one of
// those waits:
//
//   * Every Next or Previous unmounted the WHOLE exam surface - top bar,
//     progress strip, Previous/Next, the Desmos graph - and rebuilt it, even
//     when the next question was already sitting in the cache. On a miss the
//     student stared at a lone "Loading…" with no buttons at all.
//   * The question the student was waiting for queued behind a position write,
//     behind a duplicate of a prefetch already in flight, and a prefetch that
//     landed a moment late was thrown away.
//   * Answering or bookmarking threw the cached copy away, so Previous to an
//     answered question always paid a full round trip.
//   * A highlight drew nothing until the server answered, and a failed one
//     vanished without a word.
//   * Finish froze for two serialised server actions with no sign of life.
//   * Start on the filter screen gave no sign it had been pressed.
//
// Source-text checks, the house pattern (see tests/a11y.test.ts): under the
// react-server condition this runner imposes, a client component cannot be
// imported, and performance.ts is a "use server" module. Every assertion runs
// on comment-stripped source, because these files describe the old bugs in
// their own prose and would otherwise "contain" them.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: line endings on disk depend on when git last wrote the
// file, so normalise before any multi-line pattern looks at it.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const screen = stripComments(read("src/components/practice/QuestionScreen.tsx"));
const component = screen.slice(screen.indexOf("export function QuestionScreen"));

// One function's body, cut at its MATCHING closing brace - a fixed-size window
// is how a source test quietly starts reading the next function instead.
function fn(src: string, name: string): string {
  const at = src.search(new RegExp(`(async )?function ${name}\\(`));
  assert.notEqual(at, -1, `${name} is not in the file any more`);
  // The body's own brace ends its line. Searching for a bare "{" would stop
  // inside a return type such as Promise<{ isCorrect: boolean }>.
  const open = src.indexOf("{\n", at);
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(at, i + 1);
    }
  }
  throw new Error(`${name} has no closing brace`);
}

// A named span, so "this is inside the load effect" cannot be satisfied by
// something on the other side of a 2,000-line component.
function region(src: string, from: string, to: string): string {
  const start = src.indexOf(from);
  assert.notEqual(start, -1, `"${from}" is not in the file any more`);
  const end = src.indexOf(to, start);
  assert.notEqual(end, -1, `"${to}" no longer follows "${from}"`);
  return src.slice(start, end);
}

// One element of the JSX, from its opening tag to its own closing tag: the
// closing tag stands at the same indentation as the opening one.
function element(src: string, tag: string, marker: string): string {
  const at = src.indexOf(marker);
  assert.notEqual(at, -1, `"${marker}" is not in the file any more`);
  const start = src.lastIndexOf(`<${tag}`, at);
  const indent = src.slice(src.lastIndexOf("\n", start) + 1, start);
  assert.match(indent, /^ *$/);
  const close = `\n${indent}</${tag}>`;
  const end = src.indexOf(close, at);
  assert.notEqual(end, -1, `the <${tag}> with "${marker}" never closes`);
  return src.slice(start, end + close.length);
}

// Everything the screen draws, and inside it the page: the row that changes
// from one question to the next.
const surface = element(component, "div", "ref={containerRef}");
const page = element(surface, "div", "ref={pageRef}");

describe("moving between questions never tears the exam surface down", () => {
  test("the screen has one return for the whole surface, so loading cannot replace it", () => {
    // The bug was an early `return <div>Loading…</div>` taken whenever the
    // question was null - which goTo made it on every move. Two returns are
    // legitimate: the end-of-session summary and the surface. A third is the
    // early return coming back.
    const render = component.slice(component.indexOf("if (finished) {"));
    const returns = render.match(/\breturn \(/g) ?? [];
    assert.equal(returns.length, 2, "an early return has come back between the summary and the surface");
  });

  test("the loading and did-not-load states sit inside the surface, under its top bar", () => {
    const topBar = surface.indexOf("<ExamTopBar");
    assert.ok(topBar !== -1 && topBar < surface.indexOf(page), "the surface no longer opens with its top bar");
    assert.match(page, /This question did not load/, "the did-not-load card is rendered outside the page again");
    assert.match(page, /Loading question/, "the loading state is rendered outside the page again");
  });

  test("Back and Next stay under the thumb while a question loads", () => {
    // One action bar for the whole screen, straight after the page and under no
    // condition - so the bar the student just tapped is still there, in the
    // same place, for the second tap.
    assert.equal((component.match(/<ExamActionBar\b/g) ?? []).length, 1);
    const under = surface.slice(surface.indexOf(page) + page.length);
    assert.match(under, /^\s*<ExamActionBar\b/, "something decides whether the action bar is there");
    // And they work: neither button waits for the question.
    const bar = under.slice(0, under.indexOf("positionLabel="));
    assert.match(bar, /previousDisabled=\{index === 0\}/);
    assert.match(bar, /nextDisabled=\{finishing\}/);
  });

  test("a cached question is shown in the same event as the tap, with no Loading frame", () => {
    const goTo = fn(screen, "goTo");
    const lookup = goTo.indexOf("bundleCache.current.get(");
    const hit = goTo.indexOf("showBundle(");
    const miss = goTo.indexOf("clearQuestionView()");
    assert.notEqual(lookup, -1, "goTo no longer looks in the cache");
    assert.ok(hit > lookup, "a cache hit is not applied inside goTo");
    assert.ok(miss > hit, "the clearing step must be the miss branch, after the hit branch");
  });

  test("the load effect leaves a question goTo already showed alone", () => {
    const effect = region(screen, "if (!currentId) return;", "}, [currentId, loadAttempt]);");
    assert.match(effect, /shownIdRef\.current === currentId/, "the effect would re-apply (and re-render) a shown question");
    assert.match(effect, /loadBundle\(currentId\)/);
  });

  test("showBundle sets every per-question field in one step", () => {
    // Missing any of these is the stale-banner bug clearQuestionView exists
    // for: the old verdict, pick or explanation surviving under a new number.
    const show = fn(screen, "showBundle");
    for (const setter of [
      "setQuestion(",
      "setAttempt(",
      "setLoadedAnnotations(",
      "setPendingChoice(",
      "setSprValue(",
      "setChecked(",
      "setAttempted(",
      "setExplanationExpanded(false)",
      "setCommunityStats(null)",
      "setNoteFocus(null)",
    ]) {
      assert.ok(show.includes(setter), `showBundle does not call ${setter}`);
    }
    // A late community-stats reply must not paint over another question.
    assert.match(show, /shownIdRef\.current === question\.id/);
  });
});

describe("a double tap cannot skip a question, and the answer still leaves first", () => {
  test("two moves inside the double-tap window collapse into one", () => {
    // The buttons stay where they are, so the second tap lands on Next again,
    // and it has to be told apart from a deliberate second press.
    const m = screen.match(/const DOUBLE_TAP_MS = (\d+);/);
    assert.ok(m, "there is no named double-tap window");
    const ms = Number(m[1]);
    assert.ok(ms >= 150 && ms <= 500, `${ms}ms is not a double-tap window`);
    assert.match(fn(screen, "movedTooRecently"), /DOUBLE_TAP_MS/);
  });

  test("goTo checks the window, then flushes the answer before it changes anything", () => {
    const goTo = fn(screen, "goTo");
    const guard = goTo.indexOf("movedTooRecently()");
    const flush = goTo.indexOf("flushPendingAnswer()");
    const firstStateChange = goTo.search(/\bset[A-Z]\w*\(/);
    assert.ok(guard !== -1 && guard < flush, "the double-tap guard must come before anything happens");
    assert.ok(flush !== -1 && flush < firstStateChange, "CLAUDE.md #5: the answer leaves before the move");
  });

  test("Finish is guarded too, so a double tap on the second-to-last Next cannot end the set", () => {
    const advance = fn(screen, "handleAdvance");
    const guard = advance.indexOf("movedTooRecently()");
    const latch = advance.indexOf("finishingRef.current = true");
    assert.ok(guard !== -1 && guard < latch);
  });

  test("a double tap on Check cannot skip the result it asked for", () => {
    // Check and Next are one button. By the second tap it already says Next.
    const next = fn(screen, "handleNext");
    const guard = next.indexOf("movedTooRecently()");
    const check = next.indexOf("handleCheck()");
    assert.ok(guard !== -1 && check > guard, "Check does not take the lock a move takes");
    assert.match(component, /onNext=\{handleNext\}/);
  });

  test("the position write never queues ahead of the question being waited for", () => {
    // Server actions run one at a time in Next 16. advanceSessionIndex used to
    // go first, so every uncached move paid for a best-effort position write
    // before its own question was even asked for.
    const goTo = fn(screen, "goTo");
    const position = goTo.indexOf("advanceSessionIndex(");
    const request = goTo.indexOf("loadBundle(");
    const shown = goTo.indexOf("showBundle(");
    assert.ok(request !== -1 && shown !== -1, "goTo neither requests nor shows the next question itself");
    assert.ok(position > request, "the position write is sent before the bundle request");
    assert.ok(position > shown, "the position write is sent before a cache hit is shown");
  });
});

describe("the calculator and the reference sheet survive a question change", () => {
  test("the calculator's mount does not depend on the question", () => {
    // Gated on mathTools (which needs a question), any move unmounted it and
    // DesmosCalculator's cleanup destroyed the student's graph.
    const before = component.slice(0, component.indexOf("<DesmosCalculator"));
    const gates = [...before.matchAll(/\{([^{}]*?) && \(/g)];
    assert.ok(gates.length > 0);
    assert.equal(gates[gates.length - 1][1].trim(), "calculatorEverOpened");
  });

  test("closed or on a Reading & Writing question it is hidden, not display:none", () => {
    // ExamScreen measured it: display:none makes Desmos drop its canvas, so a
    // reopened calculator shows blank. visibility:hidden keeps the graph.
    const before = component.slice(0, component.indexOf("<DesmosCalculator"));
    assert.match(before.slice(-300), /"contents invisible"/);
    assert.doesNotMatch(component, /hidden=\{!calculatorOpen\}/);
  });

  test("the tools follow the last question's section while the next one loads", () => {
    // A null question must not read as "not Math", or the tools would vanish
    // for the length of every fetch.
    assert.match(component, /const mathTools = surfaceSection === "math"/);
    assert.match(fn(screen, "showBundle"), /setShownSection\(question\.section\)/);
  });
});

describe("the cached copy of a question stays true after the student changes it", () => {
  test("answering patches the cached attempt in the same tick, graded by the shared grader", () => {
    const submit = fn(screen, "submitSequenced");
    assert.match(submit, /isAnswerCorrect\(/, "the cached verdict must come from the one grader");
    const patch = submit.indexOf("patchCachedAttempt(");
    const send = submit.indexOf("submitAnswer(");
    assert.ok(patch !== -1 && patch < send, "the cache is patched after the write is sent - a fast Back/Next shows the old pick");
    // Thrown away only when the write fails, so a failed answer is re-read.
    const caught = submit.indexOf(".catch(");
    const dropped = submit.indexOf("bundleCache.current.delete(");
    assert.ok(caught !== -1 && dropped > caught, "the cached copy must be dropped when the write fails, and only then");
  });

  test("a bookmark patches the cache and its rollback reverts it", () => {
    const bookmark = fn(screen, "toggleBookmark");
    assert.doesNotMatch(bookmark, /bundleCache\.current\.delete\(/);
    const patches = bookmark.match(/patchCachedAttempt\(/g) ?? [];
    assert.equal(patches.length, 2, "one optimistic patch, one revert in the catch");
    assert.ok(bookmark.lastIndexOf("patchCachedAttempt(") > bookmark.indexOf("catch {"));
  });

  test("every annotation change goes through the helper that also patches the cache", () => {
    // Before this, a highlight made after the last answer on a question was
    // missing when the student came back to it from the cache.
    assert.match(fn(screen, "setAnnotationRows"), /patchCachedBundle\(/);
    for (const handler of [
      "handleSaveHighlight",
      "handleRestyleAnnotation",
      "handleSaveNote",
      "handleRemoveAnnotation",
    ]) {
      assert.match(fn(screen, handler), /setAnnotationRows\(/, `${handler} changes rows the cache never hears about`);
    }
  });
});

describe("faster moves do not let anything stale or late through", () => {
  test("with nothing ahead of it, an answer is sent on the same line it is given", () => {
    // CLAUDE.md #5. goTo now asks for the next question in the same tick as it
    // flushes a typed grid-in, and chaining onto a settled promise still waits
    // a microtask - so without a direct send the answer queued behind that
    // read in Next's one-at-a-time action queue.
    const submit = fn(screen, "submitSequenced");
    // `send` is the pick or the verdict (savePick / submitAnswer).
    assert.match(submit, /submitsInFlightRef\.current === 0\s*\?\s*send\(\)/);
    assert.match(submit, /submitQueueRef\.current\.then\(send\)/, "a busy queue must still keep click order");
  });

  test("a late reply never overwrites a cached copy the student has since changed", () => {
    // Try again abandons a hung request, which can still land after a newer
    // one - and the newer copy may already carry an answer given on screen.
    assert.match(
      fn(screen, "loadBundle"),
      /if \(!bundleCache\.current\.has\(id\)\) bundleCache\.current\.set\(id, bundle\)/
    );
  });

  test("Try again really asks again, even after a request that hung", () => {
    // A request that never settles stays in the in-flight map; handing it back
    // would leave Try again waiting on it for ever.
    const retry = fn(screen, "retryLoad");
    const forget = retry.indexOf("bundleRequests.current.delete(currentId)");
    const bump = retry.indexOf("setLoadAttempt(");
    assert.ok(forget !== -1 && bump > forget);
    const card = component.slice(component.indexOf("This question did not load"));
    assert.match(card.slice(0, card.indexOf("Try again")), /onClick=\{retryLoad\}/);
  });

  test("a Check's community numbers are dropped if the student has moved on", () => {
    // A cached Next is instant, so Check-then-Next would paint this question's
    // percentages on the next question's choices.
    const check = fn(screen, "handleCheck");
    const mcq = check.slice(check.indexOf("} else {"));
    assert.match(mcq, /shownIdRef\.current === checkedId\) \{?\s*setCommunityStats\(/);
  });

  test("a failed bookmark puts back only the star of the question it was on", () => {
    const bookmark = fn(screen, "toggleBookmark");
    const caught = bookmark.slice(bookmark.indexOf("catch {"));
    const guard = caught.indexOf("shownIdRef.current === questionId");
    const revert = caught.indexOf("setAttempt(");
    assert.ok(guard !== -1 && guard < revert, "a late failure flips the star of whichever question is on screen");
  });
});

describe("a highlight paints at once and never sends an invented id", () => {
  test("the mark is drawn before the server is asked", () => {
    const save = fn(screen, "handleSaveHighlight");
    const paint = save.indexOf("setAnnotationRows(");
    const server = save.indexOf("await saveHighlight(");
    assert.ok(paint !== -1 && server !== -1 && paint < server);
  });

  test("writes go out one at a time, through one queue", () => {
    // A queue is what lets a later write map a pending id to the real one: by
    // the time it is sent, the save that mints the id has settled.
    for (const handler of [
      "handleSaveHighlight",
      "handleRestyleAnnotation",
      "handleSaveNote",
      "handleRemoveAnnotation",
    ]) {
      assert.match(fn(screen, handler), /enqueueAnnotationWrite\(/, `${handler} bypasses the queue`);
    }
  });

  test("a pending id is mapped to the stored one, or dropped, before anything is sent", () => {
    const save = fn(screen, "handleSaveHighlight");
    // Postgres throws 22P02 on "pending-3" in a uuid column - AFTER the upsert
    // succeeded - and the client then rolled back a highlight that saved.
    assert.doesNotMatch(save, /replaceIds:\s*request\.replaceIds/, "raw replaceIds can carry a pending id");
    assert.match(save, /storedIdOf/);
    for (const [handler, call] of [
      ["handleRestyleAnnotation", "setAnnotationStyle"],
      ["handleSaveNote", "setAnnotationNote"],
      ["handleRemoveAnnotation", "removeAnnotation"],
    ]) {
      const body = fn(screen, handler);
      assert.doesNotMatch(body, new RegExp(`${call}\\(annotationId`), `${handler} sends the id it was handed`);
      assert.match(body, /storedIdOf\(annotationId\)/, `${handler} does not resolve a pending id`);
    }
    assert.match(fn(screen, "storedIdOf"), /isPendingAnnotationId\(/);
  });

  test("a failed save takes the mark back and says so", () => {
    // Read inside the failure branch itself. handleSaveHighlight also calls
    // setAnnotationFailure at the top, to CLEAR an old notice before it paints
    // - so a search of the whole function stayed green with the failure's own
    // notice deleted, and a failed highlight vanished without a word.
    const save = fn(screen, "handleSaveHighlight");
    const failedAt = save.indexOf("if (!created) {");
    assert.notEqual(failedAt, -1, "handleSaveHighlight has no failure branch to read");
    const open = save.indexOf("{", failedAt);
    let depth = 0;
    let close = open;
    for (; close < save.length; close += 1) {
      if (save[close] === "{") depth += 1;
      else if (save[close] === "}" && --depth === 0) break;
    }
    const failed = save.slice(open, close + 1);
    assert.match(failed, /setAnnotationRows\(questionId,/, "a failed highlight stays drawn");
    assert.match(
      failed,
      /setAnnotationFailure\(\{\s*questionId,\s*message:/,
      "a failed highlight still vanishes silently"
    );
    assert.match(component, /\{annotationFailure\?\.questionId === currentId && \(/);
  });
});

describe("Finish answers the tap, and waits for one server action, not two", () => {
  test("the checkpoint is sent first, and the session is closed after it settles", () => {
    const advance = fn(screen, "handleAdvance");
    const checkpoint = advance.indexOf("recordCheckpoint(");
    const settled = advance.indexOf(".finally(");
    const close = advance.indexOf("finishSession(", settled);
    assert.ok(checkpoint !== -1 && settled > checkpoint, "finishSession must wait for the checkpoint to settle");
    assert.ok(close > settled, "finishSession is not sent from the checkpoint's .finally");
  });

  test("the button says Saving… while it works", () => {
    // "Saving…" comes before every other word the button can say, and the
    // button cannot be pressed again while it says it.
    assert.match(component, /nextLabel=\{finishing \? "Saving…" : /);
    assert.match(component, /isLast \? "Finish" : "Next"/);
    assert.match(component, /nextDisabled=\{finishing\}/);
    const bar = stripComments(read("src/components/practice/ExamActionBar.tsx"));
    const button = region(bar, "onClick={onNext}", "</button>");
    assert.match(button, /disabled=\{nextDisabled\}/);
    // The label it is handed, in the student's language.
    assert.match(button, /\{word\}/);
    assert.match(bar, /const word = [^;]*\bt\(nextLabel\)/);
    const advance = fn(screen, "handleAdvance");
    assert.ok(advance.indexOf("setFinishing(true)") < advance.indexOf("await flushPendingAnswer()"));
  });

  test("the summary still waits for the checkpoint, so Practice again knows whether it saved", () => {
    // handleRestart reads checkpointSaved to decide whether a replay may write
    // (tests/flows.test.ts). Showing the summary before it settles would let a
    // fast "Practice again" overwrite the honest row.
    const advance = fn(screen, "handleAdvance");
    const waited = advance.indexOf("await checkpoint");
    assert.notEqual(waited, -1, "the checkpoint is no longer awaited at all");
    assert.ok(advance.indexOf("setFinished(true)") > waited);
  });
});

describe("recordCheckpoint reads in one round, and still claims before it writes", () => {
  const perf = stripComments(read("src/lib/performance.ts"));
  const start = perf.indexOf("export async function recordCheckpoint");
  const rest = perf.slice(start);
  const body = rest.slice(0, rest.indexOf("\nexport "));

  test("the claim, the session read and the existing-row read run together", () => {
    const all = body.indexOf("Promise.all([");
    assert.notEqual(all, -1, "the three independent reads are sequential again");
    const close = body.indexOf("]);", all);
    for (const part of ["claim_rate_limit_slot", "entriesFromSession(", '.from("practice_checkpoints")']) {
      const at = body.indexOf(part);
      assert.ok(at > all && at < close, `${part} is not inside the Promise.all`);
    }
  });

  test("nothing is written until the claim has been checked", () => {
    const decided = body.indexOf("if (claimError || claimed !== true) return false;");
    assert.notEqual(decided, -1, "the claim is no longer checked");
    const writes = [body.indexOf(".update(payload)"), body.indexOf(".insert(")].filter((i) => i !== -1);
    assert.equal(writes.length, 2);
    for (const w of writes) assert.ok(decided < w, "a write can happen before the claim is checked");
  });

  test("a use-server module still exports only async functions and types", () => {
    // One non-async export silently kills the whole module in Turbopack.
    for (const line of perf.split("\n").filter((l) => l.startsWith("export "))) {
      assert.match(line, /^export (async function|type) /, `not allowed in a "use server" module: ${line}`);
    }
  });
});

describe("Start on the filter screen answers the tap", () => {
  const tree = stripComments(read("src/components/practice/FilterTree.tsx"));

  test("the navigation runs in a transition the button can watch", () => {
    assert.match(tree, /const \[starting, startTransition\] = useTransition\(\)/);
    assert.match(fn(tree, "handleStart"), /startTransition\(\(\) => \{?\s*router\.push\(/);
  });

  test("the button says Starting… and cannot be pressed twice", () => {
    const button = region(tree, "onClick={handleStart}", "</button>");
    assert.match(button, /disabled=\{currentTotal === 0 \|\| starting\}/);
    assert.match(button, /aria-busy=\{starting\}/);
    assert.match(button, /starting\s*\?\s*t\("Starting…"\)/);
    // It is the yellow button of the question screens, whose height is stated once.
    assert.match(button, /\$\{MAIN_BUTTON\}/);
    const height = read("src/components/practice/QuestionBar.tsx").match(/MAIN_BUTTON =\s*"[^"]*\bmin-h-(\d+)\b/);
    assert.ok(height && Number(height[1]) * 4 >= 44, "CLAUDE.md #6: still a 44px target");
  });

  test("the practice URL is never prefetched, because opening it creates a session", () => {
    assert.doesNotMatch(tree, /router\.prefetch\(/);
  });
});
