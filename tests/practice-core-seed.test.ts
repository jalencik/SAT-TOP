import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

// THE FIRST PRACTICE QUESTION ARRIVES WITH THE PAGE.
//
// The audit of 2026-10 traced what a student waits through after tapping
// Start, Continue or a Resume link: the page rendered a QuestionScreen with
// no question in it, so the HTML the phone received was a bare "Loading…".
// Only after the whole route's JavaScript had downloaded and hydrated did an
// effect send one more server action for the question the page already knew
// the id of. On a cheap phone over Uzbek mobile data that third trip, gated on
// hydration, was the longest wait in the practice flow.
//
// The fix reads the opening question on the server, alongside what the page
// already reads, and seeds the screen with it. These tests pin the rules that
// make that safe:
//
//   * a question that cannot be read (a live mock locks it, a dropped read)
//     must not take the page down, and one that hangs must not hold it - both
//     fall back to the client path, and both say so in the server log
//   * the seeded screen must be exactly what the client load would have shown,
//     or hydration flips the verdict, the pick or the highlights
//   * the seed is taken once: Next's back/forward cache restores the same
//     payload, and its attempt is as old as the first render
//   * the mock exam is never seeded this way
//
// Source-text checks, the house pattern (see tests/a11y.test.ts): under the
// react-server condition this runner imposes, a client component and a page
// cannot be imported. Every assertion runs on comment-stripped source.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: normalise line endings before any multi-line pattern.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const bankPage = stripComments(read("src/app/app/question-bank/[section]/practice/page.tsx"));
const listPage = stripComments(read("src/app/app/practice/page.tsx"));
const bookPage = stripComments(read("src/app/app/materials/[book]/[chapter]/practice/page.tsx"));
const openingLib = stripComments(read("src/lib/opening-question.ts"));
const screenFile = stripComments(read("src/components/practice/QuestionScreen.tsx"));
const component = screenFile.slice(screenFile.indexOf("export function QuestionScreen"));
const moduleScope = screenFile.slice(0, screenFile.indexOf("export function QuestionScreen"));
const practiceLib = stripComments(read("src/lib/practice-session.ts"));

