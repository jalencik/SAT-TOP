import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

// THE MOCK EXAM SCREEN'S FOLLOW-UP ROUND.
//
// The first round made every highlight paint at once, read the module's
// highlights in one go and added a red notice for a write that failed. Its
// reviewers left seven loose ends, each pinned below as the rule it breaks:
//
//   1. A RETRIED highlight read could draw back a mark the student had just
//      deleted, and a read that kept failing was retried on every Next.
//   2. A note typed on a fresh mark could be blanked when the mark's temporary
//      id swapped to the stored one.
//   3. A tap in the same frame as that swap could leave a swallowed mark on
//      screen.
//   4. A refusal from the module that just closed showed its notice on the
//      next module.
//   5. The notice's close button was only "Close", and the notice sat on Mark
//      for Review until dismissed.
//   7. The timer's Hide button was ~41.5px wide.
//
// Source-text checks with comments stripped, for the reason tests/a11y.test.ts
// gives: these are client components and cannot be imported under the
// react-server condition this runner imposes. Pure helpers are lifted out of
// the source and RUN, the way tests/mock-screen-smoothness.test.ts does it.

const ROOT = path.resolve(__dirname, "..");
// Normalized to LF, so a multi-line pattern means the same thing whether the
// checkout is CRLF (core.autocrlf=true) or LF.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const screenRaw = read("src/components/mock/ExamScreen.tsx");
const screen = stripComments(screenRaw);
const notesRaw = read("src/components/practice/NotesPanel.tsx");
const notes = stripComments(notesRaw);
const timer = stripComments(read("src/components/practice/ExamTimer.tsx"));

// The body of a function, found by its signature: the parameter list is
// skipped as a balanced (...) first, because a destructured argument carries
// braces of its own.
function fnBody(src: string, signature: string): string {
  const at = src.indexOf(signature);
  assert.notEqual(at, -1, `"${signature}" not found`);
  let i = src.indexOf("(", at + signature.length - 1);
  let depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")") {
      depth--;
      if (depth === 0) break;
    }
  }
  const open = src.indexOf("{", i);
  depth = 0;
  for (let j = open; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(open, j + 1);
    }
  }
  assert.fail(`the body of "${signature}" never closes`);
}

// The whole useEffect(...) call that contains `marker`, deps included.
function effectAround(src: string, marker: string): string {
  const at = src.indexOf(marker);
  assert.notEqual(at, -1, `"${marker}" not found`);
  const start = src.lastIndexOf("useEffect(", at);
  assert.notEqual(start, -1, `"${marker}" is not inside an effect`);
  const end = src.indexOf("]);", at);
  return src.slice(start, end + 3);
}

// A top-level declaration, up to the first "}" in column 0 after it.
function topLevel(src: string, head: string): string {
  const at = src.indexOf(head);
  assert.notEqual(at, -1, `"${head}" not found at the top level`);
  const end = src.indexOf("\n}\n", at);
  assert.notEqual(end, -1, `"${head}" never closes`);
  return src.slice(at, end + 2);
}

// Transpiles the given TypeScript declarations and hands back what they
// export. `cjs`, not `module`: the lint rule @next/next/no-assign-module-variable
// refuses a variable of that name even in a test.
function run<T>(declarations: string[], exported: string[]): T {
  const source = [...declarations, `module.exports = { ${exported.join(", ")} };`].join("\n\n");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: "lifted.ts",
  }).outputText;
  const cjs = { exports: {} as Record<string, unknown> };
  const wrapped = vm.runInThisContext(`(function (module, exports) {\n${js}\n})`) as (
    m: typeof cjs,
    e: Record<string, unknown>
  ) => void;
  wrapped(cjs, cjs.exports);
  return cjs.exports as unknown as T;
}

type Row = { id: string; startOffset: number; colour?: string };
type RowMap = ReadonlyMap<string, Row[]>;
type Merge = (local: RowMap, loaded: Record<string, Row[]>, removed: ReadonlySet<string>) => RowMap;

