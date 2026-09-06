import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// The way back into work a student has already started, and the two places it
// was being thrown away.
//
// Measured on the live database on 2026-09-06: SEVENTEEN practice_sessions rows
// with status = 'active' sat abandoned mid-run, several of them minutes old.
// Every one of those students had exactly one obvious way back into practice -
// the big button on the home screen - and that button read "Continue Math"
// while pointing at a FRESH draw. A fresh draw is the one action that destroys
// an open run: createPracticeSession retires whatever was active in that
// section before inserting its own row, because
// practice_sessions_one_active_idx allows exactly one. So the button that
// promised to continue a run was the button that ended it, and the only URL
// that reopens a run is its own ?sid=, which a student who closed the tab no
// longer has.
//
// getActiveSession and ResumableRun were written for exactly this and then left
// with ZERO callers, which is what these tests are here to stop happening
// again.
//
// Page and client-component modules cannot be imported under the react-server
// condition (React has no createContext there, and every one of these pulls in
// a client component), and "use server" modules may export only async
// functions, so the rules below are asserted from source text with comments
// stripped - the house pattern; see tests/dashboard.test.ts and
// tests/practice-page.test.ts.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const dashboardPage = stripComments(read("src/app/app/page.tsx"));
const sectionPage = stripComments(read("src/app/app/question-bank/[section]/page.tsx"));
const practiceSession = stripComments(read("src/lib/practice-session.ts"));
const questionScreen = stripComments(read("src/components/practice/QuestionScreen.tsx"));
const support = stripComments(read("src/lib/support.ts"));
const activatePage = stripComments(read("src/app/app/vocabulary/activate/page.tsx"));

// The body of one named function, from its declaration to the next top-level
// `export` - enough to assert "this rule holds INSIDE this function" rather
// than "this string appears somewhere in the file".
function functionBody(src: string, name: string): string {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `expected ${name} to exist`);
  const rest = src.slice(start);
  const end = rest.indexOf("\nexport ");
  return end === -1 ? rest : rest.slice(0, end);
}

// Just the home screen's one big call-to-action, from the branch that fires
// when a run is open to the end of the block that renders it - so an assertion
// about "the button" cannot accidentally be satisfied (or broken) by the
// review banner or the section cards further down the page.
function ctaBlock(src: string): string {
  const start = src.indexOf("if (activeRun)");
  assert.notEqual(start, -1, "expected the home screen to branch on an open run");
  const end = src.indexOf("})()}", start);
  assert.notEqual(end, -1, "expected the call-to-action block to close");
  return src.slice(start, end);
}