// One function's body, cut at its MATCHING closing brace.
function fn(src: string, name: string): string {
  const at = src.search(new RegExp(`(async )?function ${name}\\(`));
  assert.notEqual(at, -1, `${name} is not in the file any more`);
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

// The Promise.all that contains `needle`, from "Promise.all([" to its "]);".
function promiseAllAround(src: string, needle: string): string {
  const at = src.indexOf(needle);
  assert.notEqual(at, -1, `${needle} is not in the file any more`);
  const open = src.lastIndexOf("Promise.all([", at);
  assert.notEqual(open, -1, `${needle} is not inside a Promise.all`);
  const close = src.indexOf("]);", open);
  assert.ok(close > at, `${needle} is not inside the Promise.all before it`);
  return src.slice(open, close);
}

// One state declaration in the component, from `const [name,` to the next
// top-level `const` - a multi-line initialiser stays in one piece.
function declaration(name: string): string {
  const at = component.indexOf(`const [${name}, set`);
  assert.notEqual(at, -1, `${name} is no longer a useState in QuestionScreen`);
  const end = component.indexOf("\n  const ", at + 1);
  return component.slice(at, end);
}

// The one decision every seeded field reads: which bundle, if any, this mount
// may start from. Declared ahead of the index, so every field below can use it.
function seedDeclaration(): string {
  const at = component.indexOf("const [seed] = useState");
  const index = component.indexOf("const [index,");
  assert.ok(at !== -1 && index > at, "there is no seed declaration ahead of the index");
  return component.slice(at, index);
}

// Every field showBundle sets that a first render can show. communityStats,
// noteFocus, explanationExpanded and loadFailure start at the value showBundle
// gives them anyway (null, null, false, null), so they need no seed.
const SEEDED = [
  "question",
  "attempt",
  "shownSection",
  "pendingChoice",
  "sprValue",
  "checked",
  "attempted",
  "markedMap",
  "loadedAnnotations",
];

// Every practice page reads the opening question through the one helper in
// src/lib/opening-question.ts.
const PAGES = [
  ["question bank", bankPage],
  ["Saved/Mistakes", listPage],
  ["books", bookPage],
] as const;

describe("the practice pages read the opening question with the page", () => {
  test("the question bank reads it in the same round as the run's answers", () => {
    // Read after the answers instead of beside them, it would add a whole
    // database round trip to every Start, resume and refresh.
    const all = promiseAllAround(bankPage, "readOpeningQuestion(session.");
    assert.match(all, /getSessionAnsweredResults\(session\.questionIds, session\.startedAt\)/);
    assert.match(
      all,
      /readOpeningQuestion\(session\.questionIds\[session\.currentIndex\]\)/,
      "the opening question is the one the run reopens on"
    );
  });

  test("each page reads it once, through the shared helper, and nowhere else", () => {
    const helper = fn(openingLib, "readOpeningQuestion");
    assert.equal((helper.match(/getQuestionBundle\(questionId\)/g) ?? []).length, 1, "one opening read, no more");
    for (const [name, page] of PAGES) {
      assert.doesNotMatch(page, /getQuestionBundle\(/, `${name}: reads a question outside the helper`);
      assert.match(page, /import \{ readOpeningQuestion \} from "@\/lib\/opening-question";/, `${name}: has its own copy`);
      assert.equal((page.match(/readOpeningQuestion\(/g) ?? []).length, 1, `${name}: the helper is called more than once`);
    }
  });

  test("a question that cannot be read leaves the page standing, and says why in the log", () => {
    // getQuestionBundle refuses a question on the student's live mock. Without
    // the catch, one locked question would put "This page did not load" over
    // the whole run instead of the screen's own Skip / Try again card. And
    // without the log, any other failure - a schema change, a permission
    // error - looked only like the client fetching the question itself, with
    // nothing in the Netlify function log to say the server read had failed.
    const helper = fn(openingLib, "readOpeningQuestion");
    const caught = helper.slice(helper.indexOf("getQuestionBundle(questionId).catch("));
    const handler = caught.slice(0, caught.indexOf("});") + 3);
    assert.match(handler, /^getQuestionBundle\(questionId\)\.catch\(\(error: unknown\) => \{/, "a failed read is not caught");
    // The reason itself goes to the log, after the message naming the read.
    assert.match(handler, /console\.error\(\s*`[^`]*`,\s*error\s*\)/, "a failed read leaves nothing in the log");
    assert.match(handler, /return null;/, "a failed read must fall back, not throw");
    assert.doesNotMatch(helper, /\bthrow\b/, "the helper can still take the page down");
  });

  test("a read that hangs gives up quickly, so the screen's own load takes over", () => {
    // The read is part of the page render, so a hung one held the whole page -
    // top bar and all - until the platform timeout and then the error page.
    // After a short wait the page renders with no seed, and QuestionScreen
    // asks for the question with its own longer timeout and Try again card.
    const client = screenFile.match(/const QUESTION_LOAD_TIMEOUT_MS = ([\d_]+);/);
    assert.ok(client, "QuestionScreen's own load timeout has moved");
    const clientMs = Number(client[1].replace(/_/g, ""));
    const wait = openingLib.match(/const OPENING_QUESTION_WAIT_MS = ([\d_]+);/);
    assert.ok(wait, "no named wait for the opening question");
    const ms = Number(wait[1].replace(/_/g, ""));
    assert.ok(ms >= 1000 && ms <= 5000, `${ms}ms is not a short wait`);
    assert.ok(ms < clientMs, "the page waits longer than the screen would");
    const helper = fn(openingLib, "readOpeningQuestion");
    assert.match(helper, /Promise\.race\(\[/, "the read is not raced against the wait");
    const timer = helper.slice(helper.indexOf("setTimeout("));
    const fired = timer.slice(0, timer.indexOf("OPENING_QUESTION_WAIT_MS)"));
    assert.match(fired, /resolve\(null\)/, "running out of time does not fall back to the screen");
    assert.match(fired, /console\.error\(/, "a hung read leaves nothing in the log");
    // Cleared once the race is decided, so a read that answered in time
    // never also logs that it ran out of time.
    assert.match(helper, /finally \{\s*if \(timer\) clearTimeout\(timer\);\s*\}/, "the timer outlives the read");
  });

  test("creating a run never pays for a question its redirect throws away", () => {
    // The fresh-start branch redirects to the ?sid= URL; that render is the one
    // that shows the question.
    const redirectAt = bankPage.indexOf("redirect(`/app/question-bank/${section}/practice?");
    assert.notEqual(redirectAt, -1);
    assert.ok(bankPage.indexOf("readOpeningQuestion(session.") > redirectAt);
  });

  test("Saved and Mistakes read their first question, and only when there is one", () => {
    const empty = listPage.indexOf("if (ids.length === 0)");
    const read = listPage.indexOf("readOpeningQuestion(sitting[0])");
    assert.ok(empty !== -1 && read > empty, "an empty list must not read a question");
  });

  test("every page hands it to the screen", () => {
    for (const [name, page] of PAGES) {
      assert.match(page, /<QuestionScreen[\s\S]*initialBundle=\{initialBundle\}/, name);
    }
    // The sitting's index stays re-based to the slice (tests/a11y.test.ts).
    assert.match(listPage, /initialIndex=\{0\}/);
  });
});

describe("the screen's first render is the question, exactly as the client load would show it", () => {
  test("every per-question field starts from the seed", () => {
    for (const name of SEEDED) {
      assert.match(declaration(name), /\bseed\b/, `${name} still starts empty, so the first paint is a skeleton`);
    }
  });

  test("the seed follows showBundle's rules, so hydration cannot flip a verdict", () => {
    // Only a CORRECT stored answer loads settled - the wrong-grid-in trap
    // (tests/practice-page.test.ts) must not come back through the seed.
    assert.match(declaration("checked"), /seed\?\.attempt\.isCorrect === true/);
    assert.match(declaration("attempted"), /seed\?\.attempt\.isCorrect === true/);
    assert.doesNotMatch(declaration("checked"), /selectedChoice !== null/);
    assert.match(declaration("pendingChoice"), /seed\?\.attempt\.selectedChoice/);
    assert.match(declaration("sprValue"), /questionType === "spr"/);
    assert.match(declaration("loadedAnnotations"), /questionId: seed\.question\.id/);
    assert.match(declaration("loadedAnnotations"), /rows: seed\.annotations/);
    assert.match(declaration("shownSection"), /seed\?\.question\.section/);
    // And showBundle still says the same, so the two cannot drift silently.
    const show = fn(screenFile, "showBundle");
    assert.match(show, /setChecked\(attempt\.isCorrect === true\)/);
    assert.match(show, /setAttempted\(attempt\.isCorrect === true\)/);
  });

  test("the seed is taken only for the question the run opens on", () => {
    const seed = seedDeclaration();
    assert.match(seed, /initialBundle\.question\.id === questionIds\[initialIndex\]/);
  });

  test("nothing in the first render reads the clock, the viewport or storage", () => {
    // The server renders this too. A first render that differs in the browser
    // is a hydration mismatch, and React throws the server HTML away.
    const seeded = [
      seedDeclaration(),
      ...SEEDED.map(declaration),
      component.slice(component.indexOf("const bundleCache"), component.indexOf("const bundleRequests")),
    ].join("\n");
    for (const impure of [/\bDate\b/, /\bwindow\b/, /\bnavigator\b/, /Storage\b/, /matchMedia/, /Math\.random/]) {
      assert.doesNotMatch(seeded, impure, `the first render reads ${impure}`);
    }
  });
});

describe("the seed is used once, and the mount does not show it again", () => {
  test("a seed already shown is refused on a later mount", () => {
    // Next 16's back/forward cache restores the page's own payload - the same
    // initialBundle object, with the attempt as it was at first render. Taken
    // again, Back into the run would show an answered question unanswered.
    const set = moduleScope.match(/const (\w+) = new WeakSet<QuestionBundle>\(\);/);
    assert.ok(set, "there is no module-level record of seeds already used");
    const name = set[1];
    assert.match(
      seedDeclaration(),
      new RegExp(`!${name}\\.has\\(initialBundle\\)`),
      "the seed does not check whether it was used"
    );
    // Marked inside an effect, never during render: a render can be thrown
    // away and retried (and is run twice under StrictMode), and a seed marked
    // there would be refused by its own retry - a hydration mismatch.
    const add = component.indexOf(`${name}.add(`);
    assert.notEqual(add, -1, "a used seed is never recorded");
    const effect = component.lastIndexOf("useEffect(() => {", add);
    assert.notEqual(effect, -1);
    const between = component.slice(effect, add);
    assert.doesNotMatch(between, /\}, \[/, "the seed is recorded outside the effect, during render");
    assert.doesNotMatch(between, /\n {2}(const|function) /, "the seed is recorded outside the effect, during render");
  });

  test("the cache holds the seed, so coming back to it costs no request", () => {
    const cache = component.slice(component.indexOf("const bundleCache"), component.indexOf("const bundleRequests"));
    assert.match(cache, /seed/, "the opening question is fetched again the first time the student returns to it");
  });

  test("the mount does not show the seed a second time", () => {
    // A choice tapped while the page hydrates is handled in the same task as
    // the mount. A re-apply of the seed queued behind it - through the load
    // effect's cached branch or anywhere else - would put the seed's old
    // attempt back over the pick the student just made. shownIdRef starting
    // on the seed is what makes the load effect leave it alone.
    const shown = component.match(/const shownIdRef = useRef<string \| null>\(([^;]*)\);/);
    assert.ok(shown, "shownIdRef is gone");
    assert.match(shown[1], /seed\?\.question\.id/, "the load effect would re-apply the seed on mount");
    const effect = component.slice(component.indexOf("if (!currentId) return;"));
    assert.ok(
      effect.indexOf("shownIdRef.current === currentId") < effect.indexOf("loadBundle(currentId)"),
      "the load effect must check what is on screen before it loads"
    );
  });

  test("an answered question's community numbers still arrive on mount", () => {
    // showBundle asks for them for an answered multiple-choice question; the
    // seed skips showBundle, so the mount effect asks under the same rule and
    // the same on-screen guard.
    const at = component.indexOf("usedOpeningBundles.add(");
    const effect = component.slice(at, component.indexOf("}, [seed]);", at));
    assert.match(effect, /selectedChoice !== null && \w+\.questionType === "mcq"/);
    assert.match(effect, /(get|cached)CommunityStats\(/);
    assert.match(effect, /shownIdRef\.current === \w+\.id\) \{?\s*setCommunityStats\(/);
    assert.doesNotMatch(effect, /showBundle\(|setAttempt\(|setPendingChoice\(/, "the mount re-applies the seed");
  });
});

describe("the mock exam is never seeded this way", () => {
  // A mock module's answer keys never reach the client before it is finished.
  // The practice bundle carries correctAnswer, so it belongs to practice only.
  function walk(dir: string): string[] {
    return readdirSync(path.join(ROOT, dir)).flatMap((entry) => {
      const rel = `${dir}/${entry}`;
      return statSync(path.join(ROOT, rel)).isDirectory() ? walk(rel) : [rel];
    });
  }
  const sources = walk("src").filter((f) => /\.(ts|tsx)$/.test(f));

  test("only the practice pages render QuestionScreen", () => {
    const renderers = sources.filter((f) => /<QuestionScreen\b/.test(stripComments(read(f)))).sort();
    assert.deepEqual(renderers, [
      "src/app/app/materials/[book]/[chapter]/practice/page.tsx",
      "src/app/app/practice/page.tsx",
      "src/app/app/question-bank/[section]/practice/page.tsx",
    ]);
  });

  test("no mock file reads a practice bundle or passes a seed", () => {
    for (const f of sources.filter((s) => /\/mocks?\//.test(s))) {
      const src = stripComments(read(f));
      assert.doesNotMatch(src, /getQuestionBundle|initialBundle/, `${f} seeds a mock screen`);
    }
  });
});

describe("the run's answers are read in one round", () => {
  const body = fn(practiceLib, "getSessionAnsweredResults");

  test("the live-exam check and the attempts read run together", () => {
    // Both need only the ids. Awaited one after the other, they were a second
    // database round trip on every Start, resume and refresh.
    const all = promiseAllAround(body, "liveExamQuestionIds(");
    assert.match(all, /attemptQuery/);
    assert.doesNotMatch(body, /await liveExamQuestionIds\(/);
  });

  test("the containment and the user filter are exactly where they were", () => {
    assert.match(body, /\.eq\("user_id", userId\)/);
    assert.match(body, /!blocked\.has\(a\.question_id as string\)/);
    assert.ok(
      body.indexOf("!blocked.has(") < body.indexOf("return answered"),
      "a blocked question must be withheld before anything is returned"
    );
    assert.doesNotMatch(body, /assertNoneInLiveExam/, "a batch filters, it does not throw");
  });

  test("a use-server module still exports only async functions and types", () => {
    // One non-async export silently kills the whole module in Turbopack.
    for (const line of practiceLib.split("\n").filter((l) => l.startsWith("export "))) {
      assert.match(line, /^export (async function|type) /, `not allowed in a "use server" module: ${line}`);
    }
  });
});
