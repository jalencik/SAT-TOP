import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// A NOTE TYPED ON A JUST-SAVED PAST-PAPER HIGHLIGHT KEEPS ITS CARD AND
// REACHES THE SERVER.
//
// PastPaperRunner draws a highlight at once under an id it invents (pending)
// and swaps in the stored row's id when the save answers. A mark's own
// popover offers the note button from the moment it is drawn, so a note card
// can already be open - and typed into - when that swap lands. Before this:
//
//   - NotesPanel keyed the card by the mark's current id, so at the swap the
//     card was replaced by a new, empty one (or vanished), the textarea was
//     remounted from under the caret, and what was typed showed nowhere;
//   - NotesPanel's debounced save, scheduled before the swap, fired after it
//     still naming the pending id, and handleSaveNote dropped every pending
//     id as "not saved yet" - so the note was never written at all;
//   - a note saved while the mark was still pending was set on the pending
//     row only, and the swap replaced that row with the server's, note-less.
//
// What is pinned: a pending -> stored map, filled in handleSaveHighlight's
// success branch and handed to NotesPanel as renamedIds (which keeps a card's
// first id as its identity); the same pairs read by the three edit handlers at
// the moment they run; and an edit made while the mark was pending sent the
// moment its row exists.
//
// And the pending ids themselves never reach the server. A highlight drawn
// over a mark whose save is still in flight used to post that mark's pending
// id in replaceIds; the server deletes those AFTER the upsert, Postgres
// refuses "pending-1" in a uuid column (22P02), and a highlight that had saved
// was taken back off the screen. The ids that go out are now resolved, one
// with no row yet is held back and settled by its own save, a mark put back
// after a failed save comes back under its stored id, and a note opened from
// a popover that still holds the pending id finds the card.
//
// Source text, comments stripped - the runner is "use client" and cannot be
// imported under --conditions=react-server, and a comment that merely
// describes the fix must not be able to satisfy these assertions.

const ROOT = path.resolve(__dirname, "..");
// LF, whatever the checkout wrote: bodies are cut out at "\n  }\n".
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const runner = stripComments(read("src/components/practice/PastPaperRunner.tsx"));

// One of the component's own functions, from its declaration to its closing
// brace (two-space indent, the component body's).
const bodyOf = (decl: string) => {
  const at = runner.indexOf(decl);
  return at > -1 ? runner.slice(at, runner.indexOf("\n  }\n", at)) : "";
};
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const save = bodyOf("async function handleSaveHighlight(");
const saveNote = bodyOf("async function handleSaveNote(");
const restyle = bodyOf("async function handleRestyleAnnotation(");
const remove = bodyOf("async function handleRemoveAnnotation(");
const drop = bodyOf("function dropPendingHighlight(");

