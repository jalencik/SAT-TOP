import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

// THE LIVE MOCK EXAM SCREEN, MADE TO FEEL INSTANT ON A CHEAP PHONE.
//
// Six findings from the speed audit, all on src/components/mock/ExamScreen.tsx
// and its highlight storage, src/lib/mock-annotations.ts:
//
//   1. The Math calculator (~1 MB of Desmos) started downloading only on the
//      tap, inside a module clock that never stops. Practice already warmed it.
//   2. Every Next fired a server action to read that one question's
//      highlights - 98 a mock - each one queued in front of answer saves, and
//      its usual empty answer rebuilt the passage a third time.
//   3. The next question's formula images and figures were requested only
//      after Next, so formulas popped in and words slid sideways.
//   4. "Leave and continue later" closed its dialog at once and then sat on
//      the exam with no sign anything was happening.
//   5. A highlight appeared only after a queued round trip, and a failed one
//      vanished in silence.
//   6. At 360px the Calculator button slid over the countdown.
//
// Mostly source-text checks, for the reason tests/a11y.test.ts gives:
// ExamScreen is a client component, and under the react-server condition this
// runner imposes it cannot be imported. mock-annotations.ts is a "use server"
// module that reaches Clerk and Supabase, so it is read too.
//
// What CAN be run is run. The pure helpers at the top of ExamScreen.tsx - the
// per-question row updates, the merge of the module's one read, the figure
// URL scan - are plain functions with no React in them. They are lifted out of
// the source, stripped of their types with the project's own TypeScript (the
// way tests/desmos-topbar-warm.test.ts does it) and called, because "who keeps
// the same array" and "which URL is found" are exactly the things that can be
// wrong in a way reading the code will not reveal.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: both files are CRLF on disk today and may be LF after
// the next checkout. Normalized on read so a multi-line pattern means the same
// thing either way.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const screenRaw = read("src/components/mock/ExamScreen.tsx");
const screen = stripComments(screenRaw);
// The strip over every question screen, and the tool button that stands on it.
const barFile = stripComments(read("src/components/practice/QuestionBar.tsx"));
const annotationsModule = stripComments(read("src/lib/mock-annotations.ts"));

// The body of a function, found by its signature. The parameter list is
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

// The JSX element that opens with `opening`, up to its own closing "/>".
function jsxElement(src: string, opening: string): string {
  const at = src.indexOf(opening);
  assert.notEqual(at, -1, `"${opening}" not found`);
  return src.slice(at, src.indexOf("/>", at) + 2);
}

// ---------------------------------------------------------------------------
// The pure helpers, lifted out of ExamScreen.tsx and run.
//
// A top-level declaration ends at the first "}" in column 0 after it, which is
// how this file is formatted; a return type with braces of its own (findRow's)
// is why fnBody is not used here.
function topLevel(src: string, head: string): string {
  const at = src.indexOf(head);
  assert.notEqual(at, -1, `"${head}" not found at the top level of ExamScreen.tsx`);
  const end = src.indexOf("\n}\n", at);
  assert.notEqual(end, -1, `"${head}" never closes`);
  return src.slice(at, end + 2);
}

function constLine(src: string, name: string): string {
  const line = src.match(new RegExp(`^const ${name}\\b.*;$`, "m"));
  assert.ok(line, `const ${name} not found`);
  return line[0];
}

type Row = { id: string; target: string; startOffset: number; colour?: string };
type RowMap = ReadonlyMap<string, Row[]>;
type Helpers = {
  NO_ANNOTATIONS: Row[];
  withQuestionRows: (map: RowMap, questionId: string, fn: (rows: Row[]) => Row[]) => RowMap;
  withEveryQuestionRows: (map: RowMap, fn: (rows: Row[]) => Row[]) => RowMap;
  findRow: (map: RowMap, match: (a: Row) => boolean) => { questionId: string; row: Row } | null;
  mergeLoadedAnnotations: (local: RowMap, loaded: Record<string, Row[]>, removed: ReadonlySet<string>) => RowMap;
  figureSources: (question: {
    stimulusHtml: string | null;
    stemHtml: string;
    choices: { html: string }[] | null;
  }) => string[];
};