function loadMerge(): Merge {
  const constLine = screenRaw.match(/^const NO_ANNOTATIONS\b.*;$/m);
  assert.ok(constLine, "NO_ANNOTATIONS is gone");
  return run<{ mergeLoadedAnnotations: Merge }>(
    [constLine[0], topLevel(screenRaw, "function mergeLoadedAnnotations(")],
    ["mergeLoadedAnnotations"]
  ).mergeLoadedAnnotations;
}

const row = (id: string, startOffset = 0, colour = "yellow"): Row => ({ id, startOffset, colour });
const ids = (rows: Row[] | undefined) => (rows ?? []).map((a) => a.id);

// ---------------------------------------------------------------------------
// 1. A RETRIED READ NEVER DRAWS BACK A MARK THIS TAB REMOVED

describe("1. the module's highlight read never brings back a mark the student removed", () => {
  const merge = loadMerge();

  test("run: a row the student removed while the read was on its way stays removed", () => {
    // The delete is queued behind a save still in flight; a retried read can
    // reach the server first and still find the row there.
    const local: RowMap = new Map([["q1", [row("s1", 2)]]]);
    const merged = merge(local, { q1: [row("s1", 2), row("s2", 10)] }, new Set(["s2"]));
    assert.deepEqual(ids(merged.get("q1")), ["s1"]);
  });

  test("run: a removed id that is back on screen (the upsert handed it back) is kept, as the screen has it", () => {
    const local: RowMap = new Map([["q1", [row("s1", 2, "pink")]]]);
    const merged = merge(local, { q1: [row("s1", 2, "yellow")] }, new Set(["s1"]));
    assert.deepEqual(ids(merged.get("q1")), ["s1"]);
    assert.equal(merged.get("q1")![0].colour, "pink");
  });

  test("run: a read made only of removed rows changes nothing at all", () => {
    const q1 = [row("s1")];
    const local: RowMap = new Map([["q1", q1]]);
    const merged = merge(local, { q1: [row("s1"), row("gone")], q2: [row("gone-too")] }, new Set(["gone", "gone-too"]));
    assert.equal(merged, local, "a read with nothing new re-rendered the exam");
  });

  test("run: a read that brings nothing new keeps the question's array, so its passage is not rebuilt", () => {
    // A retry usually finds exactly what is on screen. A fresh array of the
    // same rows is a new identity, and AnnotatableHtml repaints on identity.
    const q1 = [row("s1", 2), row("s2", 10)];
    const local: RowMap = new Map([["q1", q1]]);
    const merged = merge(local, { q1: [row("s1", 2), row("s2", 10)] }, new Set());
    assert.equal(merged, local);
    assert.equal(merged.get("q1"), q1);
  });

  test("the read is merged against a snapshot of what this tab removed", () => {
    const effect = effectAround(screen, "getMockSessionAnnotations(");
    assert.match(effect, /const removed = new Set\(removedAnnotationIdsRef\.current\);/);
    assert.match(effect, /setAnnotationsByQuestion\(\(prev\) => mergeLoadedAnnotations\(prev, loaded, removed\)\)/);
  });

  test("a mark is remembered as removed under every id it has, the moment it leaves the screen", () => {
    const remember = fnBody(screen, "function rememberRemoved(");
    assert.match(remember, /removedAnnotationIdsRef\.current\.add\(id\)/);
    assert.match(remember, /resolvedIdsRef\.current\.get\(id\)/);
    assert.match(remember, /removedAnnotationIdsRef\.current\.add\(stored\)/);

    const remove = fnBody(screen, "function handleRemoveAnnotation(");
    const remembered = remove.indexOf("rememberRemoved(annotationId)");
    assert.ok(
      remembered !== -1 && remembered < remove.indexOf("queueAnnotationWrite("),
      "a delete is remembered only once the server has been asked - after the read may already have landed"
    );
  });

  test("a delete the server refused is forgotten again, so the mark it puts back can be read back too", () => {
    const remove = fnBody(screen, "function handleRemoveAnnotation(");
    const caught = remove.slice(remove.indexOf("catch {"));
    const forget = caught.indexOf("removedAnnotationIdsRef.current.delete(id)");
    assert.ok(forget !== -1 && forget < caught.indexOf("setAnnotationsByQuestion("));
  });

  test("a highlight that swallows marks remembers them, and puts them back in play if its save fails", () => {
    const save = fnBody(screen, "function handleSaveHighlight(");
    const remembered = save.search(/for \(const id of request\.replaceIds\) rememberRemoved\(id\);/);
    assert.ok(remembered !== -1 && remembered < save.indexOf("queueAnnotationWrite("));
    const failure = save.slice(save.indexOf("if (!created)"));
    const branch = failure.slice(0, failure.indexOf("return;"));
    assert.match(branch, /removedAnnotationIdsRef\.current\.delete\(/);
  });

  test("a save that lands after its mark was removed passes the removal on to the stored id", () => {
    // The student removed the mark while it was pending: the stored row is on
    // its way out (the delete is queued behind this save), so the read must
    // not draw it. Otherwise the stored row is alive - even one that was held
    // out because a mark it absorbed came back under the same id.
    const save = fnBody(screen, "function handleSaveHighlight(");
    const success = save.slice(save.indexOf("const storedId = created.id;"));
    assert.match(success, /const removedMeanwhile = removedAnnotationIdsRef\.current\.has\(pendingId\);/);
    assert.match(success, /if \(removedMeanwhile\) removedAnnotationIdsRef\.current\.add\(storedId\);/);
    assert.match(success, /else removedAnnotationIdsRef\.current\.delete\(storedId\);/);
  });
});

describe("1b. a highlight read that keeps failing stops asking", () => {
  const effect = effectAround(screen, "getMockSessionAnnotations(");
  const failure = effect.slice(effect.indexOf(".catch("));

  test("a module gets a small, fixed number of attempts", () => {
    const cap = screen.match(/const MAX_ANNOTATION_READ_ATTEMPTS = (\d+);/);
    assert.ok(cap, "there is no cap on the read's attempts");
    const attempts = Number(cap[1]);
    assert.ok(attempts >= 2 && attempts <= 3, `a module may try the read ${attempts} times`);
  });

  test("failures are counted per module, and the retry is re-armed only under the cap", () => {
    assert.match(failure, /annotationReadFailuresRef\.current\.get\(seq\)/);
    assert.match(failure, /annotationReadFailuresRef\.current\.set\(seq, failures\)/);
    const reArm = failure.match(/^.*annotationsLoadRef\.current = null.*$/m);
    assert.ok(reArm, "a failed read is never retried");
    assert.match(reArm[0], /failures < MAX_ANNOTATION_READ_ATTEMPTS/, "every failure re-arms the read, for ever");
  });
});

// ---------------------------------------------------------------------------
// 2. A NOTE TYPED ON A FRESH MARK SURVIVES THE ID SWAP

describe("2. NotesPanel: a card keeps its draft when its highlight's id is swapped", () => {
  test("the rename map is an optional prop, so practice and Past Papers need not pass it", () => {
    assert.match(notes, /renamedIds\?: ReadonlyMap<string, string>;/);
    // Optional so a screen that has no ids to swap can render NotesPanel
    // without it. (QuestionScreen and PastPaperRunner do pass it today.)
    const practice = stripComments(read("src/components/practice/QuestionScreen.tsx"));
    assert.match(practice, /<NotesPanel\b/);
  });

  test("run: the panel finds the first id of a card from the screen's old -> new map", () => {
    const { originalIds } = run<{
      originalIds: (renamed: ReadonlyMap<string, string> | undefined) => ReadonlyMap<string, string>;
    }>([topLevel(notesRaw, "function originalIds(")], ["originalIds"]);
    const first = originalIds(new Map([["pending-1", "s1"]]));
    assert.equal(first.get("s1"), "pending-1");
    assert.equal(first.get("pending-1"), undefined);
    assert.equal(originalIds(undefined).size, 0);
  });

  test("a card's draft, its pending save and its React key all follow the card's first id", () => {
    // Keyed by the current id, the stored row's card started empty (its note
    // was not saved yet) and typing there overwrote what had been typed; and a
    // new key remounted the textarea, throwing away focus and caret.
    assert.match(notes, /const key = cardKey\(annotation\);/);
    assert.match(notes, /const value = drafts\[key\] \?\? annotation\.note \?\? "";/);
    assert.match(notes, /<li key=\{key\}/);
    assert.doesNotMatch(notes, /drafts\[annotation\.id\]/);
    assert.doesNotMatch(notes, /<li key=\{annotation\.id\}/);
    const schedule = fnBody(notes, "function schedule(");
    assert.match(schedule, /\[key\]: value/);
    assert.match(schedule, /timers\.current\.get\(key\)/);
    assert.match(schedule, /timers\.current\.set\(\s*key,/);
    // A card whose draft lives under its first id still counts as open.
    assert.match(notes, /cardKey\(a\) in drafts/);
  });

  test("the owner's line is still there, word for word", () => {
    assert.match(notes, />\{t\("Notes are saved automatically\."\)\}</);
  });

  test("the exam screen tells the panel which pending id became which stored id", () => {
    const save = fnBody(screen, "function handleSaveHighlight(");
    const success = save.slice(save.indexOf("const storedId = created.id;"));
    assert.match(success, /setRenamedAnnotationIds\(\(prev\) => new Map\(prev\)\.set\(pendingId, storedId\)\)/);
    assert.match(screen, /<NotesPanel[\s\S]*?renamedIds=\{renamedAnnotationIds\}[\s\S]*?\/>/);
  });
});

// ---------------------------------------------------------------------------
// 3. A SAME-FRAME SWAP CANNOT LEAVE A SWALLOWED MARK ON SCREEN

describe("3. the optimistic paint removes a swallowed mark under either of its ids", () => {
  const save = fnBody(screen, "function handleSaveHighlight(");

  test("swallowing is decided against the live resolved-id map, not a copy taken at the tap", () => {
    assert.match(save, /const resolvedIds = resolvedIdsRef\.current;/);
    assert.doesNotMatch(save, /new Map\(resolvedIdsRef\.current\)/);
    assert.match(
      save,
      /const swallows = \(a: Annotation\) =>\s*request\.replaceIds\.some\(\(id\) => id === a\.id \|\| resolvedIds\.get\(id\) === a\.id\);/
    );
  });

  test("the paint itself filters with that rule", () => {
    const paint = save.slice(save.indexOf("setAnnotationsByQuestion("), save.indexOf("queueAnnotationWrite("));
    assert.match(paint, /rows\.filter\(\(a\) => !swallows\(a\)\)/);
    assert.doesNotMatch(save, /!request\.replaceIds\.includes\(a\.id\)/);
  });
});

// ---------------------------------------------------------------------------
// 4. A NOTICE BELONGS TO ITS MODULE

describe("4. a refusal from the module that just closed never shows on the next one", () => {
  test("the notice carries the module it was raised in", () => {
    assert.match(screen, /useState<\{ seq: number \| null; text: string \} \| null>\(null\)/);
    const raised = [...screen.matchAll(/setSaveNotice\(([^)]*)/g)].map((m) => m[1]).filter((arg) => arg !== "null");
    // A refused save, recolor, note and delete: four.
    assert.ok(raised.length >= 4, `expected every failure to raise a notice, found ${raised.length}`);
    for (const arg of raised) assert.match(arg, /^\{\s*seq,\s*text:/, `a notice without its module: ${arg}`);
  });

  test("every handler pins the module at the tap, before anything is queued", () => {
    for (const handler of [
      "function handleSaveHighlight(",
      "function handleRestyleAnnotation(",
      "function handleSaveNote(",
      "function handleRemoveAnnotation(",
    ]) {
      const body = fnBody(screen, handler);
      const pinned = body.indexOf("const seq = moduleSeq;");
      assert.ok(pinned !== -1 && pinned < body.indexOf("queueAnnotationWrite("), `${handler} does not pin its module`);
    }
  });

  test("only a notice from the module on screen is drawn", () => {
    assert.match(screen, /const shownSaveNotice =[^;]*saveNotice\.seq === moduleSeq[^;]*;/);
    assert.match(screen, /\{shownSaveNotice && \(/);
    assert.doesNotMatch(screen, /\{saveNotice && \(/);
  });
});

// ---------------------------------------------------------------------------
// 5. THE NOTICE NAMES ITS CLOSE BUTTON AND GETS OFF THE HEADER

describe("5. the notice is named, announced, and does not stay on Mark for Review", () => {
  const at = screen.indexOf("{shownSaveNotice && (");
  const notice = at === -1 ? "" : screen.slice(at, screen.indexOf("</button>", at));

  test("its close button says what it closes", () => {
    assert.match(notice, /aria-label=\{t\("Close the highlight notice"\)\}/);
    assert.match(notice, /min-h-11 min-w-11/);
  });

  test("it is still announced the moment it appears", () => {
    assert.match(notice, /role="alert"/);
  });

  test("it takes itself away after a few seconds, and each new notice gets its own time", () => {
    const cap = screen.match(/const SAVE_NOTICE_MS = ([\d_]+);/);
    assert.ok(cap, "the notice never clears on its own");
    const ms = Number(cap[1].replace(/_/g, ""));
    assert.ok(ms >= 4000 && ms <= 10000, `the notice stays ${ms}ms`);
    const effect = effectAround(screen, "SAVE_NOTICE_MS)");
    assert.match(effect, /if \(!saveNotice\) return;/);
    assert.match(effect, /setTimeout\(\(\) => setSaveNotice\(null\), SAVE_NOTICE_MS\)/);
    assert.match(effect, /clearTimeout\(/);
    assert.match(effect, /\[saveNotice\]\);$/);
  });
});

// ---------------------------------------------------------------------------
// 7. THE TIMER'S CONTROLS ARE 44PX EVERY WAY

describe("7. ExamTimer: every control is at least 44x44", () => {
  // Up to the end of the class list, because an arrow function in an onClick
  // carries a ">" of its own.
  const buttonsIn = (src: string) =>
    [...src.matchAll(/<button\b[\s\S]*?className=(?:"[^"]*"|\{`[\s\S]*?`\})/g)].map((m) => m[0]);
  // Tailwind's min-h-N and min-w-N are N x 4px.
  const px = (button: string, axis: "min-h" | "min-w") =>
    Number(button.match(new RegExp(`[\\s"\`]${axis}-(\\d+)\\b`))?.[1] ?? 0) * 4;

  test("every button in the timer says it is at least 44px both ways", () => {
    const buttons = buttonsIn(timer);
    assert.equal(buttons.length, (timer.match(/<button\b/g) ?? []).length, "a button has no class list");
    assert.ok(buttons.length >= 3, `expected the clock, Show time and pause, found ${buttons.length}`);
    for (const button of buttons) {
      assert.ok(px(button, "min-h") >= 44, `a button under 44px tall: ${button}`);
      assert.ok(px(button, "min-w") >= 44, `a button under 44px wide: ${button}`);
    }
  });

  test("Hide in particular, which was ~41.5px: the time and the word are one button", () => {
    // Practice and the mock exam both hide the clock by pressing the clock.
    const clock = fnBody(timer, "export function ClockButton(");
    const [button] = buttonsIn(clock);
    assert.ok(px(button, "min-w") >= 44 && px(button, "min-h") >= 44);
    const inside = clock.slice(clock.indexOf("<button"), clock.indexOf("</button>"));
    assert.match(inside, /\{time\}/);
    assert.match(inside, /\{note\}/);
    assert.match(inside, /aria-label=\{label\}/, "a screen reader hears the digits and not what a press does");
    assert.match(timer, /<ClockButton[\s\S]*?label=\{[^}]*?t\("Hide the time/);
    assert.match(screen, /<ClockButton[\s\S]*?note=\{t\("Hide"\)\}[\s\S]*?label=\{t\("Hide the timer/);
  });
});