// The state NotesPanel renders from: pending id -> stored id.
const mapDecl = /const \[(\w+), (set\w+)\] = useState<ReadonlyMap<string, string>>\(/.exec(runner);
const mapName = mapDecl?.[1] ?? "<no map>";
const setMap = mapDecl?.[2] ?? "<no setter>";

// The same pairs for the handlers, found where the success branch writes them.
const refName = /(\w+)\.current\.set\(pendingId, stored\.id\)/.exec(save)?.[1] ?? "<no ref>";

// The success branch: everything after the last way out - the exit for a mark
// deleted while its save was in flight. Cut AFTER that exit's `return;`, not
// at its `if`: a slice that included the exit counted a write moved INTO it
// (made only for marks the student deleted) as one the success branch makes.
const removedAt = save.indexOf("removedPendingRef.current.has(pendingId)");
const removedReturn = removedAt > -1 ? save.indexOf("return;", removedAt) : -1;
const successAt = removedReturn > -1 ? removedReturn + "return;".length : -1;
const success = successAt > -1 ? save.slice(successAt) : "";

describe("a note typed on a just-saved past-paper highlight keeps its card", () => {
  test("the handlers are where this test expects them", () => {
    for (const [name, body] of Object.entries({ save, saveNote, restyle, remove, drop })) {
      assert.ok(body, `${name} is gone or renamed - retarget this test`);
    }
    assert.ok(save.includes("await savePastPaperHighlight("), "handleSaveHighlight no longer saves");
    assert.ok(successAt > -1, "handleSaveHighlight no longer has a deleted-while-saving exit to read past");
    assert.ok(
      save.lastIndexOf("if (!created)") < removedAt,
      "the failure exit now comes after the deleted-while-saving one - move where the success slice starts"
    );
  });

  test("the runner keeps the pending -> stored pairs as state, for NotesPanel to render from", () => {
    assert.ok(
      mapDecl,
      "no useState<ReadonlyMap<string, string>> - NotesPanel has nothing to keep a card's identity by"
    );
  });

  test("the map is filled when a pending highlight's save succeeds, and nowhere else", () => {
    const fill = new RegExp(
      `${escape(setMap)}\\(\\(?(\\w+)\\)? => new Map\\(\\1\\)\\.set\\(pendingId, stored\\.id\\)\\)`
    );
    assert.match(success, fill, "the success branch does not record pending id -> stored id");
    assert.ok(
      save.search(fill) > save.indexOf("await savePastPaperHighlight("),
      "the pair is recorded before the server has minted the row"
    );
    const writes = runner.split(`${setMap}(`).length - 1;
    assert.equal(writes, 1, `${setMap} is called ${writes} times; only the success branch may rename a mark`);
    assert.ok(!drop.includes(setMap), "a failed save must not rename anything");
  });

  test("NotesPanel is handed the map", () => {
    const at = runner.indexOf("<NotesPanel");
    assert.ok(at > -1, "the runner no longer renders NotesPanel");
    assert.equal(runner.indexOf("<NotesPanel", at + 1), -1, "a second NotesPanel - check it too");
    const panel = runner.slice(at, runner.indexOf("/>", at));
    assert.match(
      panel,
      new RegExp(`renamedIds=\\{${escape(mapName)}\\}`),
      "NotesPanel keys the card by the current id, so the swap remounts it empty"
    );
  });

  test("a note card open on the pending mark follows it to the stored id", () => {
    // Without this an EMPTY card opened from the mark's popover vanishes at
    // the swap, because focusId names an id no row has any more.
    assert.match(
      success,
      /setNoteFocus\(\(prev\) => \(prev\?\.id === pendingId \? \{ \.\.\.prev, id: stored\.id \} : prev\)\)/,
      "the open card is left pointing at the pending id"
    );
  });
});

// The helper the handlers resolve an incoming id through - whichever
// function reads the ref.
const helper = (() => {
  for (const m of runner.matchAll(/\n  function (\w+)\((\w+): string\): string \{([\s\S]*?)\n  \}\n/g)) {
    if (m[3].includes(`${refName}.current.get(`)) return { name: m[1], param: m[2], body: m[3] };
  }
  return null;
})();

describe("a write that still names the pending id reaches the stored row", () => {
  test("the success branch writes the same pairs where the handlers can read them", () => {
    assert.match(
      success,
      new RegExp(`${escape(refName)}\\.current\\.set\\(pendingId, stored\\.id\\)`),
      "the handlers have no way to learn a pending mark's stored id"
    );
    assert.match(runner, new RegExp(`const ${escape(refName)} = useRef<`), `${refName} is not a ref`);
  });

  test("the resolver turns a resolved pending id into the stored one, and leaves others alone", () => {
    assert.ok(helper, `no function reads ${refName}.current.get(...) - the handlers cannot resolve an id`);
    const resolve = (pairs: [string, string][], id: string) =>
      new Function(refName, helper.param, helper.body)({ current: new Map(pairs) }, id) as string;
    assert.equal(resolve([["pending-1", "row-1"]], "pending-1"), "row-1");
    assert.equal(resolve([["pending-1", "row-1"]], "pending-2"), "pending-2", "an unanswered save stays pending");
    assert.equal(resolve([["pending-1", "row-1"]], "row-9"), "row-9", "a stored id is passed through");
  });

  for (const [name, server] of [
    ["handleSaveNote", "setPastPaperAnnotationNote"],
    ["handleRestyleAnnotation", "setPastPaperAnnotationStyle"],
    ["handleRemoveAnnotation", "removePastPaperAnnotation"],
  ] as const) {
    test(`${name} resolves the id before it decides anything`, () => {
      assert.ok(helper, "no resolver - see the test above");
      const body = bodyOf(`async function ${name}(`);
      const line = new RegExp(`const (\\w+) = ${escape(helper.name)}\\(annotationId\\);`).exec(body);
      assert.ok(line, `${name} acts on the id it was handed, so a save fired after the swap is dropped`);
      const resolved = line[1];
      const after = body.slice(line.index + line[0].length);
      assert.ok(
        !/\bannotationId\b/.test(after),
        `${name} still uses the unresolved id after resolving it`
      );
      assert.match(after, new RegExp(`isPendingAnnotationId\\(${resolved}\\)`));
      assert.match(after, new RegExp(`${server}\\(${resolved}\\b`), `${name} posts something other than the stored id`);
    });
  }
});

describe("an edit made while the mark was pending is sent once its row exists", () => {
  // The pending branch of a handler: from its isPendingAnnotationId check to
  // the return that ends it.
  const pendingBranch = (body: string) => {
    const at = body.indexOf("if (isPendingAnnotationId(");
    return at > -1 ? body.slice(at, body.indexOf("return;", at)) : "";
  };
  const editsRef = /(\w+)\.current\.get\(pendingId\)/.exec(success)?.[1] ?? "<no edits ref>";

  test("the success branch picks up what was changed on the pending mark", () => {
    assert.match(success, /(\w+)\.current\.get\(pendingId\)/, "nothing made while pending is ever read back");
    assert.notEqual(editsRef, refName, "the edits and the id pairs are different things");
    assert.match(success, new RegExp(`${escape(editsRef)}\\.current\\.delete\\(pendingId\\)`));
  });

  test("a note saved while pending is kept for the row, and sent under the stored id", () => {
    const branch = pendingBranch(saveNote);
    assert.ok(branch, "handleSaveNote no longer has a pending branch");
    assert.match(branch, new RegExp(`${escape(editsRef)}\\.current`), "the note is thrown away while pending");
    assert.match(branch, /note: trimmed/);
    assert.match(success, /handleSaveNote\(stored\.id, /, "the kept note is never sent");
  });

  test("a recolour made while pending is kept too, and sent under the stored id", () => {
    const branch = pendingBranch(restyle);
    assert.ok(branch, "handleRestyleAnnotation no longer has a pending branch");
    assert.match(branch, new RegExp(`${escape(editsRef)}\\.current`), "the colour is thrown away while pending");
    assert.match(success, /handleRestyleAnnotation\(stored\.id, /, "the kept colour is never sent");
  });

  test("a mark that never got a row takes its edits with it", () => {
    assert.match(drop, new RegExp(`${escape(editsRef)}\\.current\\.delete\\(pendingId\\)`), "a failed save leaks its edits");
    const removed = save.slice(save.indexOf("removedPendingRef.current.has(pendingId)"));
    const exit = removed.slice(0, removed.indexOf("return;"));
    assert.match(exit, new RegExp(`${escape(editsRef)}\\.current\\.delete\\(pendingId\\)`), "a deleted mark's edits are kept");
  });
});

// ---------------------------------------------------------------------------
// A pending id is never posted to the server.
// ---------------------------------------------------------------------------

// A parameter list split at its top-level commas, names only - a type such as
// ReadonlyMap<string, string> carries a comma of its own.
function parameterNames(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < list.length; i++) {
    const ch = list[i];
    if ("([{<".includes(ch)) depth++;
    else if (")]}".includes(ch) || (ch === ">" && list[i - 1] !== "=")) depth--;
    if (ch === "," && depth === 0) {
      out.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out.map((p) => p.split(":")[0].replace("readonly", "").trim()).filter(Boolean);
}

// Module-scope helpers of the runner, lifted out without their type
// annotations (they keep none in their bodies) and RUN, together, so one can
// call another. Each ends at the first "\n}\n" after its declaration.
function lift(names: string[], prelude: string): Record<string, (...args: unknown[]) => unknown> {
  const pieces = names.map((name) => {
    const start = runner.indexOf(`\nfunction ${name}(`);
    assert.ok(start > -1, `${name} is gone or renamed - the behavioural tests below cannot run`);
    const declared = runner.slice(start, runner.indexOf("\n}\n", start) + 2);
    const open = declared.indexOf("(");
    let depth = 0;
    let close = -1;
    for (let i = open; i < declared.length && close < 0; i++) {
      if (declared[i] === "(") depth++;
      else if (declared[i] === ")" && --depth === 0) close = i;
    }
    const params = parameterNames(declared.slice(open + 1, close));
    return `function ${name}(${params.join(", ")}) ${declared.slice(declared.indexOf("{", close))}`;
  });
  return new Function(`${prelude}\n${pieces.join("\n")}\nreturn { ${names.join(", ")} };`)();
}

const prefix = /const PENDING_PREFIX = "([^"]+)";/.exec(runner)?.[1] ?? "<no prefix>";
// Lifted inside each test that runs them, so a helper that is missing fails
// those tests by name instead of failing the whole file as it loads. Cast
// through unknown: the lifted functions are untyped, and these are the
// signatures the runner declares for them.
const runHelpers = () =>
  lift(
    ["isPendingAnnotationId", "splitReplaceIds", "leftoverRowIds"],
    `const PENDING_PREFIX = ${JSON.stringify(prefix)};`
  ) as unknown as {
    splitReplaceIds: (
      replaceIds: string[],
      resolved: ReadonlyMap<string, string>
    ) => { sendable: string[]; waiting: string[] };
    leftoverRowIds: (createdId: string | null, sent: string[], coveringId: string) => string[];
  };

// The save call itself, from its opening brace to its close.
const saveCallAt = save.indexOf("await savePastPaperHighlight({");
const saveCall = saveCallAt > -1 ? save.slice(saveCallAt, save.indexOf("});", saveCallAt)) : "";

// The promise a later highlight hands every mark it swallowed while that
// mark's save was still in flight, and the function that settles it.
const deferred = /const (\w+) = new Promise<string \| null>\(\(resolve\) => \{\s*(\w+) = resolve;\s*\}\);/.exec(save);
const covering = deferred?.[1] ?? "<no promise>";
const announce = deferred?.[2] ?? "<no announce>";

describe("a highlight drawn over a mark whose save is still in flight never posts its pending id", () => {
  test("the ids a new highlight replaces go out as the rows they are now, and a pending one is held back", () => {
    assert.equal(prefix, "pending-");
    const { splitReplaceIds } = runHelpers();
    // pending-1 has been given its row; pending-2 is still on its way.
    const split = splitReplaceIds(["row-1", "pending-1", "pending-2"], new Map([["pending-1", "row-9"]]));
    assert.deepEqual(
      split,
      { sendable: ["row-1", "row-9"], waiting: ["pending-2"] },
      "a pending id the server would refuse with 22P02 - after the upsert - is still in the list"
    );
    assert.deepEqual(splitReplaceIds([], new Map()), { sendable: [], waiting: [] });
  });

  test("the save posts the resolved list, never the raw one", () => {
    assert.ok(saveCall, "handleSaveHighlight no longer calls savePastPaperHighlight({ ... })");
    assert.doesNotMatch(
      saveCall,
      /request\.replaceIds/,
      "the toolbar's ids go out as they are, pending ones included"
    );
    assert.match(saveCall, /\breplaceIds: sendable\b/);
    const splitAt = save.search(
      /const \{ sendable, waiting \} = splitReplaceIds\(request\.replaceIds, resolvedIdsRef\.current\);/
    );
    assert.ok(splitAt > -1, "the list is not split through the pending -> stored pairs");
    assert.ok(splitAt < saveCallAt, "the list is split after the save has already gone");
  });

  test("a mark held back is told what became of this save, from before the save goes out", () => {
    assert.ok(deferred, "no promise for a held-back mark to wait on");
    const remembered = save.search(
      new RegExp(`for \\(const id of waiting\\) swallowedPendingRef\\.current\\.set\\(id, ${escape(covering)}\\);`)
    );
    assert.ok(remembered > -1, "a held-back mark is forgotten, so its row would be shown and never deleted");
    assert.ok(remembered < saveCallAt, "remembered only after the save went out");
  });

  test("this save tells the marks it held back on every way out", () => {
    const failedAt = save.lastIndexOf("if (!created)");
    const failed = save.slice(failedAt, save.indexOf("return;", failedAt));
    assert.match(failed, /dropPendingHighlight\(pendingId, savedFor, swallowed\)/);
    assert.match(
      failed,
      new RegExp(`${escape(announce)}\\(null\\)`),
      "a failed save never answers, so a mark it held back waits for ever"
    );
    const storedAt = save.indexOf("const stored = created;");
    const told = save.search(new RegExp(`${escape(announce)}\\(stored\\.id\\)`));
    assert.ok(told > storedAt, "a stored save never tells the marks it held back");
    assert.ok(told < removedAt, "a save deleted while in flight never tells the marks it held back");
  });

  test("a held-back mark's own save waits for the one that swallowed it before it shows or drops anything", () => {
    const at = save.indexOf("swallowedPendingRef.current.get(pendingId)");
    assert.ok(at > saveCallAt, "a mark's own save never asks whether it was swallowed");
    assert.ok(
      at < save.indexOf("dropPendingHighlight(pendingId, savedFor, swallowed)"),
      "a failed save puts back what it swallowed even when a later highlight now covers those words"
    );
    assert.ok(
      at < save.indexOf("resolvedIdsRef.current.set(pendingId"),
      "a swallowed mark is shown under its stored id"
    );
    const exit = save.slice(at, save.indexOf("return;", at));
    assert.match(exit, /const coveringId = swallower \? await swallower : null;/);
    assert.match(
      exit,
      /for \(const id of leftoverRowIds\(created\?\.id \?\? null, sendable, coveringId\)\) \{\s*void removePastPaperAnnotation\(id\)/,
      "what the swallowed mark left on the server is never deleted"
    );
    assert.match(exit, new RegExp(`${escape(announce)}\\(coveringId\\)`), "the marks it held back are never told");
    assert.match(exit, /pendingEditsRef\.current\.delete\(pendingId\)/);
    assert.doesNotMatch(exit, /setLoadedAnnotations|setRenamedIds|resolvedIdsRef\.current\.set/);
  });

  test("what it leaves behind is deleted - never the row that covers it", () => {
    const { leftoverRowIds } = runHelpers();
    assert.deepEqual(leftoverRowIds("row-A", ["s1"], "row-B"), ["row-A"], "its own row is left under the later one");
    // The save is an upsert on the span: a later highlight over exactly these
    // words is handed this mark's own row. Deleting it deletes that highlight.
    assert.deepEqual(leftoverRowIds("row-A", ["s1"], "row-A"), [], "the later highlight's row is deleted");
    // Its own save failed, so the rows it swallowed were never deleted.
    assert.deepEqual(leftoverRowIds(null, ["s1", "s2"], "s2"), ["s1"]);
  });

  test("every server call in the runner is one of the shapes checked in this file", () => {
    const calls = [
      ...runner.matchAll(
        /\b(savePastPaperHighlight|setPastPaperAnnotationStyle|setPastPaperAnnotationNote|removePastPaperAnnotation)\(([\w.]+|\{)/g
      ),
    ].map((m) => `${m[1]}(${m[2]}`);
    assert.deepEqual(
      calls.sort(),
      [
        "removePastPaperAnnotation(id",
        "removePastPaperAnnotation(id",
        "removePastPaperAnnotation(stored.id",
        "savePastPaperHighlight({",
        "setPastPaperAnnotationNote(id",
        "setPastPaperAnnotationStyle(id",
      ],
      "a new call site can carry a pending id - check where its id comes from, then list it here"
    );
  });
});

describe("a mark put back after a failed save is one the toolbar can still find", () => {
  test("restored rows come back under the id each is stored as now, read outside the updater", () => {
    const paint = drop.indexOf("setLoadedAnnotations(");
    assert.ok(paint > -1, "dropPendingHighlight no longer touches the screen");
    const renamed = /const restore = (\w+)\.map\(\(a\) => \(\{ \.\.\.a, id: (?:currentAnnotationId\(a\.id\)|resolvedIdsRef\.current\.get\(a\.id\) \?\? a\.id) \}\)\);/.exec(
      drop
    );
    assert.ok(
      renamed,
      "a swallowed mark that has since been stored comes back under its pending id, which every handler resolves past"
    );
    assert.ok(renamed.index < paint, "the ref is read inside the updater, which React may run later");
    const updater = drop.slice(paint);
    assert.match(updater, /restore\.filter\(/);
    assert.ok(
      !new RegExp(`\\b${escape(renamed[1])}\\b`).test(updater),
      "the updater puts back the rows as they were handed in, not as renamed"
    );
  });
});

describe("a note opened from a popover that still holds the pending id finds its card", () => {
  test("focusNote resolves the id it is handed", () => {
    assert.ok(helper, "no resolver - see above");
    const focus = bodyOf("function focusNote(");
    assert.ok(focus, "focusNote is gone or renamed");
    assert.match(
      focus,
      new RegExp(`setNoteFocus\\(\\{ id: ${escape(helper.name)}\\(id\\), `),
      "a popover opened before the swap focuses note-pending-N, which no card has any more"
    );
  });
});
