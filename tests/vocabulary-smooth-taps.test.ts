import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// THE VOCABULARY TABS ANSWER THE TAP, NOT THE NETWORK (2026-10-01).
//
// Four findings from the speed audit, all on the screens a student uses to
// learn words on a cheap phone over slow mobile data:
//
//   1. Activate held every card until rateWord had crossed the network AND
//      Next had re-rendered the whole Activate page inside the reply (the
//      action called revalidatePath on the page it was called from). The whole
//      control row sat at 40% opacity for each of up to 20 cards, and the
//      re-rendered queue was then thrown away, because the deck keeps its own
//      state.
//   2. "Add to vocab" on the practice screen revalidated the vocabulary paths,
//      which on Next 16.3 makes the reply carry a fresh render of the CURRENT
//      page - the question page - and every answer save behind it waited.
//   3. My library's search and "Apply filters" was a native GET form: a full
//      document reload that blanked the sidebar, the bottom bar and Clerk.
//   4. My library's "Add one with my own definition" had no pending state,
//      took a second tap, and threw away the "already saved" outcome, so a
//      duplicate emptied the form and said nothing.
//
// Source-text assertions, the house pattern: src/lib/vocabulary.ts is
// "use server" and the components are "use client", so none of them can be
// imported under --conditions=react-server. Each test pins the RULE a
// regression would break, not the spelling of today's code.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true turns some of these files into \r\n on disk.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const VOCAB = "src/lib/vocabulary.ts";
const ACTIVATE = "src/components/vocabulary/ActivateSession.tsx";
const BANK = "src/components/vocabulary/BankSearch.tsx";
const MODAL = "src/components/practice/AddVocabWordModal.tsx";
const MY_WORDS = "src/app/app/vocabulary/my-words/page.tsx";
const MARK = "src/lib/vocab-library-mark.ts";

const vocab = stripComments(read(VOCAB));
const activate = stripComments(read(ACTIVATE));
const bank = stripComments(read(BANK));
const modal = stripComments(read(MODAL));
const myWords = stripComments(read(MY_WORDS));

// The text between the braces that open at or after `from`.
function braced(src: string, from: number): string {
  const open = src.indexOf("{", from);
  assert.notEqual(open, -1, "no body found");
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  throw new Error("unbalanced braces");
}

// A function's body, found by its declaration. Steps over the parameter list
// first, because addWordFromBank's parameter is an object type with braces of
// its own.
function fnBody(src: string, declaration: string): string {
  const at = src.indexOf(declaration);
  assert.notEqual(at, -1, `${declaration} not found`);
  const paren = src.indexOf("(", at + declaration.length - 1);
  let depth = 0;
  let i = paren;
  for (; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")") {
      depth--;
      if (depth === 0) break;
    }
  }
  return braced(src, i);
}

// Every opening <tag ...> in a file, read with brace depth so the ">" of an
// arrow function inside onClick={() => ...} does not end the tag early.
function openingTags(src: string, tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}(?=[\\s>])`, "g");
  for (const m of src.matchAll(re)) {
    let depth = 0;
    let i = m.index + m[0].length;
    for (; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") depth--;
      else if (src[i] === ">" && depth === 0) break;
    }
    out.push(src.slice(m.index, i + 1));
  }
  return out;
}

// The same scan, keeping where each tag starts. `tag` is a pattern, so
// "[a-z]+" finds every plain HTML element.
function openingTagsAt(src: string, tag: string): { at: number; text: string }[] {
  const out: { at: number; text: string }[] = [];
  const re = new RegExp(`<${tag}(?=[\\s>])`, "g");
  for (const m of src.matchAll(re)) {
    let depth = 0;
    let i = m.index + m[0].length;
    for (; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") depth--;
      else if (src[i] === ">" && depth === 0) break;
    }
    out.push({ at: m.index, text: src.slice(m.index, i + 1) });
  }
  return out;
}

// The `return ( ... )` that holds position `at`, from its "(" to the matching
// ")". Brackets are counted, not parsed - enough for JSX whose text holds none.
function returnBlockAround(src: string, at: number): { start: number; text: string } {
  for (let from = src.lastIndexOf("return (", at); from !== -1; from = src.lastIndexOf("return (", from - 1)) {
    const open = from + "return ".length;
    let depth = 0;
    for (let i = open; i < src.length; i++) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")") {
        depth--;
        if (depth === 0) {
          if (i > at) return { start: open, text: src.slice(open, i + 1) };
          break;
        }
      }
    }
  }
  throw new Error("no JSX return around that point");
}

// How many {expressions} are still open at `at`. Inside a returned tree, 0
// means the markup there is drawn every time that return runs: no `cond &&`,
// no ternary branch.
function braceDepth(text: string, at: number): number {
  let depth = 0;
  for (let i = 0; i < at; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") depth--;
  }
  return depth;
}

// Every {expression} that encloses `at`, innermost first.
function enclosingExpressions(text: string, at: number): string[] {
  const out: string[] = [];
  let depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    if (text[i] === "}") depth++;
    else if (text[i] === "{") {
      if (depth === 0) out.push(braced(text, i));
      else depth--;
    }
  }
  return out;
}

const REVALIDATES = /\brevalidatePath\(|\brevalidateVocabPaths\(|\brefresh\(\)/;

// The names a file takes, as values, from `spec` in its import statements.
// Inline `type X` specifiers are erased by the compiler, so they are left out.
function importsFrom(src: string, spec: string): string[] {
  const quoted = spec.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const re = new RegExp(`^\\s*import\\s+(?!type\\s)\\{([^}]*)\\}\\s*from\\s+["']${quoted}["']`, "gm");
  return [...src.matchAll(re)].flatMap((m) =>
    m[1]
      .split(",")
      .map((piece) => piece.trim())
      .filter((piece) => piece && !/^type\s/.test(piece))
      .map((piece) => piece.split(/\s+as\s+/)[0].trim())
  );
}