function loadHelpers(): Helpers {
  const source = [
    constLine(screenRaw, "NO_ANNOTATIONS"),
    constLine(screenRaw, "FIGURE_SRC"),
    constLine(screenRaw, "MAX_WARMED_FIGURES"),
    topLevel(screenRaw, "function withQuestionRows("),
    topLevel(screenRaw, "function withEveryQuestionRows("),
    topLevel(screenRaw, "function findRow("),
    topLevel(screenRaw, "function mergeLoadedAnnotations("),
    topLevel(screenRaw, "function figureSources("),
    "module.exports = { NO_ANNOTATIONS, withQuestionRows, withEveryQuestionRows, findRow, mergeLoadedAnnotations, figureSources };",
  ].join("\n\n");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: "exam-screen-helpers.ts",
  }).outputText;
  // `cjs`, not `module`: see tests/desmos-topbar-warm.test.ts for the lint
  // rule that forbids a variable of that name even in a test. Run in THIS
  // realm, not a fresh vm context, so the arrays and maps it hands back are
  // ordinary ones that assert.deepEqual will compare by value.
  const cjs = { exports: {} as Record<string, unknown> };
  const wrapped = vm.runInThisContext(`(function (module, exports) {\n${js}\n})`) as (
    m: typeof cjs,
    e: Record<string, unknown>
  ) => void;
  wrapped(cjs, cjs.exports);
  return cjs.exports as unknown as Helpers;
}

const row = (id: string, startOffset = 0, colour = "yellow"): Row => ({
  id,
  target: "stimulus",
  startOffset,
  colour,
});

// ---------------------------------------------------------------------------
// 2. ONE READ PER MODULE