describe("the resume link goes to the run, not to a new draw", () => {
  test("getActiveSession returns the URL that REOPENS a run", () => {
    const body = functionBody(practiceSession, "getActiveSession");
    // sid= is the whole difference. The practice route reads sid as "resume
    // this exact draw, position, clock and cross-outs"; a URL without one is
    // the fresh-start branch, which retires the run it was meant to continue.
    assert.match(body, /practice\?sid=/);
    // position is 1-based off current_index, and total is the run's own length,
    // so a label built from them names the question the run really reopens on.
    assert.match(body, /position:\s*currentIndex \+ 1/);
    assert.match(body, /total:\s*questionIds\.length/);
  });

  test("the home screen asks for the open run", () => {
    assert.match(dashboardPage, /getActiveSession\(/);
  });

  test("and its main button points at that run, naming the position", () => {
    // Everything the home screen renders when there IS an open run.
    const branch = ctaBlock(dashboardPage);
    const firstHref = branch.match(/href=\{([^}]+)\}/);
    assert.ok(firstHref, "expected the open-run branch to render a link");
    // The FIRST link in that branch is the primary one, and it must be the
    // run's own URL - not `/practice?len=25`, which draws a new set and ends
    // this one.
    assert.match(firstHref[1], /activeRun\.href/);
    // Truthful, not "Continue": a student is told which question they land on,
    // and both numbers come off the row.
    assert.match(branch, /\{activeRun\.position\}/);
    assert.match(branch, /\{activeRun\.total\}/);
  });

  test("a new set is still one tap away, and says what it costs", () => {
    const branch = ctaBlock(dashboardPage);
    assert.match(branch, /freshHref/, "the fresh draw must remain available as a secondary action");
    // CLAUDE.md #6: every interactive element is at least 44x44 CSS pixels.
    const links = branch.match(/className="[^"]*"/g) ?? [];
    const tapTargets = links.filter((c) => c.includes("rounded-[2px]") && c.includes("flex"));
    assert.ok(tapTargets.length >= 2, "expected both the resume and the new-set links");
    for (const cls of tapTargets) {
      assert.ok(cls.includes("min-h-11"), `a tap target must be 44px tall: ${cls}`);
    }
  });

  test("the section screen offers the same way back, above Start", () => {
    assert.match(sectionPage, /getActiveSession\(/);
    assert.match(sectionPage, /href=\{activeRun\.href\}/);
    assert.match(sectionPage, /\{activeRun\.position\}/);
    assert.match(sectionPage, /\{activeRun\.total\}/);
    // Above <FilterTree>, which is where Start lives - a way back offered
    // BELOW the button that ends the run is not a way back.
    assert.ok(
      sectionPage.indexOf("activeRun.href") < sectionPage.indexOf("<FilterTree"),
      "the resume link must render before the filter tree's Start bar"
    );
  });
});

describe("a replay of a finished run does not rewrite its Performance row", () => {
  // recordCheckpoint is keyed on the session id and UPDATES the row it finds,
  // so walking the same session through the same questions a second time
  // overwrote the honest record of the run the student actually sat. A replay
  // is practice: it records nothing, exactly as Saved and Mistakes practice
  // already do (they pass no session at all).
  test("Practice again marks the rest of this mount as a replay", () => {
    const body = functionBody(questionScreen, "handleRestart");
    // ...but only when the first finish really did write a row. A run whose
    // checkpoint write failed has nothing to protect, and the replay is
    // allowed to record the one the student is owed.
    assert.match(body, /replayingRef\.current = checkpointSaved === true/);
  });

  test("and a replay never reaches recordCheckpoint", () => {
    const calls = questionScreen.match(/recordCheckpoint\(/g) ?? [];
    assert.equal(calls.length, 1, "one call site, so one guard is enough to cover it");
    const advance = functionBody(questionScreen, "handleAdvance");
    const guard = advance.indexOf("replayingRef.current");
    const call = advance.indexOf("recordCheckpoint(");
    assert.notEqual(guard, -1, "handleAdvance must consult the replay flag");
    assert.ok(guard < call, "the replay flag must be checked before the checkpoint is written");
  });
});

describe("the practice route stops paying for labels it has nothing to label", () => {
  // The answers read stays unconditional and still spans the WHOLE run - a
  // student who paged back to question 1 near the end of a 25-question set has
  // answered plenty, and seeding the summary from a prefix is what made two
  // screens disagree about one run. Only the skills lookup is deferred.
  test("the whole run's answers are still read, scoped to this run", () => {
    const body = functionBody(practiceSession, "getSessionAnsweredResults");
    assert.match(body, /\.in\("question_id", questionIds\)/);
    assert.match(body, /gte\("answered_at", startedAt\)/);
  });

  test("but a run with no answers yet makes no second query", () => {
    const body = functionBody(practiceSession, "getSessionAnsweredResults");
    const emptyReturn = body.indexOf("if (answered.length === 0) return [];");
    const skillRead = body.indexOf('.select("id, skill")');
    assert.notEqual(emptyReturn, -1, "an empty run must return before the skills lookup");
    assert.ok(emptyReturn < skillRead, "the skills lookup must come after the early return");
  });
});

describe("support: a staff reply does not reopen a thread staff just closed", () => {
  const reply = functionBody(support, "replyToThread");

  test("the student's reply still reopens - the thread screen promises it", () => {
    assert.match(reply, /if \(!isStaff\) threadPatch\.status = "open"/);
  });

  test("nothing sets the thread open unconditionally", () => {
    // The bug was one word in an update payload: `status: "open"` sitting
    // beside last_message_at, with no condition on it at all.
    assert.doesNotMatch(reply, /update\(\{[^}]*status:\s*"open"/);
  });
});

describe("support: the admin inbox is bounded and cannot silently lose threads", () => {
  const list = functionBody(support, "listAllThreads");

  test("the message scan stops instead of asking for the whole table", () => {
    // Supabase caps an unbounded select at 1,000 rows with no error, so the
    // old read showed an EMPTY preview for every thread whose newest message
    // fell outside that window.
    assert.match(list, /\.range\(from, from \+ PREVIEW_SCAN_PAGE - 1\)/);
    assert.match(list, /latest\.size < threads\.length/, "it must stop once every thread has a preview");
    assert.match(support, /const PREVIEW_SCAN_MAX_ROWS = \d+/, "and never scan past a hard ceiling");
  });

  test("the thread list itself is paged, because two screens depend on all of it", () => {
    // /app/admin/messages/[id] finds its thread inside this list and
    // /app/admin/messages counts it.
    assert.match(list, /fetchAllRows/);
  });
});

describe("support: the unread badge can actually clear", () => {
  test("marking a thread read is an action, and it revalidates the layout the badge lives in", () => {
    const body = functionBody(support, "markThreadReadByUser");
    // countUnreadForUser is read once, in the /app layout. Next's partial
    // rendering never re-runs that layout on a client navigation, and
    // revalidatePath cannot be called from inside a render - which is why
    // marking the rows read inside getThreadMessages left the number frozen.
    assert.match(body, /revalidatePath\("\/app", "layout"\)/);
    // Own-thread only (CLAUDE.md non-negotiable #3).
    assert.match(body, /thread\.user_id !== userId/);
    assert.match(body, /eq\("from_admin", true\)/);
  });
});

describe("the Activate empty state has a way out", () => {
  test("it links to the two screens it names", () => {
    const empty = activatePage.slice(activatePage.indexOf("Nothing due for practice"));
    assert.match(empty, /href="\/app\/vocabulary\/bank"/);
    assert.match(empty, /href="\/app\/vocabulary\/my-words"/);
  });

  test("and both links are real 44px tap targets", () => {
    const empty = activatePage.slice(activatePage.indexOf("Nothing due for practice"));
    const classes = empty.match(/className="[^"]*"/g) ?? [];
    const linkClasses = classes.filter((c) => c.includes("px-5"));
    assert.ok(linkClasses.length >= 2, "expected two links out of the empty state");
    for (const cls of linkClasses) {
      assert.ok(cls.includes("min-h-11"), `a tap target must be 44px tall: ${cls}`);
    }
  });
});
