import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// PAST PAPERS, ONE TAP AT A TIME.
//
// A Math past paper is ONE group of up to 58 questions, all on screen at once.
// Three things made every small action on it cost the whole booklet:
//
//   1. A tap on an answer, or one character typed into a grid-in, re-rendered
//      every one of the 58 question cards - about 300 components per input on
//      a cheap Android phone - because the cards were an inline map with no
//      memo, every handler was a fresh closure, and the grid-in draft lived in
//      the runner's state.
//   2. Every highlight, restyle, note or delete handed every stem a brand new
//      annotations array, and AnnotatableHtml rewrites its innerHTML whenever
//      that array changes - so all 58 stems and their MathML were rebuilt for
//      one mark on one of them, and once more when the group's highlights
//      first loaded.
//   3. AnnotatableHtml parsed every block twice on mount: React writes the
//      html at commit (dangerouslySetInnerHTML), then the repaint effect wrote
//      the same string again even with nothing to paint.
//
// WHY SOURCE TEXT AND LIFTED FUNCTIONS. All three files are "use client" and
// cannot be imported under --conditions=react-server. The decisions that matter
// - is this card unchanged, does this block need repainting, which list does a
// stem get - are module-scope helpers with their types in the signature and
// none in the body, so they are lifted out of the source and RUN here. The
// wiring around them is checked as source, comments stripped.

const ROOT = path.resolve(__dirname, "..");
// LF, whatever the checkout wrote: on Windows the working tree is CRLF, and
// the "\n}\n" the lifter below ends a function on would never be found.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const VIEW = "src/components/practice/PaperSectionView.tsx";
const RUNNER = "src/components/practice/PastPaperRunner.tsx";
const ANNOTATABLE = "src/components/practice/AnnotatableHtml.tsx";