describe("mock-annotations.ts: one session-wide read, still only the student's own rows", () => {
  test("it stays a use-server module whose every export is async", () => {
    // One non-async export silently throws the WHOLE module away in Turbopack
    // - every highlight write with it - while build, typecheck and lint stay
    // green. See the use-server export trap.
    assert.match(annotationsModule.trimStart(), /^"use server";/);
    const exportsFound = annotationsModule.match(/^export\b.*$/gm) ?? [];
    assert.ok(exportsFound.length > 0);
    for (const line of exportsFound) {
      assert.match(line, /^export (async function |type )/, `a non-async export: ${line}`);
    }
  });

  test("the session-wide read derives the user itself and filters by user AND session", () => {
    // Every async export of a use-server module is a public endpoint. The
    // caller hands over a session id, nothing else; who is asking is the
    // server's to establish.
    const body = fnBody(annotationsModule, "export async function getMockSessionAnnotations(");
    const who = body.indexOf("await getCurrentUserId()");
    const query = body.indexOf('.from("mock_annotations")');
    assert.ok(who !== -1, "it does not establish the user");
    assert.ok(query !== -1 && who < query, "the user is established after the query, or not at all");
    assert.match(body, /\.eq\("user_id", userId\)/);
    assert.match(body, /\.eq\("session_id", sessionId\)/);
    // The whole session in one go - that is the point of it.
    assert.doesNotMatch(body, /\.eq\("question_id"/);
  });

  test("it pages, in a stable order, so a long sitting is never silently cut at 1,000 rows", () => {
    const body = fnBody(annotationsModule, "export async function getMockSessionAnnotations(");
    assert.match(body, /fetchAllRows/);
    assert.match(body, /\.range\(from, to\)/);
    // Paging on a non-unique order can skip or repeat rows between pages; the
    // id breaks every tie.
    assert.match(body, /\.order\("id"/);
  });

  test("its answer is grouped by question, so one question's marks never reach another's passage", () => {
    const body = fnBody(annotationsModule, "export async function getMockSessionAnnotations(");
    assert.match(body, /question_id/);
    assert.match(annotationsModule, /getMockSessionAnnotations\([^)]*\): Promise<Record<string, Annotation\[\]>>/);
  });

  test("a malformed session id is refused before the database sees it", () => {
    const body = fnBody(annotationsModule, "export async function getMockSessionAnnotations(");
    assert.match(body, /isUuidShaped\(sessionId\)/);
  });

  test("every function that reads or writes the table filters on the signed-in user", () => {
    const names = [...annotationsModule.matchAll(/^export async function (\w+)\(/gm)].map((m) => m[1]);
    assert.ok(names.length >= 5, `expected the read and four writes, found ${names.join(", ")}`);
    for (const name of names) {
      const body = fnBody(annotationsModule, `export async function ${name}(`);
      assert.match(body, /await getCurrentUserId\(\)/, `${name} does not establish the user`);
      assert.match(body, /\.eq\("user_id", userId\)|user_id: userId/, `${name} is not filtered by user`);
    }
  });
});

describe("ExamScreen: highlights are read once per module, never once per question", () => {
  test("the per-question read is gone from the exam screen", () => {
    assert.doesNotMatch(screen, /\bgetMockAnnotations\b/);
  });

  test("the session-wide read is issued from one place, and a module that already has it returns first", () => {
    const calls = screen.match(/getMockSessionAnnotations\(/g) ?? [];
    assert.equal(calls.length, 1, "the read is issued from more than one place");
    const effect = effectAround(screen, "getMockSessionAnnotations(");
    const before = effect.slice(0, effect.indexOf("getMockSessionAnnotations("));
    // Keyed on the module, so a Next press can never become a read again.
    assert.match(before, /if \(\w+Ref\.current === moduleSeq\) return;/);
    assert.match(before, /state\.phase !== "live"/);
  });

  test("a read that failed is retried later, a read that worked is not repeated", () => {
    const effect = effectAround(screen, "getMockSessionAnnotations(");
    const failure = effect.slice(effect.indexOf(".catch("));
    assert.match(failure, /Ref\.current = null/, "a failed read pins the module as loaded and never retries");
  });

  test("an empty question keeps the one shared empty list, so its passage is not rebuilt", () => {
    // A fresh [] is a new identity, and AnnotatableHtml re-parses the passage
    // whenever that changes - a hitch under the student's eyes that also
    // wipes a selection they had started.
    assert.match(screen, /\.length\s*\?\s*rows\s*:\s*NO_ANNOTATIONS/);
    assert.match(screen, /const NO_ANNOTATIONS: Annotation\[\] = \[\];/);
  });

  test("the module's read merges with marks made while it was in flight instead of replacing them", () => {
    const effect = effectAround(screen, "getMockSessionAnnotations(");
    assert.match(effect, /setAnnotationsByQuestion\(\(prev\) => mergeLoadedAnnotations\(prev, /);
    const merge = fnBody(screen, "function mergeLoadedAnnotations(");
    // Local rows the read did not include (made after it left) are kept.
    assert.match(merge, /filter\(\(a\) => !serverIds\.has\(a\.id\)\)/);
  });

  test("a write lands in the question it was drawn on, whatever is on screen when it returns", () => {
    const save = fnBody(screen, "function handleSaveHighlight(");
    assert.match(save, /const questionId = current\.id;/);
    // The old guard dropped a highlight on the floor when the student had
    // moved on before the server answered.
    assert.doesNotMatch(save, /prev\.questionId !== questionId/);
    const writes = save.match(/withQuestionRows\(prev, (\w+),/g) ?? [];
    assert.ok(writes.length >= 3, "the paint, the confirm and the undo all have to name the question");
    for (const w of writes) assert.match(w, /withQuestionRows\(prev, questionId,/);
  });
});

describe("the highlight map helpers, run: only the question that changed gets a new array", () => {
  // Identity is what AnnotatableHtml repaints on. A helper that hands an
  // untouched question a fresh array rebuilds that passage for nothing; one
  // that hands back a fresh map on a no-op re-renders the whole exam.
  const h = loadHelpers();

  test("a write to one question leaves every other question's list as the same array", () => {
    const q2 = [row("b")];
    const map: RowMap = new Map([
      ["q1", [row("a")]],
      ["q2", q2],
    ]);
    const next = h.withQuestionRows(map, "q1", (rows) => [...rows, row("pending-1", 9)]);
    assert.notEqual(next, map);
    assert.equal(next.get("q2"), q2, "an untouched question was handed a new array");
    assert.deepEqual(
      next.get("q1")!.map((a) => a.id),
      ["a", "pending-1"]
    );
    // The original is never mutated - React state.
    assert.deepEqual(
      map.get("q1")!.map((a) => a.id),
      ["a"]
    );
  });

  test("a no-op hands back the very same map, and an unknown question starts from the shared empty list", () => {
    const map: RowMap = new Map([["q1", [row("a")]]]);
    assert.equal(
      h.withQuestionRows(map, "q1", (rows) => rows),
      map
    );
    let seen: Row[] | null = null;
    const same = h.withQuestionRows(map, "q9", (rows) => {
      seen = rows;
      return rows;
    });
    assert.equal(same, map);
    assert.equal(seen, h.NO_ANNOTATIONS, "a question with no marks was handed a fresh []");
  });

  test("an edit by row id touches only the list that holds the row", () => {
    const q1 = [row("a")];
    const q2 = [row("b")];
    const map: RowMap = new Map([
      ["q1", q1],
      ["q2", q2],
    ]);
    const recolour = (rows: Row[]) =>
      rows.some((a) => a.id === "b") ? rows.map((a) => (a.id === "b" ? { ...a, colour: "pink" } : a)) : rows;
    const next = h.withEveryQuestionRows(map, recolour);
    assert.equal(next.get("q1"), q1);
    assert.equal(next.get("q2")![0].colour, "pink");
    const untouched = h.withEveryQuestionRows(map, (rows) => rows);
    assert.equal(untouched, map, "an edit that matched nothing still re-rendered the exam");
  });

  test("findRow says which question a mark lives on, and nothing for a mark that is gone", () => {
    const map: RowMap = new Map([
      ["q1", [row("a")]],
      ["q2", [row("b", 4)]],
    ]);
    const found = h.findRow(map, (a) => a.id === "b");
    assert.ok(found);
    assert.equal(found.questionId, "q2");
    assert.equal(found.row.startOffset, 4);
    assert.equal(
      h.findRow(map, (a) => a.id === "zzz"),
      null
    );
  });

  // Nothing removed by the student in these three; what a removal does to the
  // merge is pinned in tests/fu-mock-screen-followups.test.ts.
  const NONE_REMOVED: ReadonlySet<string> = new Set();

  test("the module's read keeps a mark drawn while it was in flight", () => {
    // The read leaves as the module starts. A student who highlights before
    // it lands must not watch that mark disappear when it does.
    const local: RowMap = new Map([["q1", [row("pending-1", 30)]]]);
    const merged = h.mergeLoadedAnnotations(local, { q1: [row("s1", 2), row("s2", 10)] }, NONE_REMOVED);
    assert.deepEqual(
      merged.get("q1")!.map((a) => a.id),
      ["s1", "s2", "pending-1"]
    );
  });

  test("this tab's copy of a stored mark wins over the read's older one", () => {
    // Every edit the screen shows has reached the server or is queued to, so
    // the screen's copy is the newer of the two.
    const local: RowMap = new Map([["q1", [row("s1", 2, "pink")]]]);
    const merged = h.mergeLoadedAnnotations(local, { q1: [row("s1", 2, "yellow")] }, NONE_REMOVED);
    assert.equal(merged.get("q1")!.length, 1);
    assert.equal(merged.get("q1")![0].colour, "pink");
  });

  test("a question the read has nothing for keeps its array, and an empty read changes nothing", () => {
    const q2 = [row("pending-3")];
    const local: RowMap = new Map([["q2", q2]]);
    const merged = h.mergeLoadedAnnotations(local, { q1: [row("s1")] }, NONE_REMOVED);
    assert.equal(merged.get("q2"), q2, "a question the server had nothing for was rebuilt");
    assert.equal(h.mergeLoadedAnnotations(local, {}, NONE_REMOVED), local, "an empty read re-rendered the exam");
    assert.equal(h.mergeLoadedAnnotations(local, { q2: [] }, NONE_REMOVED), local);
  });
});

// ---------------------------------------------------------------------------
// 5. HIGHLIGHTS PAINT AT ONCE, AND A FAILURE SAYS SO

describe("ExamScreen: a highlight paints the moment it is made, and a failure says so", () => {
  const save = fnBody(screen, "function handleSaveHighlight(");

  test("the mark is drawn before the server is asked", () => {
    const paint = save.indexOf("setAnnotationsByQuestion(");
    const ask = save.indexOf("saveMockHighlight(");
    assert.ok(paint !== -1 && ask !== -1 && paint < ask, "the screen still waits for the server");
    assert.match(save, /id: pendingId/);
    assert.match(screen, /const PENDING_PREFIX = "pending-";/);
  });

  test("an invented id never reaches the server", () => {
    // A pending id posted as a real one is a uuid cast error - a failed save,
    // or worse, a delete aimed at nothing while the real row survives.
    assert.match(save, /replaceIds: request\.replaceIds\s*\.map\(realAnnotationId\)/);
    assert.doesNotMatch(save, /replaceIds: request\.replaceIds\s*[,}]/);
    for (const action of ["setMockAnnotationStyle", "setMockAnnotationNote", "removeMockAnnotation"]) {
      assert.doesNotMatch(
        screen,
        new RegExp(`${action}\\(annotationId\\b`),
        `${action} is handed the id straight from the screen, which may be a pending one`
      );
    }
    const real = fnBody(screen, "function realAnnotationId(");
    assert.match(real, /isPendingAnnotationId\(id\)/);
    assert.match(real, /\?\? null/, "an id whose save never landed must resolve to nothing");
  });

  test("a refused or dropped save takes the mark back off, puts back what it swallowed, and says so", () => {
    assert.match(save, /const created = await saveMockHighlight\([\s\S]*?\)\.catch\(\(\) => null\);/);
    const failure = save.slice(save.indexOf("if (!created)"));
    assert.ok(failure.length > 0, "nothing handles a save that did not land");
    const branch = failure.slice(0, failure.indexOf("return;"));
    assert.match(branch, /filter\(\(a\) => a\.id !== pendingId\)/);
    assert.match(branch, /restore/);
    assert.match(branch, /setSaveNotice\(/);
  });

  test("the stored row takes the pending one's place without losing an edit made meanwhile", () => {
    // Swapped in place, keeping what is on screen (a recolor made while it
    // was pending is sent separately, in order) and dropping any copy of the
    // same id an upsert handed back twice.
    assert.match(save, /\{ \.\.\.a, id: storedId \}/);
    assert.match(save, /filter\(\(a\) => a\.id !== storedId\)/);
    // The note opens on the row the server minted, never on the pending id a
    // note typed into would be thrown away from.
    assert.match(save, /if \(openNote\) focusNote\(storedId\)/);
    assert.doesNotMatch(save, /focusNote\(pendingId\)/);
  });

  test("every annotation write goes out through one queue, in the order the student made them", () => {
    // A delete of a pending mark must run after the save that mints its id,
    // and a re-highlight of the same words after that delete - the upsert
    // would otherwise hand the new mark the old row, and the delete would
    // take it away.
    const queue = fnBody(screen, "function queueAnnotationWrite(");
    assert.match(queue, /annotationWritesRef\.current = annotationWritesRef\.current\.then\(write\)/);
    for (const [handler, action] of [
      ["function handleSaveHighlight(", "saveMockHighlight("],
      ["function handleRestyleAnnotation(", "setMockAnnotationStyle("],
      ["function handleSaveNote(", "setMockAnnotationNote("],
      ["function handleRemoveAnnotation(", "removeMockAnnotation("],
    ]) {
      const body = fnBody(screen, handler);
      const queued = body.indexOf("queueAnnotationWrite(");
      assert.ok(queued !== -1 && queued < body.indexOf(action), `${handler} writes outside the queue`);
      assert.ok(body.indexOf("setAnnotationsByQuestion(") < queued, `${handler} waits before it paints`);
    }
  });

  test("a failed recolor, note or delete is announced, not lost as an unhandled rejection", () => {
    for (const handler of [
      "function handleRestyleAnnotation(",
      "function handleSaveNote(",
      "function handleRemoveAnnotation(",
    ]) {
      const body = fnBody(screen, handler);
      assert.match(body, /catch \{[\s\S]*?setSaveNotice\(/, `${handler} fails in silence`);
    }
  });

  test("the notice is announced and closes with a 44px control", () => {
    // shownSaveNotice: the notice of the module on screen only - see
    // tests/fu-mock-screen-followups.test.ts.
    const at = screen.indexOf("{shownSaveNotice && (");
    assert.notEqual(at, -1, "the notice is never rendered");
    const notice = screen.slice(at, screen.indexOf("</button>", at));
    assert.match(notice, /role="alert"/);
    assert.match(notice, /onClick=\{\(\) => setSaveNotice\(null\)\}/);
    assert.match(notice, /min-h-11 min-w-11/);
  });

  test("the notice floats in the zero-height slot, so it never moves the question", () => {
    // The save bar was taken out of the column's flow because mounting it
    // shoved the whole question down and back up. A notice in the flow would
    // bring that back; one at the foot of the screen would sit on Next.
    const slot = screen.indexOf('<div className="relative z-20 h-0 shrink-0">');
    assert.notEqual(slot, -1, "the zero-height slot is gone");
    const notice = screen.indexOf("{shownSaveNotice && (");
    // Between the slot's opening and the question column that follows it.
    const column = screen.indexOf('{view === "review" ?', slot);
    assert.ok(notice > slot && notice < column, "the notice is not in the slot");
    assert.match(screen.slice(slot, notice), /<div className="absolute inset-x-0 top-0 flex flex-col">/);
    // The save bar stacks above it in that column instead of positioning
    // itself, or the two would cover each other.
    assert.doesNotMatch(fnBody(screen, "function SaveIndicator("), /\babsolute\b/);
  });

  test("a failed save puts back only marks that really exist", () => {
    // A swallowed mark may itself have been pending, and its own save may
    // have failed too. Restoring it would draw a highlight that is not there.
    const failure = save.slice(save.indexOf("if (!created)"));
    const branch = failure.slice(0, failure.indexOf("return;"));
    assert.match(branch, /swallowed\.flatMap\([\s\S]*?realAnnotationId\(a\.id\)/);
    assert.match(branch, /resolvedIdsRef\.current\.set\(pendingId, null\)/);
  });

  test("a delete that fails puts the mark back before it says so", () => {
    const remove = fnBody(screen, "function handleRemoveAnnotation(");
    const caught = remove.slice(remove.indexOf("catch {"));
    const putBack = caught.indexOf("setAnnotationsByQuestion(");
    assert.ok(putBack !== -1 && putBack < caught.indexOf("setSaveNotice("), "the mark stays gone while the server still has it");
  });

  test("the handlers no longer return a promise anyone has to remember to catch", () => {
    // They used to be async and await the server action directly, behind a
    // `void` at the call site - so a dropped request was an unhandled
    // rejection. The waiting now happens inside the queue, which catches.
    for (const name of ["handleSaveHighlight", "handleRestyleAnnotation", "handleSaveNote", "handleRemoveAnnotation"]) {
      assert.doesNotMatch(screen, new RegExp(`async function ${name}\\(`), `${name} is async again`);
    }
  });
});

// ---------------------------------------------------------------------------
// 1. THE CALCULATOR IS WARM BEFORE IT IS TAPPED

describe("ExamScreen: the Math calculator is warm before it is tapped", () => {
  test("it uses DesmosCalculator's own warmers rather than a copy of them", () => {
    const imp = screen.match(/import \{([^}]*)\} from "@\/components\/practice\/DesmosCalculator";/);
    assert.ok(imp, "DesmosCalculator is not imported");
    assert.match(imp[1], /\bwarmDesmos\b/);
    assert.match(imp[1], /\bprefetchDesmosNow\b/);
  });

  test("it warms at idle whenever a Math module is running or about to start", () => {
    // The instructions card is the best moment of all: no clock is running.
    const effect = effectAround(screen, "whenIdle(warmDesmos");
    const gate = effect.match(/if \(!(\w+)\) return;/);
    assert.ok(gate, "the warm-up is not gated");
    const definition = screen.match(new RegExp(`const ${gate[1]} =([^;]+);`));
    assert.ok(definition, `${gate[1]} is not defined`);
    assert.match(definition[1], /section === "math"/);
    assert.match(definition[1], /"awaiting_start"/);
    assert.match(definition[1], /"live"/);
  });

  test("idle means idle: requestIdleCallback, a timer where there is none, and both canceled", () => {
    const idle = fnBody(screen, "function whenIdle(");
    assert.match(idle, /requestIdleCallback\(/);
    assert.match(idle, /cancelIdleCallback/);
    assert.match(idle, /setTimeout\(/);
    assert.match(idle, /clearTimeout\(/);
  });

  test("the calculator itself is still built only on the first tap", () => {
    // Warming fetches a script; it must not mount a multi-megabyte Desmos
    // instance nobody asked for.
    assert.match(screen, /\{mathTools && calculatorMounted && \(/);
    assert.equal((screen.match(/setCalculatorMounted\(true\)/g) ?? []).length, 1);
  });

  test("a finger on the Calculator button starts the download before the click lands", () => {
    const tool = fnBody(barFile, "function BarButton(");
    assert.match(tool, /onPointerEnter=\{onIntent\}/);
    assert.match(tool, /onPointerDown=\{onIntent\}/);
    assert.match(tool, /\bmin-h-11\b/);
    assert.match(tool, /\bmin-w-11\b/);
    const calculator = screen.slice(screen.lastIndexOf("<BarButton", screen.indexOf('label={t("Calculator")}')));
    assert.match(calculator.slice(0, calculator.indexOf("/>")), /onIntent=\{prefetchDesmosNow\}/);
    // Only the calculator: the reference sheet has nothing expensive to start,
    // and running 4 MB of Desmos because a finger brushed Reference would be
    // the mid-question freeze warmDesmos exists to avoid.
    assert.equal((screen.match(/onIntent=\{/g) ?? []).length, 1);
  });
});

// ---------------------------------------------------------------------------
// 3. THE NEXT QUESTION'S PICTURES ARE ALREADY HERE

describe("ExamScreen: the next question's pictures are fetched while this one is read", () => {
  // The call site, not the helper's own definition further up the file.
  const WARM_CALL = "figureSources(nextQuestion)";

  test("one question ahead, never the module", () => {
    // The module is already on the phone; warming all of it would spend a
    // metered student's data on questions they may never reach.
    const effect = effectAround(screen, WARM_CALL);
    assert.match(screen, /const nextQuestion = questions\[index \+ 1\]/);
    assert.match(effect, /figureSources\(nextQuestion\)/);
    assert.doesNotMatch(effect, /questions\.(map|forEach|flatMap)\(/);
    assert.doesNotMatch(screen, /questions\[index \+ 2\]/);
  });

  test("at idle, behind the question on screen", () => {
    const effect = effectAround(screen, WARM_CALL);
    assert.match(effect, /whenIdle\(/);
    assert.match(effect, /fetchPriority = "low"/);
    assert.match(effect, /mayWarmFigures\(\)/);
  });

  test("Data Saver and 2g switch it off", () => {
    const gate = fnBody(screen, "function mayWarmFigures(");
    assert.match(gate, /saveData/);
    assert.match(gate, /"2g"/);
    assert.match(gate, /"slow-2g"/);
  });

  test("a warmed picture is held until it lands, so the browser cannot drop the request", () => {
    const effect = effectAround(screen, WARM_CALL);
    assert.match(effect, /new Image\(\)/);
    assert.match(effect, /warmedFiguresRef\.current\.set\(/);
  });

  test("it reads only what is painted: stimulus, stem and choices - never anything answer-shaped", () => {
    const sources = fnBody(screen, "function figureSources(");
    assert.match(sources, /stimulusHtml/);
    assert.match(sources, /stemHtml/);
    assert.match(sources, /choice\.html/);
    assert.doesNotMatch(sources, /correct|answer|rationale/i);
    assert.match(sources, /\^https\?:/, "data: URIs are not skipped");
  });

  test("run: it finds stimulus, stem and choice pictures, once each, and skips what needs no fetch", () => {
    const { figureSources } = loadHelpers();
    const urls = figureSources({
      stimulusHtml: '<p>Table</p><img src="https://s.supabase.co/q/fig.png" width="300">',
      stemHtml:
        '<math></math><img class="math" src="https://s.supabase.co/q/eq.png?v=1&amp;w=2">' +
        '<img src="data:image/png;base64,AAAA">',
      choices: [
        { html: "<img src='https://s.supabase.co/q/a.png'>" },
        { html: '<img src="https://s.supabase.co/q/fig.png">' },
      ],
    });
    assert.deepEqual(urls, [
      "https://s.supabase.co/q/fig.png",
      // Entity-decoded, so it is the URL the <img> will actually request.
      "https://s.supabase.co/q/eq.png?v=1&w=2",
      "https://s.supabase.co/q/a.png",
    ]);
  });

  test("run: a question with no passage and no choices (a grid-in) is fine, and one bad import is capped", () => {
    const { figureSources } = loadHelpers();
    assert.deepEqual(figureSources({ stimulusHtml: null, stemHtml: "<p>no pictures</p>", choices: null }), []);
    const many = Array.from({ length: 40 }, (_, i) => `<img src="https://s.supabase.co/q/${i}.png">`).join("");
    assert.equal(figureSources({ stimulusHtml: many, stemHtml: "", choices: null }).length, 12);
  });

  test("the URL pattern finds every figure, in either quote style, and nothing that is not an <img>", () => {
    const literal = screenRaw.match(/const FIGURE_SRC = \/(.+)\/([a-z]*);/);
    assert.ok(literal, "FIGURE_SRC is not a regex literal any more");
    const pattern = new RegExp(literal[1], literal[2]);
    assert.ok(pattern.flags.includes("g"), "matchAll needs the global flag");
    const html =
      '<p>x</p><img class="math" src="https://a.supabase.co/q/1.png" width="54">' +
      "<img alt='graph' src='https://a.supabase.co/q/2.png'>" +
      '<svg><image href="https://a.supabase.co/q/3.png"/></svg>' +
      '<IMG SRC="https://a.supabase.co/q/4.png">';
    const found = [...html.matchAll(pattern)].map((m) => m[1]);
    assert.deepEqual(found, [
      "https://a.supabase.co/q/1.png",
      "https://a.supabase.co/q/2.png",
      "https://a.supabase.co/q/4.png",
    ]);
  });
});

// ---------------------------------------------------------------------------
// 4. LEAVING ANSWERS THE TAP

describe("ExamScreen: leaving the exam answers the tap", () => {
  test("the dialog stays up after Leave is pressed, with both buttons disabled", () => {
    const dialog = jsxElement(screen, "<LeaveExamDialog");
    const confirm = dialog.slice(dialog.indexOf("onConfirm="));
    assert.doesNotMatch(confirm, /setLeavePrompt\(null\)/, "confirming still closes the dialog at once");
    const body = fnBody(screen, "function LeaveExamDialog(");
    assert.equal((body.match(/disabled=\{leaving\}/g) ?? []).length, 2);
  });

  test("it says what it is waiting for", () => {
    const body = fnBody(screen, "function LeaveExamDialog(");
    assert.match(body, /Saving your answers…/);
    assert.match(body, /Leaving…/);
    assert.match(jsxElement(screen, "<LeaveExamDialog"), /saving=\{status\.pendingCount > 0\}/);
  });

  test("Escape and Stay do nothing once the student is on the way out", () => {
    const dialog = jsxElement(screen, "<LeaveExamDialog");
    assert.match(dialog, /onCancel=\{\(\) => \{\s*if \(leaving\) return;/);
  });

  test("a second press cannot start a second exit, and the wait is spoken as well as shown", () => {
    const leave = screen.slice(screen.indexOf("const leaveExam = useCallback("));
    const body = leave.slice(0, leave.indexOf("[flush, router, unsentAnswers]"));
    const guard = body.indexOf("if (leavingRef.current) return;");
    assert.ok(guard !== -1 && guard < body.indexOf("leavingRef.current = true"), "two quick taps run two exits");
    // A disabled button loses focus, so its new label alone is silent to a
    // screen reader.
    assert.match(fnBody(screen, "function LeaveExamDialog("), /role="status"[^>]*>\s*\{leaving \? pendingLabel : ""\}/);
  });

  test("the wait for the save queue is capped, and the strike detector is off before it starts", () => {
    const leave = screen.slice(screen.indexOf("const leaveExam = useCallback("));
    const body = leave.slice(0, leave.indexOf("[flush, router, unsentAnswers]"));
    assert.match(body, /Promise\.race\(\[\s*sendWaitingAnswers\(flush,/);
    assert.match(body, /setTimeout\(resolve, LEAVE_FLUSH_CAP_MS\)/);
    assert.ok(body.indexOf("leavingRef.current = true") < body.indexOf("await"));
  });

  test("the page it goes to is fetched while the student reads the warning", () => {
    const open = screen.slice(screen.indexOf("const openLeavePrompt = useCallback("));
    assert.match(open.slice(0, 400), /router\.prefetch\(leaveDestination\(kind\)\)/);
    assert.match(screen, /onContinueLater=\{\(\) => openLeavePrompt\("later"\)\}/);
    assert.match(screen, /onCloseMock=\{\(\) => openLeavePrompt\("close"\)\}/);
  });
});

// ---------------------------------------------------------------------------
// 6. THE TOOLS NEVER SLIDE OVER THE CLOCK

describe("ExamScreen: the top bar's tools never slide over the countdown", () => {
  // The two side regions of the strip both grow from a zero basis, so each gets
  // half of what the clock leaves. At 360px the tools' half was ~15px narrower
  // than the three 44px buttons, and with justify-end the overflow spilled
  // LEFT, onto the last digit of the clock. The strip itself is shared, and
  // tests/desmos-topbar-strip.test.ts holds the rest of its rules.
  const strip = fnBody(barFile, "export function QuestionBar(");
  const regionAround = (child: string) => {
    const at = strip.indexOf(child);
    assert.notEqual(at, -1, `the strip draws no ${child}`);
    return strip.slice(strip.lastIndexOf("<div", at), at);
  };
  const filled = screen.slice(screen.indexOf("<QuestionBar"), screen.indexOf("</QuestionBar>"));
  const start = filled.indexOf("start={");
  const clock = filled.indexOf("clock={");
  const end = filled.indexOf("end={");

  test("the exam fills the shared strip: the label, the countdown, the tools", () => {
    assert.ok(start !== -1 && clock > start && end > clock, "the strip is filled in some other way");
    const countdown = filled.indexOf("<Countdown");
    assert.ok(countdown > clock && countdown < end, "the countdown is not in the middle of the strip");
    assert.ok(filled.indexOf("<BarButton") > end, "a tool stands outside the tools region");
  });

  test("the tool group cannot shrink below its own buttons", () => {
    const tools = regionAround("{end}");
    assert.match(tools, /\bmin-w-fit\b/);
    assert.doesNotMatch(tools, /\bmin-w-0\b/);
    assert.match(fnBody(barFile, "function BarButton("), /\bshrink-0\b/, "a tool can be squeezed");
  });

  test("the module label gives way instead, both of its lines truncating", () => {
    assert.match(regionAround("{start}"), /\bmin-w-0\b/, "the left region cannot give way");
    const left = filled.slice(start, clock);
    assert.match(left, /^start=\{\s*<div className="[^"]*\bmin-w-0\b/, "the label's box cannot give way");
    const lines = left.match(/<p className="[^"]*"/g) ?? [];
    assert.equal(lines.length, 2);
    for (const line of lines) assert.match(line, /\btruncate\b/, `${line} can still spill under the clock`);
  });
});

// ---------------------------------------------------------------------------
// E4. BACK NEVER DRAWS AN OLD EXAM
//
// Next restores the exam page's first state on Back without asking the
// server. After a finished exam that drew "Module 1 of 4, Start module"; in a
// running module, a clock with time already spent.

describe("ExamScreen: a first state brought back by Back is replaced before it is drawn", () => {
  test("a used first state is remembered by identity, as practice does", () => {
    assert.match(screen, /const usedInitialStates = new WeakSet<ExamState>\(\);/);
    assert.match(screen, /useState\(\(\) => usedInitialStates\.has\(initialState\)\)/);
  });

  test("the screen asks the server and shows nothing old meanwhile", () => {
    const effect = screen.slice(screen.indexOf("if (!usedInitialStates.has(initialState)) {"));
    assert.match(effect.slice(0, 900), /usedInitialStates\.add\(initialState\);\s*return;/);
    assert.match(effect.slice(0, 900), /getExamState\(initialState\.sessionId\)/);
    const refreshingAt = screen.indexOf("if (refreshing) {");
    assert.ok(refreshingAt !== -1, "nothing holds the old state back while the new one is read");
    assert.ok(refreshingAt < screen.indexOf('if (state.phase === "awaiting_start" && activeModule) {'));
  });

  test("a running clock seen on a start card counts as the exam having moved", () => {
    assert.match(screen, /state\.phase === "awaiting_start" && clock\.expiresAtMs !== null/);
  });
});