// Every module a file can pull into a bundle by name: static imports (not
// `import type`, which is erased), side-effect imports, re-exports and
// dynamic import(). The clause classes stop at a quote or a semicolon, so one
// statement's match cannot run on into the next one's.
function moduleSpecifiers(src: string): string[] {
  const patterns = [
    /^\s*import\s+(?!type\s)[^;"']*?\bfrom\s+["']([^"']+)["']/gm,
    /^\s*import\s+["']([^"']+)["']/gm,
    /^\s*export\s+(?!type\s)(?:\*|\{)[^;"']*?\bfrom\s+["']([^"']+)["']/gm,
    /\bimport\s*\(\s*["']([^"']+)["']/g,
  ];
  return patterns.flatMap((re) => [...src.matchAll(re)].map((m) => m[1]));
}

// "@/x" and "./x" to a file in this repo; a package resolves to null.
function resolveLocal(spec: string, fromFile: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.posix.join("src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(fromFile), spec);
  else return null;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    const abs = path.join(ROOT, candidate);
    if (existsSync(abs) && statSync(abs).isFile()) return candidate;
  }
  return null;
}

// Every file of ours that ships to the browser with `entry`. The walk does
// not go past a "use server" module: Next hands a client component RPC stubs
// for its actions, so nothing behind one reaches the bundle.
function clientGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const src = stripComments(read(file));
    if (file !== entry && /^\s*["']use server["']/.test(src)) continue;
    for (const spec of moduleSpecifiers(src)) {
      const next = resolveLocal(spec, file);
      if (next) pending.push(next);
    }
  }
  return seen;
}

// ---------------------------------------------------------------------------
// 1. Activate
// ---------------------------------------------------------------------------

describe("Activate: a rating moves to the next card at once", () => {
  const handleRate = fnBody(activate, "function handleRate");

  test("the press advances the card itself, before anything leaves for the server", () => {
    assert.match(handleRate, /setIndex\(/, "rating a card no longer moves to the next one");
    assert.doesNotMatch(
      handleRate,
      /\bawait\b/,
      "the next card is waiting on the network again - the save belongs in the background"
    );
  });

  test("the rating is still sent the moment it is given, never parked", () => {
    // CLAUDE.md non-negotiable #5. Optimistic must not have become "later":
    // the press reaches the save in the same tick, with no timer and no
    // effect in between.
    assert.match(activate, /\brateWord\(/, "ratings are no longer saved at all");
    assert.match(handleRate, /\bsendRating\(|\brateWord\(/, "the press no longer starts the save");
    assert.doesNotMatch(activate, /setTimeout|requestIdleCallback/, "a save has been put on a timer");
    for (const m of activate.matchAll(/\buseEffect\(/g)) {
      const effect = activate.slice(m.index, activate.indexOf("}, [", m.index));
      assert.doesNotMatch(effect, /rateWord\(|sendRating\(/, "a save is riding on an effect or an unmount");
    }
  });

  test("the rating buttons are not frozen while an earlier rating saves", () => {
    // The old row disabled all six controls on isPending, so each card meant
    // a greyed-out row until the round trip came back.
    const buttons = openingTags(activate, "button").filter((b) => /onClick=\{\(\) => handleRate\(/.test(b));
    assert.equal(buttons.length, 3, "expected the Hard, Medium and Easy buttons");
    for (const b of buttons) {
      assert.doesNotMatch(b, /disabled=/, `a rating button waits on the network: ${b.slice(0, 80)}`);
    }
    assert.doesNotMatch(activate, /disabled=\{[^}]*isPending/, "a control is still gated on a pending save");
  });

  test("a double tap cannot rate the card that has just arrived under the finger", () => {
    // The disabled row used to be what stopped this. Without it, the second
    // half of a double tap lands on the NEXT word's rating buttons. So the
    // handler has to be able to refuse a press before it moves the card, and
    // the refusal has to be about time.
    const guard = handleRate.search(/\breturn;/);
    const advance = handleRate.indexOf("setIndex(");
    assert.ok(guard !== -1, "a press that arrives too soon is no longer ignored");
    assert.ok(guard < advance, "the card moves before the double-tap check");
    assert.match(activate, /performance\.now\(\)/, "rating presses are no longer timed");
    for (const handler of ["function handleRate", "function handleNeverShowAgain"]) {
      const body = fnBody(activate, handler);
      const check = body.search(/\b\w*[Tt]oo[Ss]oon\w*\(\)/);
      assert.ok(check !== -1, `${handler} can be double-tapped onto the next word`);
    }
  });

  test("a word is rated only once its meaning is on screen", () => {
    // A rating says how well the student knew the word. With the buttons there
    // from the start it was pressed before the answer, and decided when the
    // word comes back.
    const inside = (needle: string, condition: string) => {
      const at = activate.indexOf(needle);
      assert.notEqual(at, -1, `${needle} is gone`);
      const block = returnBlockAround(activate, at);
      const around = enclosingExpressions(block.text, at - block.start);
      return around.some((e) => e.startsWith(`{${condition} && (`));
    };
    for (const rating of ["hard", "medium", "easy"]) {
      assert.ok(inside(`onClick={() => handleRate("${rating}")}`, "answeredId === card.id"), `"${rating}" can be pressed before the answer`);
    }
    assert.ok(inside("{card.definition}", 'checkState.status === "done"'), "the meaning is there before the student has tried");

    // Checking an answer and asking for it are the two ways to the meaning, and
    // both open the buttons; another card closes them again.
    for (const way of ["function handleCheck", "function handleShow"]) {
      const body = fnBody(activate, way);
      assert.ok(body.lastIndexOf('status: "done"') < body.lastIndexOf("onAnswered()"), `${way} never opens the ratings`);
    }
    for (const way of ["function goNext", "function goPrev"]) {
      assert.match(fnBody(activate, way), /setAnsweredId\(null\)/, `${way} leaves the ratings open on a card not yet answered`);
    }
  });

  test("a check that has to wait a moment does not give the meaning away", () => {
    // "Wait a moment and check again" stood above the real meaning, so the
    // second check was no test of memory any more.
    const check = fnBody(activate, "function handleCheck");
    const wait = check.indexOf('result.status === "unavailable" && result.again');
    assert.notEqual(wait, -1, "a short wait is handled like the end of the day");
    assert.ok(wait < check.indexOf("onAnswered()"), "the ratings open before there is an answer");
    assert.match(check, /catch \{\s*waitAMoment\(/, "a dropped connection still opens the meaning");
    // A meaning the student has asked for meanwhile stays open.
    assert.match(fnBody(activate, "function waitAMoment"), /prev\.status === "done" \? prev/);
    // Not stuck either: both buttons are there until the meaning is open.
    assert.match(activate, /const canCheck = checkState\.status !== "done";/);
  });

  test("the page promises no more scores than a day has", () => {
    const page = read("src/app/app/vocabulary/activate/page.tsx");
    assert.match(page, /up to \{n\} words a day[\s\S]{0,120}\{ n: AI_WORD_CHECKS_PER_DAY \}/);
    const vocab = read("src/lib/vocabulary.ts");
    assert.match(vocab, /getPracticeQueue\(limit = ACTIVATE_ROUND_WORDS\)/, "a round can grow past the day's checks");
  });

  test("a rating that did not save is said out loud, names the word, and can be sent again", () => {
    assert.match(activate, /did not save/, "a failed rating is silent");
    assert.match(activate, /<p\s+role="alert"/, "the failure is not announced");
    assert.match(activate, />\s*\{t\("Try again"\)\}\s*</, "there is no way to re-send a failed rating");
  });

  test("the Session complete screen can still show that failure", () => {
    // With the card advancing first, the LAST card's failure arrives after the
    // deck has already said it is done. The complete screen used to render
    // only the "Session complete." box. So the failure has to be drawn by the
    // same return as that box, and not from inside a branch that only exists
    // while a card - and its rating row - is on screen.
    const done = activate.indexOf("Session complete.");
    assert.notEqual(done, -1, "the complete screen is gone");
    const block = returnBlockAround(activate, done);
    const refs = [...block.text.matchAll(/\{saveProblems\}|\bunsavedSentence\(/g)];
    assert.ok(refs.length > 0, "a failed last rating would be invisible");
    assert.ok(
      refs.some((m) => enclosingExpressions(block.text, m.index).every((e) => !/handleRate\(/.test(e))),
      "the failure is only drawn while a card is up, so a failed LAST rating is invisible"
    );
  });

  test('"Saving your ratings…" is read out: its live region is on the page before the words arrive', () => {
    // A status region is announced when its text CHANGES, not when it mounts
    // with text already inside it. The last rating swaps the deck for the
    // complete screen AND starts its save in the same press, so a region that
    // only the complete screen draws mounts already saying "Saving…" and a
    // screen reader never says a word. The region has to be there, empty,
    // while the cards are up, and only its words may depend on the save.
    const text = activate.indexOf("Saving your ratings");
    assert.notEqual(text, -1, "the complete screen no longer says a rating is still leaving");
    const region = openingTagsAt(activate, "[a-z]+")
      .filter((t) => t.at < text && /role="status"|aria-live="(polite|assertive)"/.test(t.text))
      .pop();
    assert.ok(region, '"Saving your ratings…" is not in a live region at all');
    const name = region.text.match(/^<([a-z]+)/)![1];
    const inside = activate.slice(region.at + region.text.length, text);
    assert.doesNotMatch(inside, new RegExp(`</${name}>`), '"Saving your ratings…" is not in a live region at all');
    assert.ok(
      braceDepth(inside, inside.length) > 0,
      "the words are written straight into the region, so it mounts already holding them and is never announced"
    );
    const block = returnBlockAround(activate, region.at);
    assert.match(
      block.text,
      /handleRate\(/,
      "only the complete screen draws the region, so it mounts at the same moment as its words"
    );
    assert.equal(
      braceDepth(block.text, region.at - block.start),
      0,
      "the region itself is drawn conditionally, so it mounts at the same moment as its words"
    );
  });

  test("a failure that arrives mid-deck lands below the rating row, so no button moves under a finger", () => {
    // A save fails at a moment nobody chose - often while the student is
    // already reaching for the next card's rating. Anything inserted ABOVE
    // the row pushes Hard, Medium and Easy down under that finger.
    const block = returnBlockAround(activate, activate.indexOf("onClick={() => handleRate("));
    const row = [...block.text.matchAll(/handleRate\(|\bhandleNeverShowAgain\b|aria-label=\{t\("(Previous|Next)"\)\}/g)];
    assert.ok(row.length >= 6, "expected the rating row's six controls");
    const rowEnd = Math.max(...row.map((m) => m.index));
    const failures = [...block.text.matchAll(/\bsaveProblems\b|\bunsavedSentence\(|\barchiveError\b|role="alert"/g)];
    assert.ok(failures.length > 0, "the deck no longer shows a failed save at all");
    for (const f of failures) {
      assert.ok(
        f.index > rowEnd,
        `a failed save is drawn above the rating row, which pushes the buttons down mid-tap: ${block.text.slice(f.index, f.index + 40)}`
      );
    }
  });

  test("Never show again removes the card at once and puts it back if the archive fails", () => {
    const handler = fnBody(activate, "function handleNeverShowAgain");
    assert.doesNotMatch(handler, /\bawait\b/, "removing a card waits on the network again");
    const removed = handler.indexOf("setCards(");
    const sent = handler.search(/\b(sendArchive|archiveWord)\(/);
    assert.ok(removed !== -1 && sent !== -1, "expected the card to be removed and archived");
    assert.ok(removed < sent, "the card has to leave the screen before the archive is sent");
    const save = activate.slice(activate.indexOf("await archiveWord("));
    const failure = save.slice(save.indexOf("catch"), save.indexOf("finally"));
    assert.match(failure, /setCards\(/, "a failed archive does not give the card back");
    assert.doesNotMatch(activate, /deleteWordForever/, "a mis-tappable button must not hard delete");
  });

  test("a stale copy of the page cannot deal a card the student has already rated", () => {
    // rateWord no longer revalidates, so nothing tells the browser its copy
    // of Activate is old: the tab strip's full prefetch is reused for minutes
    // and Back restores the last render from memory. The deck filters cards
    // this tab has already saved a rating for, and records one only once the
    // server has accepted it.
    assert.match(activate, /useState\(\(\) => initialCards\.filter\(/, "the deck no longer screens stale cards");
    const at = activate.indexOf("await rateWord(");
    assert.notEqual(at, -1, "the save no longer waits to learn whether it worked");
    const save = activate.slice(at);
    const success = save.slice(0, save.indexOf("catch"));
    const failure = save.slice(save.indexOf("catch"), save.indexOf("finally"));
    assert.match(success, /remember[A-Z]\w*\(/, "a saved rating is not remembered");
    assert.doesNotMatch(failure, /remember[A-Z]\w*\(/, "a rating that FAILED is hidden as if it saved");
  });
});

// ---------------------------------------------------------------------------
// 2. The server actions
// ---------------------------------------------------------------------------

describe("vocabulary actions re-render only a page that wants re-rendering", () => {
  test("rateWord does not revalidate: Activate keeps its own deck", () => {
    assert.doesNotMatch(
      fnBody(vocab, "export async function rateWord"),
      REVALIDATES,
      "every rating makes Next re-render the Activate page inside the reply, and the deck throws it away"
    );
  });

  test("collecting a word does not revalidate: it is called from the question page", () => {
    // On Next 16.3 any revalidatePath in an action re-renders the page the
    // student is on, in the action's own reply. quickAddWord's page is the
    // practice screen.
    assert.doesNotMatch(fnBody(vocab, "export async function quickAddWord"), REVALIDATES);
    assert.doesNotMatch(
      fnBody(vocab, "async function insertWord"),
      REVALIDATES,
      "the shared insert decides for every caller, including the practice screen"
    );
  });

  test("the actions whose page IS the word list still refresh it", () => {
    for (const name of ["addWordFromBank", "updateWord", "archiveWord", "deleteWordForever"]) {
      assert.match(
        fnBody(vocab, `export async function ${name}`),
        /\brevalidateVocabPaths\(\)/,
        `${name} no longer refreshes My library and the prefetched tabs`
      );
    }
  });

  test("no add path throws away whether the word was already saved", () => {
    // addWord awaited insertWord and returned void, so a duplicate emptied the
    // form and said nothing.
    assert.doesNotMatch(vocab, /^\s*await insertWord\(/m, "an add path discards insertWord's outcome");
  });

  test('"use server" exports are async functions or types, nothing else', () => {
    // One non-async export silently kills the whole module in Turbopack.
    const exports = vocab.match(/^export\s+.*$/gm) ?? [];
    assert.ok(exports.length > 5, "the export scan found nothing - it is broken");
    for (const line of exports) {
      assert.match(line, /^export (async function|type) /, `not allowed in a "use server" module: ${line}`);
    }
  });

  test("every exported action works out who is calling, itself", () => {
    // A server action is a public endpoint (CLAUDE.md non-negotiable #3).
    for (const m of vocab.matchAll(/^export async function (\w+)/gm)) {
      assert.match(
        fnBody(vocab, `export async function ${m[1]}`),
        /await getCurrentUserId\(\)/,
        `${m[1]} trusts its caller about who they are`
      );
    }
  });

  test("Activate's AI grading still spends the budget before it calls the model", () => {
    const check = fnBody(vocab, "export async function checkDefinitionMatch");
    const budget = check.indexOf("consumeAiBudget(");
    const model = check.indexOf("groqChat(");
    assert.ok(budget !== -1 && model !== -1);
    assert.ok(budget < model, "the model is called before the budget is claimed");
  });
});

// ---------------------------------------------------------------------------
// 3. Keeping the tabs fresh without a revalidation
// ---------------------------------------------------------------------------

describe("a word collected while practising still shows up in the tabs", () => {
  test("the modal refreshes the list it is standing on, and only marks it anywhere else", () => {
    assert.match(modal, /usePathname\(\)/, "the modal no longer knows where it is");
    assert.match(modal, /router\.refresh\(\)/, "My library would not show a word added from its own button");
    assert.ok(
      importsFrom(modal, "@/lib/vocab-library-mark").includes("markLibraryChangedElsewhere"),
      "a word saved outside the tabs leaves nothing for them to notice"
    );
  });

  test("a refresh never runs on the practice screen", () => {
    // The mark is spent by the Word bank or My library, whichever the student
    // opens first. If the modal spent it wherever it mounted, opening the next
    // practice question would re-render the question page - the exact cost
    // this change removes.
    const effect = modal.slice(modal.indexOf("useEffect("));
    const body = effect.slice(0, effect.indexOf("}, ["));
    const where = body.search(/onVocabularyTab/);
    const take = body.indexOf("takeLibraryChangedElsewhere()");
    assert.ok(where !== -1 && take !== -1, "the mount check is missing");
    assert.ok(where < take, "the mark is spent before checking this is a vocabulary screen");
  });

  test("adding a word refreshes only on a vocabulary tab, and anywhere else only leaves the mark", () => {
    // libraryChanged() runs after every real add. On the practice screen a
    // refresh re-renders the question page from the root - the exact cost
    // that taking the revalidation out of quickAddWord removed - so there it
    // may only leave the mark for the tabs to spend later. "Only" is the
    // rule, so the function is run against stubs on both kinds of page: a
    // test that the file merely CONTAINS a guarded refresh would still pass
    // if someone made it refresh every time.
    const decl = modal.match(/const onVocabularyTab = ([^;]+);/);
    assert.ok(decl, "the modal no longer works out whether it is on a vocabulary tab");
    const check = new Function("pathname", `return (${decl[1]});`) as (pathname: string) => boolean;
    const onTab = (pathname: string): boolean => {
      try {
        return check(pathname);
      } catch (e) {
        throw new Error(`the vocabulary-tab check now reads more than the pathname; update this test: ${e}`);
      }
    };
    for (const p of ["/app/vocabulary", "/app/vocabulary/my-words", "/app/vocabulary/activate"]) {
      assert.equal(onTab(p), true, `${p} is not treated as a vocabulary tab, so a word added there never shows`);
    }
    for (const p of ["/app/question-bank/math/practice", "/app/practice", "/app/mistakes", "/app/saved"]) {
      assert.equal(onTab(p), false, `${p} is treated as a vocabulary tab, so adding a word there re-renders the question`);
    }

    const body = fnBody(modal, "function libraryChanged");
    const run = (onVocabularyTab: boolean) => {
      const calls: string[] = [];
      const router = {
        refresh: () => calls.push("refresh"),
        push: () => calls.push("push"),
        replace: () => calls.push("replace"),
      };
      const markLibraryChangedElsewhere = () => calls.push("mark");
      try {
        new Function("onVocabularyTab", "router", "markLibraryChangedElsewhere", body)(
          onVocabularyTab,
          router,
          markLibraryChangedElsewhere
        );
      } catch (e) {
        throw new Error(`libraryChanged() now reads something this test does not stub; update it: ${e}`);
      }
      return calls;
    };
    assert.deepEqual(run(true), ["refresh"], "a word added on a vocabulary tab does not refresh that list, or also marks it");
    assert.deepEqual(
      run(false),
      ["mark"],
      "adding a word outside the tabs refreshes the page the student is on - the question - instead of only leaving the mark"
    );

    // And no other path in the modal refreshes: every router.refresh() sits
    // in libraryChanged() or in the mount check, both guarded by the tab.
    const effectAt = modal.indexOf("useEffect(");
    const effect = modal.slice(effectAt, modal.indexOf("}, [", effectAt));
    const count = (s: string) => (s.match(/\brouter\.refresh\(\)/g) ?? []).length;
    assert.equal(
      count(modal),
      count(body) + count(effect),
      "a router.refresh() outside libraryChanged() and the mount check runs on the practice screen too"
    );
  });

  test("the Word bank - where every way into the section lands - spends the mark, and refreshes only if it was set", () => {
    // Every visit to the Word bank runs this. A refresh re-renders the whole
    // section from the root, a second round trip over slow mobile data, so it
    // is owed only when a word was collected elsewhere. "Only" is the rule,
    // so the effect is run against stubs both ways: a test that the file
    // merely CONTAINS both calls would still pass if it refreshed every time.
    const takes = [...bank.matchAll(/\btakeLibraryChangedElsewhere\(\)/g)].map((m) => m.index);
    assert.equal(takes.length, 1, "the Word bank reads the mark more than once, or not at all");
    const effectAt = bank.lastIndexOf("useEffect(", takes[0]);
    assert.notEqual(effectAt, -1, "the Word bank reads the mark during render, not in an effect");
    assert.match(
      bank.slice(effectAt),
      /^useEffect\(\s*\(\)\s*=>\s*\{/,
      "the Word bank's mark effect is no longer `useEffect(() => { ... })`; update this test"
    );
    const open = bank.indexOf("{", effectAt);
    const effect = braced(bank, effectAt);
    assert.ok(
      takes[0] > open && takes[0] < open + effect.length,
      "the Word bank reads the mark during render, not in an effect, so it is spent before the page is even shown"
    );

    const run = (wasSet: boolean) => {
      const calls: string[] = [];
      const router = {
        refresh: () => calls.push("refresh"),
        push: () => calls.push("push"),
        replace: () => calls.push("replace"),
      };
      const takeLibraryChangedElsewhere = () => {
        calls.push("take");
        return wasSet;
      };
      try {
        new Function("takeLibraryChangedElsewhere", "router", effect.slice(1, -1))(takeLibraryChangedElsewhere, router);
      } catch (e) {
        throw new Error(`the Word bank's mark effect now reads something this test does not stub; update it: ${e}`);
      }
      return calls;
    };
    assert.deepEqual(run(true), ["take", "refresh"], "a word collected while practising never reaches the cached tabs");
    assert.deepEqual(
      run(false),
      ["take"],
      "the Word bank refreshes on every visit, not only after a word was collected elsewhere"
    );
  });
});

// The mark used to live in AddVocabWordModal.tsx, so the Word bank imported
// the modal to read it - and with it the whole practice-screen sheet, on a
// page that never opens it, over slow mobile data. It now lives in a module
// of its own that both import. (useDialog is not checked here: the app shell
// already ships it on every /app page for the bug-report, contact and More
// sheets, so keeping it out of the Word bank's graph would save nothing.)
describe("the mark is one small module, so the Word bank does not carry the practice modal", () => {
  const markSource = () => {
    assert.ok(existsSync(path.join(ROOT, MARK)), `${MARK} is gone - the mark has no home of its own`);
    return stripComments(read(MARK));
  };

  test("nothing the Word bank ships to the browser is the practice modal", () => {
    // Followed through every import, not just BankSearch's own lines: a
    // helper that imported the modal would put it back in the bundle just
    // the same.
    const graph = clientGraph(BANK);
    assert.ok(
      !graph.has(MODAL),
      "the Word bank imports AddVocabWordModal again (directly or through a helper), so its page downloads the practice screen's sheet"
    );
    assert.ok(graph.has(MARK), "the Word bank no longer reads the mark from its own module, so this walk proves nothing");
  });

  test("there is one mark: the modal sets it and the Word bank spends it from the same module", () => {
    // Two copies would be two switches. The practice screen would set its
    // own and the Word bank would read another, which is never set, so a
    // word collected while practising would never reach the cached tabs.
    const mark = markSource();
    assert.match(mark, /export function markLibraryChangedElsewhere\(\)/);
    assert.match(mark, /export function takeLibraryChangedElsewhere\(\)/);
    for (const [file, src] of [
      [BANK, bank],
      [MODAL, modal],
    ] as const) {
      assert.doesNotMatch(
        src,
        /\b(?:function|const|let|var)\s+(?:take|mark)LibraryChangedElsewhere\b|\blibraryChangedElsewhere\b/,
        `${file} keeps a mark of its own again`
      );
    }
    assert.ok(importsFrom(bank, "@/lib/vocab-library-mark").includes("takeLibraryChangedElsewhere"));
    const modalTakes = importsFrom(modal, "@/lib/vocab-library-mark");
    assert.ok(modalTakes.includes("takeLibraryChangedElsewhere"), "the modal no longer spends the mark on My library");
    assert.ok(modalTakes.includes("markLibraryChangedElsewhere"), "the modal no longer leaves the mark");
  });

  test("the mark's module imports nothing and is not a server action", () => {
    // Importing nothing is what keeps it small whoever imports it. And it must
    // not be "use server": an action runs on the server, so the switch would
    // sit in the server's memory, shared by every student on that instance,
    // and one student's word would refresh another's tabs.
    const mark = markSource();
    assert.deepEqual(moduleSpecifiers(mark), [], "the mark's module imports something, so every page that reads it downloads that too");
    assert.doesNotMatch(mark, /\brequire\(/);
    assert.doesNotMatch(mark, /["']use server["']/);
  });

  test("the mark is one switch: any number of saved words, one refresh", async () => {
    markSource();
    const { markLibraryChangedElsewhere, takeLibraryChangedElsewhere } = await import("../src/lib/vocab-library-mark");
    assert.equal(takeLibraryChangedElsewhere(), false, "the mark is set before any word was saved, so the tabs refresh for nothing");
    markLibraryChangedElsewhere();
    assert.equal(takeLibraryChangedElsewhere(), true, "a word saved while practising leaves nothing for the tabs to notice");
    assert.equal(
      takeLibraryChangedElsewhere(),
      false,
      "reading the mark does not clear it, so every vocabulary screen that mounts refreshes again"
    );
    markLibraryChangedElsewhere();
    markLibraryChangedElsewhere();
    markLibraryChangedElsewhere();
    assert.equal(takeLibraryChangedElsewhere(), true);
    assert.equal(takeLibraryChangedElsewhere(), false, "three words saved while practising cost more than one refresh");
  });
});

// ---------------------------------------------------------------------------
// 4. My library
// ---------------------------------------------------------------------------

describe("My library's search is a navigation, not a reload", () => {
  test("the page has no bare native form left", () => {
    // A <form> with no action in a server component is a document GET; a
    // <form action={serverAction}> with a plain button has no pending state.
    assert.doesNotMatch(myWords, /<form\b/, "a native form is back on My library");
    assert.match(myWords, /<LibrarySearchForm\b/);
  });

  test("the search keeps every field, asks the router, and says it is searching", () => {
    const fn = fnBody(bank, "export function LibrarySearchForm");
    assert.match(fn, /preventDefault\(\)/, "the browser still reloads the document");
    assert.match(fn, /new FormData\(/, "the query is no longer built from the form's own fields");
    assert.match(fn, /router\.push\(/);
    assert.match(fn, /startSearch\(\(\) => router\.push\(/, "the navigation is not in a transition, so nothing can show it is pending");
    assert.match(fn, /Searching…/, "the button does not say a search is under way");
    // With JavaScript off, the element still GETs the same URL it always did.
    assert.match(fn, /<form\s+action=\{action\}/);
  });

  test("the fields themselves stay in the page, untouched", () => {
    // tests/a11y.test.ts pins the focus ring and the empty state in this file.
    assert.match(myWords, /name="q"/);
    assert.match(myWords, /name="difficulty"/);
  });
});

describe("adding a word answers, refuses a second press, and says when it already exists", () => {
  test("My library's own-definition form goes through an action that reports the outcome", () => {
    assert.match(myWords, /<OwnDefinitionForm\s*\/>/);
    const fn = fnBody(bank, "export function OwnDefinitionForm");
    assert.match(fn, /addWordFromBank\(/);
    assert.match(fn, /is already in My library\./, "a duplicate is silent again");
    assert.match(fn, /startSave\(/, "nothing on screen answers the press");
  });

  test("the add-it-yourself button says Adding and takes no second press", () => {
    const fn = fnBody(bank, "function ManualFallback");
    const submit = fn.slice(fn.lastIndexOf("<button"));
    assert.match(submit, /disabled=\{pending/);
    assert.match(submit, /Adding…/);
  });

  test("the Bank's add buttons say which one is saving", () => {
    assert.match(bank, /savingDefinition === key/, "every add button only dims, none says it is saving");
  });
});

// MY LIBRARY NAMES THE EXERCISE THAT REALLY GRADES A WORD (2026-12-23).
// A difficulty chip that matched nothing told the student to grade the word in
// Flashcards. Flashcards has no grading at all; the only caller of rateWord is
// Activate. So the student went looking for buttons that do not exist.
describe("My library sends a student to Activate to grade a word", () => {
  test("the empty-difficulty line names Activate and links to it, not Flashcards", () => {
    const at = myWords.indexOf("have that difficulty yet");
    assert.ok(at > 0, "the empty-difficulty line is still on the page");
    const line = myWords.slice(at, at + 400);
    assert.doesNotMatch(line, /Flashcards/);
    assert.match(line, /href="\/app\/vocabulary\/activate"/);
    assert.match(line, />\s*\{t\("Activate"\)\}\s*</);
  });

  test("Flashcards really has no grading, and Activate does", () => {
    assert.doesNotMatch(read("src/components/vocabulary/FlashcardSession.tsx"), /rateWord/);
    assert.match(activate, /rateWord\(/);
  });
});

// ---------------------------------------------------------------------------
// House rules on every file this change touched
// ---------------------------------------------------------------------------

describe("every control here is a 44px target, in the palette", () => {
  for (const [file, src] of [
    [ACTIVATE, activate],
    [BANK, bank],
    [MODAL, modal],
  ] as const) {
    test(`${file.split("/").pop()} has no button under 44px tall`, () => {
      const buttons = openingTags(src, "button");
      assert.ok(buttons.length > 0);
      for (const b of buttons) {
        // Tailwind's 11 is 44px, and taller is fine: the three ratings are 52px
        // on purpose, because they are pressed twenty times in a row. A height
        // that only a wider screen gets (sm:min-h-11) is none on a phone.
        const height = b.match(/[\s"`](?:min-h|h)-(\d+)(?=[\s"`])/);
        assert.ok(height && Number(height[1]) >= 11, `a button under 44px: ${b.slice(0, 120)}`);
      }
    });

    test(`${file.split("/").pop()} uses tokens, not raw colours`, () => {
      assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/);
    });
  }
});