// A parameter list split at its TOP-LEVEL commas, keeping only the names. A
// parameter whose type carries a comma, braces or an arrow -
// `fn: (rows: Annotation[]) => Annotation[]` - is still one parameter.
function parameterNames(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < list.length; i++) {
    const ch = list[i];
    if ("([{<".includes(ch)) depth++;
    // The ">" of an arrow is not a closing angle bracket.
    else if (")]}".includes(ch) || (ch === ">" && list[i - 1] !== "=")) depth--;
    if (ch === "," && depth === 0) {
      out.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out.map((p) => p.split(":")[0].replace("?", "").trim()).filter(Boolean);
}

// Module-scope helpers lifted out of a .tsx file, rebuilt without their type
// annotations and evaluated together, so one can call another. `prelude` stands
// in for any module constant they read.
function lift(
  src: string,
  names: string[],
  prelude = ""
): Record<string, (...args: unknown[]) => unknown> {
  const pieces = names.map((name) => {
    const start = src.indexOf(`function ${name}(`);
    assert.ok(start > -1, `${name} is gone or renamed - the behavioural tests below cannot run`);
    const end = src.indexOf("\n}\n", start);
    assert.ok(end > start, `could not find the end of ${name}`);
    const declared = src.slice(start, end + 2);
    const open = declared.indexOf("(");
    let depth = 0;
    let close = -1;
    for (let i = open; i < declared.length; i++) {
      if (declared[i] === "(") depth++;
      else if (declared[i] === ")") {
        depth--;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    const params = parameterNames(declared.slice(open + 1, close));
    const body = declared.slice(declared.indexOf("{", close));
    return `function ${name}(${params.join(", ")}) ${body}`;
  });
  return new Function(`${prelude}\n${pieces.join("\n")}\nreturn { ${names.join(", ")} };`)();
}

// The balanced {...} that opens at or after `from`.
function bracedFrom(src: string, from: number): string {
  const start = src.indexOf("{", from);
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return "";
}

// The balanced (...) that opens at or after `from`: one call's arguments, and
// nothing past its own closing parenthesis.
function parenthesizedFrom(src: string, from: number): string {
  const start = src.indexOf("(", from);
  if (start === -1) return "";
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")") {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return "";
}

// Is `name` declared as a stable wrapper over the latest handler: ONE
// useCallback whose whole argument list is an arrow that calls through a ref's
// `.current`, then an empty dependency list. Judged on that single call, cut
// out at its own closing parenthesis - a search that could run on past it
// would let a later, stable useCallback in the file vouch for an unstable one.
function isStableWrapper(src: string, name: string): boolean {
  const marker = `const ${name} = useCallback(`;
  const at = src.indexOf(marker);
  if (at === -1) return false;
  const call = parenthesizedFrom(src, at + marker.length - 1);
  return /^\(\s*\([^()]*\)\s*=>\s*\w+\.current\.\w+\([^()]*\),\s*\[\]\s*\)$/.test(call);
}

// The dependency list of the hook call that starts at `marker`: the first
// `[...]` followed by the call's closing `);`.
function depsOf(src: string, marker: string): string[] {
  const at = src.indexOf(marker);
  assert.ok(at > -1, `${marker} is gone`);
  const deps = /\[([^\]]*)\]\s*\);/.exec(src.slice(at));
  assert.ok(deps, `no dependency list found after ${marker}`);
  return deps[1].split(",").map((d) => d.trim()).filter(Boolean);
}

// ---------------------------------------------------------------------------
// 1. A TAP REDRAWS ONE CARD
// ---------------------------------------------------------------------------

describe("a tap in Past Papers redraws one question card, not the whole booklet", () => {
  const viewRaw = read(VIEW);
  const view = stripComments(viewRaw);
  const runner = stripComments(read(RUNNER));
  const { sameSlot, sameCardProps } = lift(viewRaw, ["sameSlot", "sameCardProps"]);

  const CHOICES = [
    { label: "A", html: "<p>1</p>" },
    { label: "B", html: "<p>2</p>" },
  ];
  // Built afresh on every call, exactly as the runner's slots memo rebuilds
  // every slot - new object, new Sets - whenever any one answer changes.
  const slot = (over: Record<string, unknown> = {}) => ({
    id: "2017-01-usa-math-012",
    position: 12,
    choices: CHOICES,
    correctAnswer: "B",
    rationaleHtml: "<p>Because.</p>",
    stemHtml: "<p>What is x?</p>",
    selectedChoice: null,
    isCorrect: null,
    checked: false,
    checking: false,
    saveFailed: false,
    wrongChoices: new Set<string>(),
    gaveUp: false,
    solved: false,
    eliminated: new Set<string>(),
    satTop: null,
    ...over,
  });

  test("a card whose question did not change is recognised as unchanged, though rebuilt", () => {
    assert.equal(sameSlot(slot(), slot()), true, "a fresh slot with equal contents must not redraw its card");
    assert.equal(
      sameSlot(slot({ eliminated: new Set(["A", "C"]) }), slot({ eliminated: new Set(["C", "A"]) })),
      true,
      "the same crossings in a new Set are the same crossings"
    );
  });

  test("anything a card shows changing makes that card redraw", () => {
    const changes: Record<string, unknown> = {
      selectedChoice: "B",
      isCorrect: false,
      checked: true,
      checking: true,
      saveFailed: true,
      gaveUp: true,
      solved: true,
      wrongChoices: new Set(["A"]),
      eliminated: new Set(["D"]),
      satTop: { summaryHtml: "<p>x</p>" },
      stemHtml: "<p>Questions 25 and 26 refer to the following information.</p>",
      choices: [...CHOICES],
    };
    for (const [field, value] of Object.entries(changes)) {
      assert.equal(sameSlot(slot(), slot({ [field]: value })), false, `a change to ${field} left the card stale`);
    }
    assert.equal(
      sameSlot(slot({ eliminated: new Set(["A"]) }), slot({ eliminated: new Set(["A", "B"]) })),
      false,
      "one more crossing is a change"
    );
  });

  test("a field added to the slot later is compared without anyone listing it", () => {
    assert.equal(sameSlot(slot({ added: 1 }), slot({ added: 2 })), false);
    assert.equal(sameSlot(slot({ added: 1 }), slot()), false, "a slot with a field the other lacks is not the same slot");
  });

  test("handlers and the stem renderer are compared by identity, the question by content", () => {
    const fns = {
      renderStem: () => null,
      onPick: () => {},
      onToggleEliminate: () => {},
      onCheck: () => {},
      onShowAnswer: () => {},
      onSprChange: () => {},
      onSprBlur: () => {},
      sprValueFor: () => "",
    };
    const props = (over: Record<string, unknown> = {}) => ({ q: slot(), eliminateVisible: true, ...fns, ...over });
    assert.equal(sameCardProps(props(), props()), true, "a rebuilt slot with equal contents must hold the memo");
    assert.equal(
      sameCardProps(props(), props({ renderStem: () => null })),
      false,
      "a new stem renderer means a stem's highlights changed - the card must redraw"
    );
    assert.equal(sameCardProps(props(), props({ eliminateVisible: false })), false);
    assert.equal(sameCardProps(props(), props({ onPick: () => {} })), false);
    assert.equal(sameCardProps(props(), props({ q: slot({ selectedChoice: "A" }) })), false);
  });

  test("the per-question card is a memoised component using that comparison", () => {
    const card = view.indexOf("function PaperQuestionCard(");
    assert.ok(card > -1, "the per-question card is not its own component");
    assert.match(view, /memo\(\s*function PaperQuestionCard\(/, "the card is not memoised");
    assert.match(view, /\},\s*sameCardProps\s*\)/, "the memo does not use the content comparison");
    const article = view.indexOf("<article");
    assert.ok(article > card, "the <article> is no longer drawn by the memoised card");
  });

  test("nothing handed to a card is rebuilt on every render", () => {
    const at = view.indexOf("<PaperQuestionCard");
    assert.ok(at > -1, "the question column no longer renders the memoised card");
    const element = view.slice(at, view.indexOf("/>", at));
    assert.doesNotMatch(
      element,
      /=>/,
      "an inline arrow is a new function on every render, and the memo would never hold"
    );
    const handed = [...element.matchAll(/\b(on[A-Z]\w*|sprValueFor)=\{(\w+)\}/g)];
    assert.ok(handed.length >= 7, "the card is not being handed its handlers");
    for (const [, prop, name] of handed) {
      // Stable for the life of the view, because each one calls the LATEST
      // handler through a ref rather than closing over this render's.
      assert.ok(isStableWrapper(view, name), `${prop} is not a stable wrapper over the latest handler`);
    }
    assert.match(
      view,
      /useLayoutEffect\(\(\) => \{\s*\w+\.current = \{/,
      "the latest handlers must be recorded at commit, before any press can reach them"
    );
  });

  test("the stable-wrapper check reads one useCallback, so a later one cannot vouch for it", () => {
    // `pick` closes over this render's handler and lists it as a dependency -
    // a new function whenever the runner re-renders, which is every tap - and
    // `check` below it is a proper wrapper. Read across both calls, `pick`
    // would borrow check's `.current.onCheck(id), []` and pass.
    const unstableThenStable = [
      "const pick = useCallback((id: string, label: string) => onPick(id, label), [onPick]);",
      "const check = useCallback((id: string) => latestRef.current.onCheck(id), []);",
    ].join("\n  ");
    assert.equal(isStableWrapper(unstableThenStable, "pick"), false, "an unstable wrapper passed");
    assert.equal(isStableWrapper(unstableThenStable, "check"), true, "a stable wrapper was rejected");
    // Stable, but over a handler from the render it was made in.
    assert.equal(
      isStableWrapper("const pick = useCallback((id: string) => onPick(id), []);", "pick"),
      false,
      "a wrapper that never reads the latest handler passed"
    );
  });

  test("the runner's stem renderer does not change on an answer tap or a keystroke", () => {
    assert.match(runner, /renderStem=\{renderStem\}/, "renderStem is an inline closure again");
    const deps = depsOf(runner, "const renderStem = useCallback(");
    for (const perTap of ["states", "eliminatedMap", "sprDrafts", "slots"]) {
      assert.ok(!deps.includes(perTap), `renderStem depends on ${perTap}, so every tap redraws every card`);
    }
    assert.ok(deps.includes("stemAnnotationsByQuestion"), "a new highlight would never reach its stem");
  });
});

// ---------------------------------------------------------------------------
// 2. A KEYSTROKE REDRAWS THE BOX
// ---------------------------------------------------------------------------

describe("a grid-in keystroke redraws the box and nothing else", () => {
  const runner = stripComments(read(RUNNER));
  const view = stripComments(read(VIEW));

  const changeAt = runner.indexOf("onSprChange={");
  const change = changeAt > -1 ? bracedFrom(runner, changeAt) : "";
  const store = /(\w+)\.current\[id\]\s*=\s*value/.exec(change)?.[1];

  test("typing sets no state in the runner", () => {
    assert.ok(change, "the runner no longer hears the keystrokes");
    assert.doesNotMatch(change, /\bset[A-Z]\w*\(/, "a keystroke re-renders the whole runner and its 58 cards");
    assert.ok(store, "the keystroke is not recorded where Check and blur can read it");
    assert.doesNotMatch(runner, /\bsetSprDrafts\b/, "the drafts are still runner state");
  });

  test("blur and Check read exactly what the keystrokes wrote", () => {
    for (const fn of ["async function flushDraft", "async function handleCheck"]) {
      const at = runner.indexOf(fn);
      assert.ok(at > -1, `${fn} is gone or renamed`);
      const body = runner.slice(at, runner.indexOf("\n  }\n", at));
      assert.ok(
        body.includes(`${store}.current[`),
        `${fn} reads a different store than the keystrokes write, so a typed answer is never saved`
      );
    }
  });

  test("the box keeps its own draft and still reports every keystroke and the blur", () => {
    const at = view.indexOf("Your answer to question");
    assert.ok(at > -1, "the grid-in box is gone");
    const owner = view.slice(view.lastIndexOf("\nfunction ", at), view.indexOf("\n}\n", at));
    const state = /const \[(\w+), (set\w+)\] = useState\(/.exec(owner);
    assert.ok(state, "the box has no draft of its own, so every keystroke re-renders its parent");
    const [, draft, setDraft] = state;
    assert.match(owner, new RegExp(`value=\\{${draft}\\}`), "the box does not show its own draft");
    const onChange = bracedFrom(owner, owner.indexOf("onChange="));
    assert.ok(onChange.includes(`${setDraft}(`), "typing does not update the box");
    assert.match(onChange, /onSprChange\(q\.id,/, "the runner no longer hears what is typed");
    assert.match(owner, /onBlur=\{\(\) => onSprBlur\(q\.id\)\}/, "leaving the box no longer saves it");
  });

  test("the card around the box holds no keystroke state", () => {
    const card = view.slice(view.indexOf("function PaperQuestionCard("));
    // To the memo's own closing line - the destructured props close with a
    // "}" in column 0 too, and stopping there would check nothing.
    const end = /\n\}\s*,\s*sameCardProps/.exec(card);
    assert.ok(end, "could not find the end of the memoised card");
    const cardBody = card.slice(0, end.index);
    assert.ok(cardBody.includes("<article"), "the card body was not found");
    assert.doesNotMatch(cardBody, /useState\(/, "a keystroke would redraw the whole card");
    const article = view.slice(view.indexOf("<article"), view.indexOf("</article>"));
    assert.doesNotMatch(article, /<input\b/, "the box is drawn inline in the card again");
  });
});

// ---------------------------------------------------------------------------
// 3. A HIGHLIGHT REPAINTS ONE BLOCK
// ---------------------------------------------------------------------------
//
// One exception, and it is harmless: the passage's marks are kept on the
// group's first question (its anchor), beside that question's own stem marks.
// When it holds marks of both kinds, a change to either hands both lists over
// as fresh copies, so the passage and that one stem both repaint. Never more
// than those two.

describe("a highlight change repaints the block it is on, not the whole booklet", () => {
  const runnerRaw = read(RUNNER);
  const runner = stripComments(runnerRaw);
  const { rowsForTarget, keepUnchangedRows } = lift(
    runnerRaw,
    ["rowsForTarget", "keepUnchangedRows"],
    "const NO_ANNOTATIONS = [];"
  );

  const row = (id: string, target: string, colour = "yellow") => ({
    id,
    target,
    startOffset: 0,
    endOffset: 4,
    quotedText: "word",
    note: null,
    colour,
    underline: "none",
  });

  test("a question with no marks always gets the same empty list", () => {
    const empty = rowsForTarget(undefined, "stem");
    assert.equal(rowsForTarget([], "stem"), empty, "a fresh [] repaints a stem that has nothing on it");
    assert.equal(rowsForTarget([row("p", "stimulus")], "stem"), empty);
    assert.deepEqual(empty, []);
  });

  test("a list that is all one target is handed over as it is, not copied", () => {
    const rows = [row("a", "stem"), row("b", "stem")];
    assert.equal(rowsForTarget(rows, "stem"), rows, "an equal copy is a new identity, and a repaint");
  });

  test("a mixed list is split by target", () => {
    const passage = row("p", "stimulus");
    const stem = row("s", "stem");
    assert.deepEqual(rowsForTarget([passage, stem], "stem"), [stem]);
    assert.deepEqual(rowsForTarget([passage, stem], "stimulus"), [passage]);
  });

  test("an edit to one highlight leaves every other question's list untouched", () => {
    const byQuestion = { q1: [row("a", "stem")], q2: [row("b", "stem")] };
    const next = keepUnchangedRows(byQuestion, (rows: { id: string }[]) =>
      rows.map((r) => (r.id === "a" ? { ...r, colour: "blue" } : r))
    ) as Record<string, { colour: string }[]>;
    assert.equal(next.q2, byQuestion.q2, "question 2's stem repaints for a mark on question 1");
    assert.notEqual(next.q1, byQuestion.q1);
    assert.equal(next.q1[0].colour, "blue");
  });

  test("an edit that touches nothing changes nothing at all", () => {
    const byQuestion = { q1: [row("a", "stem")], q2: [] };
    assert.equal(
      keepUnchangedRows(byQuestion, (rows: { id: string }[]) => rows.filter((r) => r.id !== "gone")),
      byQuestion
    );
  });

  test("the wiring goes through those two helpers", () => {
    const stimulusDeps = depsOf(runner, "const stimulusAnnotations = useMemo(");
    assert.ok(
      !stimulusDeps.includes("groupRows"),
      "the passage's marks are rebuilt for a highlight on any stem, and the passage repaints"
    );
    const stems = runner.slice(runner.indexOf("const stemAnnotationsByQuestion = useMemo("));
    const stemsBody = stems.slice(0, stems.indexOf("\n  }, ["));
    assert.match(stemsBody, /rowsForTarget\(/);
    assert.doesNotMatch(stemsBody, /\.filter\(/, "a filter here is a new array per stem per change");
    const mapAt = runner.indexOf("function mapLoadedRows(");
    const mapBody = runner.slice(mapAt, runner.indexOf("\n  }\n", mapAt));
    assert.match(mapBody, /keepUnchangedRows\(/, "an edit still hands every question a new list");
    assert.match(mapBody, /return prev/, "an edit that matched nothing still re-renders the paper");
  });
});

// ---------------------------------------------------------------------------
// 4. ONE PARSE PER BLOCK ON MOUNT
// ---------------------------------------------------------------------------

describe("AnnotatableHtml does not parse a block twice to draw no highlights", () => {
  const raw = read(ANNOTATABLE);
  const src = stripComments(raw);
  const { needsRepaint } = lift(raw, ["needsRepaint"]);
  const html = "<p>The passage.</p>";

  test("a first paint with nothing to draw keeps the DOM React already wrote", () => {
    assert.equal(needsRepaint(null, html, 0), false);
  });

  test("a first paint with highlights repaints", () => {
    assert.equal(needsRepaint(null, html, 2), true);
  });

  test("the same html, nothing drawn before or now: the DOM is left alone", () => {
    assert.equal(needsRepaint({ html, marks: 0 }, html, 0), false);
  });

  test("the last highlight deleted still repaints, or its mark stays on screen", () => {
    assert.equal(needsRepaint({ html, marks: 1 }, html, 0), true);
  });

  test("a restyle or a new highlight repaints", () => {
    assert.equal(needsRepaint({ html, marks: 1 }, html, 1), true);
    assert.equal(needsRepaint({ html, marks: 0 }, html, 1), true);
  });

  test("new html repaints, conservatively", () => {
    assert.equal(needsRepaint({ html, marks: 0 }, "<p>Another passage.</p>", 0), true);
  });

  test("a repaint still starts from the original html, and focus is restored either way", () => {
    const at = src.indexOf("if (needsRepaint(");
    assert.ok(at > -1, "the repaint effect no longer asks whether it needs to repaint");
    const block = bracedFrom(src, at);
    assert.match(block, /host\.innerHTML = html;/, "a repaint must rewrite from the original html, idempotently");
    assert.match(block, /paintAnnotation\(host, annotation\)/);
    const after = src.slice(at + block.length, at + block.length + 1200);
    assert.match(after, /paintedRef\.current = \{/, "what was painted must be recorded on every pass");
    assert.match(after, /pendingFocusRef\.current/, "a skipped repaint must still hand focus back");
  });
});
