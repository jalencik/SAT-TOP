import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";

// PRESSING A BUTTON MUST ANSWER THE PRESS, NOT THE NETWORK.
//
// The owner, on the question bank's typed-answer (grid-in) questions:
//
//   "for the open typing questions you cannot actually type check, even if you
//    do so, it is responding like 5 seconds afterwards"
//   "clicking any existing button on SAT TOP should not take more than a
//    millisecond to respond if possible"
//
// The measured sequence behind those five seconds, on /app/practice:
//
//   1. mousedown on Check moves focus off the answer box, so the box's BLUR
//      fires first and starts submitAnswer - a server action.
//   2. click runs handleCheck, whose grid-in branch opened with
//      `await saveAnswer(...)`. Nothing on screen had been changed yet.
//   3. saveAnswer de-duplicates, so step 2 waits on step 1's request rather
//      than making a second one - correct, and still a full round trip.
//   4. Next serialises server actions per router, so that request also queues
//      behind whatever else this screen has in flight: the next question's
//      prefetch, advanceSessionIndex, getCommunityStats, the bulk marked read.
//   5. Only when it all came back did setAttempted / setChecked / recordResult
//      run. Until then the screen was byte-for-byte identical to before the
//      press: no verdict, no explanation, no disabled button, no spinner.
//
// So the student pressed a button that did nothing, and pressed it again.
//
// This file pins two things. First, the grid-in Check specifically. Second -
// the guarantee the owner actually asked for - a repo-wide sweep that fails
// when ANY control anywhere starts a network round trip before it has changed
// something on screen.
//
// Source-text assertions, read from disk: these are client components, and the
// test runner uses --conditions=react-server, under which they cannot be
// imported. That is the house pattern - see tests/practice-gridin.test.ts.
//
// Line endings are normalised on read (core.autocrlf=true on this repo turns
// every "\n" in the working tree into "\r\n"). Slicing a file on a literal
// newline without this has broken tests here three times.

const ROOT = path.resolve(__dirname, "..");

const read = (p: string) => readFileSync(p, "utf8").split("\r\n").join("\n");

// A file's own prose describes the bug it fixes, so an un-stripped file
// happily "contains" every pattern this test looks for.
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

// ---------------------------------------------------------------------------
// PART 1 - the control the owner was actually looking at
// ---------------------------------------------------------------------------

const QUESTION_SCREEN = "src/components/practice/QuestionScreen.tsx";
const screen = stripComments(read(path.join(ROOT, QUESTION_SCREEN)));

// The grid-in half of handleCheck: from the function down to the `} else {`
// that starts the multiple-choice path. Same cut tests/practice-gridin.test.ts
// makes, so the two files cannot end up reading different code.
function sprBranch(): string {
  const fn = screen.slice(screen.indexOf("async function handleCheck"));
  const body = fn.slice(0, fn.indexOf("\n  function clearQuestionView"));
  const split = body.indexOf("} else {");
  assert.notEqual(split, -1, "handleCheck no longer has a grid-in branch to read");
  return body.slice(0, split);
}

describe("the grid-in Check answers the press in the same frame", () => {
  test("the verdict is decided locally, before anything is awaited", () => {
    const spr = sprBranch();
    const graded = spr.indexOf("isAnswerCorrect(");
    const awaited = spr.indexOf("await ");
    assert.notEqual(graded, -1, "the grid-in branch no longer grades the answer itself");
    assert.ok(
      awaited === -1 || graded < awaited,
      "the grade is still being fetched: pressing Check waits for the server before it can say anything"
    );
  });

  test("everything the press means is written before the write is started", () => {
    const spr = sprBranch();
    const save = spr.indexOf("saveAnswer(");
    assert.notEqual(save, -1, "the grid-in branch no longer saves the answer at all");
    const beforeTheWrite = spr.slice(0, save);
    // These four are the whole visible outcome of pressing Check: the verdict
    // banner, the latch on a correct answer, the struck wrong value, and this
    // session's tally. Every one of them used to sit behind the round trip.
    assert.match(beforeTheWrite, /setAttempted\(true\)/, "the verdict banner still waits for the server");
    assert.match(beforeTheWrite, /setChecked\(isCorrect\)/, "the latch still waits for the server");
    assert.match(beforeTheWrite, /setWrongChoices\(/, "the struck wrong value still waits for the server");
    assert.match(beforeTheWrite, /recordResult\(/, "this session's tally still waits for the server");
  });

  test("the local grade and the server's grade are the same function", () => {
    // CLAUDE.md's rule is that a student's answer is judged in ONE place. If
    // the screen graded a grid-in with its own comparison, a student could be
    // told "Correct" while question_attempts stored a miss - and the Mistakes
    // list, the dashboard and the status filter would all disagree with the
    // screen the student was looking at.
    assert.match(
      screen,
      /import \{ isAnswerCorrect \} from "@\/lib\/answer-check"/,
      "the screen no longer grades with the shared function"
    );
    const server = stripComments(read(path.join(ROOT, "src/lib/practice-session.ts")));
    assert.match(
      server,
      /import \{ isAnswerCorrect \} from "@\/lib\/answer-check"/,
      "submitAnswer no longer grades with the shared function"
    );
    assert.match(
      server,
      /isAnswerCorrect\(key\.question_type, choice, key\.correct_answer\)/,
      "submitAnswer grades some other way now - the screen may no longer grade locally"
    );
    // Same function, same two strings: the typed value and the question's own
    // correct_answer, which getQuestionBundle already sent to this screen.
    assert.match(
      sprBranch(),
      /isAnswerCorrect\("spr", typed, question\.correctAnswer\)/,
      "the local grade is not being given the same inputs the server grades on"
    );
  });

  test("the answer still leaves for the server the moment it is given", () => {
    // CLAUDE.md non-negotiable #5. Optimistic acknowledgement must not have
    // quietly become "save later": the write is started inside handleCheck, in
    // the same tick as the press, and it is never parked on a timer.
    const spr = sprBranch();
    assert.match(spr, /await saveAnswer\(questionId, typed\)/, "Check no longer writes the answer");
    assert.doesNotMatch(spr, /setTimeout/, "the write has been put on a timer");
    assert.doesNotMatch(spr, /requestIdleCallback/, "the write has been deferred to idle time");
    // Both grid-in writers still share the de-duplicating save, so blur-then-
    // Check is still one request and one wrong_count increment. (The count is
    // pinned in tests/data-writes.test.ts; this is the reason it matters here.)
    assert.match(screen, /function saveAnswer\(/);
  });

  test("a write that fails still takes the verdict back and says so", () => {
    // The other half of grading locally. If the request is lost - the normal
    // case on Uzbek mobile data - the screen must not keep a green "Correct"
    // over an answer the server never received.
    const spr = sprBranch();
    const fail = spr.slice(spr.indexOf("catch"));
    assert.match(fail, /setChecked\(false\)/, "a failed write leaves the question latched");
    assert.match(fail, /setAttempted\(false\)/, "a failed write leaves a verdict on screen");
    assert.match(fail, /setSaveFailure\(/, "a failed write is silent");
  });

  test("typing is never held up", () => {
    // The box is a plain controlled input: a keystroke writes state and does
    // nothing else. No await, no debounce, no timer - a student typing 3.75
    // must never watch characters arrive late.
    const at = screen.indexOf("onSprChange={");
    assert.notEqual(at, -1, "the grid-in box no longer reports what is typed");
    const handler = screen.slice(at, screen.indexOf("onSprBlur", at));
    assert.match(handler, /setSprValue\(next\)/);
    assert.doesNotMatch(handler, /await |setTimeout|debounce/i, "typing now waits on something");
  });
});

// ---------------------------------------------------------------------------
// PART 2 - the same rule, everywhere
// ---------------------------------------------------------------------------
//
// THE RULE
//
//   A control's handler must change something on screen BEFORE it awaits a
//   server action. Writing state, starting a transition, setting a ref that
//   the render reads, or navigating all count. Awaiting first does not.
//
// HOW THE SWEEP DECIDES WHAT IS A CONTROL
//
//   It starts from real DOM onClick / onSubmit, then walks outwards: a prop
//   that some component binds to onClick is itself a click prop (that is how
//   `onCheck` is found - AnswerChoiceList puts it on a <button>), and a prop
//   handed to a click prop is one too. So a handler is in scope exactly when
//   it can be traced to something a student presses.
//
// HOW IT DECIDES WHAT IS A ROUND TRIP
//
//   Not by name. A module is a server-action module only if its own first line
//   is "use server"; an identifier is a round trip only if it was imported
//   from one of those, or is a local helper that reaches one (saveAnswer ->
//   submitSequenced -> submitAnswer), or calls fetch(). That is what keeps
//   this from firing on every await in the codebase.
//
// WHY THE ACKNOWLEDGEMENT MUST BE WRITTEN IN THE HANDLER ITSELF
//
//   The sweep deliberately does NOT follow a call into a local helper to find
//   a setState inside it. A press has to be answered by a line the next person
//   reads in the handler. (It was a helper call - clearSaveFailureFor - that
//   made the grid-in Check look acknowledged when it was not: it clears an
//   alert that is almost never on screen, so it painted nothing.)
//
// WHAT IS OUT OF SCOPE, AND WHY
//
//   * Server components. They have no handlers to be slow in.
//   * <form action={serverAction}>. React owns that pending state through
//     useFormStatus / useActionState; there is no handler to inspect.
//   * onChange / onKeyDown. Typing is covered above, in the one place a
//     keystroke on this app can reach a server action.

const SRC_DIRS = ["src/components", "src/app"];

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const p = path.join(dir, entry);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

const FILES = SRC_DIRS.flatMap((d) => walk(path.join(ROOT, d)));

const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join("/");

function resolveModule(spec: string, fromFile: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  for (const c of [base + ".ts", base + ".tsx", path.join(base, "index.ts")]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

const serverModule = new Map<string, boolean>();
function isServerActionModule(p: string): boolean {
  const seen = serverModule.get(p);
  if (seen !== undefined) return seen;
  let v = false;
  try {
    v = /^["']use server["']/.test(stripComments(read(p)).trimStart());
  } catch {
    v = false;
  }
  serverModule.set(p, v);
  return v;
}

// The balanced {...} starting at `start`.
function braced(src: string, start: number): string | null {
  if (src[start] !== "{") return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return null;
}

function bracedFrom(src: string, from: number): string | null {
  const start = src.indexOf("{", from);
  return start === -1 ? null : braced(src, start);
}

// A function body, given the index of the "(" that opens its parameter list.
// It has to step over the return-type annotation: the first "{" after the
// parameters of `function saveAnswer(...): Promise<{ isCorrect: boolean }> {`
// belongs to the TYPE, and reading that as the body is how an earlier draft of
// this sweep missed the very bug it was written for.
function functionBody(src: string, from: number): string | null {
  if (src[from] !== "(") return null;
  let depth = 0;
  let i = from;
  for (; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")") {
      depth--;
      if (depth === 0) {
        i++;
        break;
      }
    }
  }
  let angle = 0;
  for (; i < src.length; i++) {
    if (src[i] === "=" && src[i + 1] === ">") {
      i++;
      continue;
    }
    if (src[i] === "<") angle++;
    else if (src[i] === ">") angle = Math.max(0, angle - 1);
    else if (src[i] === "{") {
      const body = braced(src, i);
      if (angle === 0) return body;
      i += (body?.length ?? 1) - 1;
    } else if (src[i] === ";") return null;
  }
  return null;
}

type FileInfo = { raw: string; src: string; bodies: Map<string, string> };

const INFO = new Map<string, FileInfo>();
for (const file of FILES) {
  const raw = read(file);
  const src = stripComments(raw);
  const bodies = new Map<string, string>();
  const declarations: RegExp[] = [
    /(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g,
    /const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/g,
    /const\s+([A-Za-z_$][\w$]*)\s*=\s*useCallback\(\s*(?:async\s*)?\(/g,
  ];
  for (const re of declarations) {
    for (const m of src.matchAll(re)) {
      const body = functionBody(src, m.index + m[0].length - 1);
      if (body) bodies.set(m[1], body);
    }
  }
  INFO.set(file, { raw, src, bodies });
}

// Prop names that end up on a real onClick / onSubmit somewhere in the repo.
// Grown to a fixed point so a handler three components deep is still in scope.
const CLICK_PROPS = new Set(["onClick", "onSubmit"]);
for (let pass = 0; pass < 8; pass++) {
  let grew = false;
  for (const file of FILES) {
    const { src, bodies } = INFO.get(file)!;
    for (const m of src.matchAll(/\bon[A-Z][A-Za-z]*\s*=\s*\{/g)) {
      const prop = m[0].slice(0, m[0].indexOf("=")).trim();
      if (!CLICK_PROPS.has(prop)) continue;
      const expr = bracedFrom(src, m.index + m[0].length - 1);
      if (!expr) continue;
      for (const id of expr.matchAll(/\b(on[A-Z][A-Za-z]*)\b/g)) {
        // Not declared here, so it arrived as a prop of this component.
        if (!bodies.has(id[1]) && !CLICK_PROPS.has(id[1])) {
          CLICK_PROPS.add(id[1]);
          grew = true;
        }
      }
    }
  }
  if (!grew) break;
}

type Offender = { key: string; file: string; handler: string; awaits: string; line: number };

function sweep(): Offender[] {
  const found: Offender[] = [];
  for (const file of FILES) {
    const { raw, src, bodies } = INFO.get(file)!;
    if (!/["']use client["']/.test(src.slice(0, 400))) continue;

    const serverIds = new Set<string>();
    for (const m of src.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
      const mod = resolveModule(m[2], file);
      if (!mod || !isServerActionModule(mod)) continue;
      for (const part of m[1].split(",")) {
        const t = part.trim();
        if (!t || t.startsWith("type ")) continue;
        const id = t.split(/\s+as\s+/).pop()!.trim();
        if (id) serverIds.add(id);
      }
    }

    // useTransition's dispatcher, whatever this file called it. Wrapping the
    // await in one IS the acknowledgement: React flips the paired isPending
    // flag in the same frame, and that flag is what disables the button.
    const transitions = new Set<string>();
    for (const m of src.matchAll(/const\s*\[\s*[\w$]+\s*,\s*([\w$]+)\s*\]\s*=\s*useTransition\(\)/g)) {
      transitions.add(m[1]);
    }
    const ack = new RegExp(
      [
        String.raw`\bset[A-Z]\w*\s*\(`,
        String.raw`\bstartTransition\s*\(`,
        String.raw`\bupdateState\s*\(`,
        String.raw`\.current\s*=[^=]`,
        String.raw`\bflushSync\s*\(`,
        String.raw`\brouter\.(push|replace|refresh)\s*\(`,
        String.raw`\bwindow\.location`,
        ...[...transitions].map((t) => String.raw`\b${t}\s*\(`),
      ].join("|")
    );

    const netCache = new Map<string, boolean>();
    function reachesServer(name: string, depth = 0): boolean {
      if (serverIds.has(name)) return true;
      if (depth > 3) return false;
      const seen = netCache.get(name);
      if (seen !== undefined) return seen;
      netCache.set(name, false); // breaks recursion
      const body = bodies.get(name);
      if (!body) return false;
      let v = /\bfetch\s*\(/.test(body);
      if (!v) {
        for (const call of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
          if (call[1] !== name && reachesServer(call[1], depth + 1)) {
            v = true;
            break;
          }
        }
      }
      netCache.set(name, v);
      return v;
    }

    const handlers = new Map<string, string>();
    for (const m of src.matchAll(/\bon[A-Z][A-Za-z]*\s*=\s*\{/g)) {
      const prop = m[0].slice(0, m[0].indexOf("=")).trim();
      if (!CLICK_PROPS.has(prop)) continue;
      const expr = bracedFrom(src, m.index + m[0].length - 1);
      if (!expr) continue;
      const inner = expr.slice(1, -1).trim();
      const arrow = inner.match(/^async\s*\(?[^)=]*\)?\s*=>\s*/);
      if (arrow) {
        handlers.set(`inline ${prop}`, bracedFrom(inner, arrow[0].length) ?? inner);
        continue;
      }
      for (const id of inner.matchAll(/\b([a-z][\w$]*)\b/g)) {
        if (bodies.has(id[1])) handlers.set(id[1], bodies.get(id[1])!);
      }
    }

    for (const [handler, body] of handlers) {
      for (const aw of body.matchAll(/\bawait\s+([A-Za-z_$][\w$.]*)\s*\(/g)) {
        const callee = aw[1].split(".")[0];
        if (!reachesServer(callee)) continue;
        if (ack.test(body.slice(0, aw.index))) break;
        const lines = raw.split("\n");
        let line = 0;
        for (let i = 0; i < lines.length; i++) {
          if (new RegExp(`function\\s+${handler}\\b|const\\s+${handler}\\s*=`).test(lines[i])) {
            line = i + 1;
            break;
          }
        }
        found.push({ key: `${rel(file)}::${handler}`, file: rel(file), handler, awaits: callee, line });
        break;
      }
    }
  }
  return found.sort((a, b) => a.key.localeCompare(b.key));
}

// Controls that await first ON PURPOSE, each because the thing the press
// produces cannot be drawn until the server answers - or because the
// acknowledgement is real but written one call away, where the sweep cannot
// see it. Every entry has to still be found by the sweep, so this list can
// only ever shrink.
const EXEMPT: Record<string, string> = {
  "src/components/practice/QuestionScreen.tsx::handleSaveHighlight":
    "A highlight is drawn from the row the server stored, id and all. An optimistic mark would have to invent an id and could show a highlight that never saved. PastPaperRunner's pending-id pattern (isPendingAnnotationId / removedPendingRef) is the way to make this optimistic if the owner wants it.",
  "src/components/mock/ExamScreen.tsx::handleSaveHighlight":
    "Same control, same reason, on the mock exam surface.",
  "src/components/practice/PastPaperRunner.tsx::handleRemoveAnnotation":
    "Genuinely acknowledged: mapLoadedRows() removes the highlight from the rendered set before the await. The sweep does not follow calls into local helpers on purpose - see the note above the rule.",
};

// Controls that really do make a student wait, in files this change did not
// own. Listed rather than fixed so they can be dispatched; the assertion below
// makes the list shrink and never grow.
const KNOWN_OFFENDERS: Record<string, string> = {
  "src/components/community/CommunityChat.tsx::handleDelete":
    "Community moderation: 'Delete this message for everyone?'. After the confirm dialog it awaits deleteMessage() with no pending flag - the message stays on screen and the Delete control does not dim until the round trip returns. Its own neighbour handleBlock sets setBlockActionId() first and gets this right.",
};

describe("no control waits for the network before it answers the press", () => {
  const offenders = sweep();

  test("the sweep can still see the codebase it is meant to guard", () => {
    // A sweep that silently matches nothing passes for ever and protects
    // nothing. These are the load-bearing parts of it.
    assert.ok(FILES.length > 50, `only ${FILES.length} components found - the walk is broken`);
    assert.ok(
      CLICK_PROPS.has("onCheck") && CLICK_PROPS.has("onPick"),
      "the click-prop trace no longer reaches the practice screen's own controls"
    );
    assert.ok(
      isServerActionModule(path.join(ROOT, "src/lib/practice-session.ts")),
      "server-action modules are no longer being recognised"
    );
  });

  test("no NEW control awaits the server before acknowledging", () => {
    const news = offenders.filter((o) => !(o.key in EXEMPT) && !(o.key in KNOWN_OFFENDERS));
    assert.deepEqual(
      news.map((o) => `${o.file}:${o.line} ${o.handler}() awaits ${o.awaits}()`),
      [],
      "a control now starts a server round trip before it changes anything on screen. " +
        "Write the acknowledgement first - set the pending flag, or grade locally when the " +
        "answer key is already on the client - and let the write leave in the background."
    );
  });

  test("the exemptions and the known offenders are all still real", () => {
    const keys = new Set(offenders.map((o) => o.key));
    const stale = [...Object.keys(EXEMPT), ...Object.keys(KNOWN_OFFENDERS)].filter(
      (k) => !keys.has(k)
    );
    assert.deepEqual(
      stale,
      [],
      "these are listed in this file as awaiting-before-acknowledging and no longer are. " +
        "Good news, most likely - delete their lines from EXEMPT / KNOWN_OFFENDERS above."
    );
  });

  test("the grid-in Check is not on either list", () => {
    // It was the reason this file exists. If it ever comes back it must come
    // back as a failure, never as an entry.
    for (const list of [EXEMPT, KNOWN_OFFENDERS]) {
      assert.ok(
        !(`${QUESTION_SCREEN}::handleCheck` in list),
        "the grid-in Check has been excused instead of fixed"
      );
    }
  });
});
