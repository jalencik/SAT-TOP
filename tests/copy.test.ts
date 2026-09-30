import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Copy that can go WRONG, pinned.
//
// Most copy is a matter of taste and does not belong in a test suite. These
// six do, because each one is a place where the words and the code can drift
// apart and the site ends up telling a student something that is false, or
// telling them the same thing two different ways in two places. A human
// reading one file can't see either failure; a test that reads both can.
//
// Client components and page modules cannot be imported under
// `node --conditions=react-server`, so these assert against SOURCE TEXT, the
// same way tests/seo.test.ts and tests/strike-policy.test.ts do.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

// Comments in this codebase quote old copy while explaining why it changed,
// so every assertion below runs against the source with comments removed -
// otherwise a comment saying "this used to say Coming soon" would fail the
// test that checks nothing says Coming soon.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("the landing page does not call shipped features Coming soon", () => {
  // Both of these ship. Desmos is src/components/practice/DesmosCalculator.tsx,
  // mounted by ExamScreen.tsx and QuestionScreen.tsx; adaptive Module 2 is the
  // variant routing in src/lib/mock-session.ts (hardModuleThreshold ->
  // "hard" | "easy"). The landing page carried "Coming soon" pills on both
  // while /app/mocks told a signed-in student the opposite in the same breath.
  test("Desmos really is in the codebase, so the pill would be a lie", () => {
    const exam = read("src/components/mock/ExamScreen.tsx");
    assert.match(exam, /<DesmosCalculator\b/);
  });

  test("adaptive Module 2 routing really is in the codebase", () => {
    const session = stripComments(read("src/lib/mock-session.ts"));
    assert.match(session, /hardModuleThreshold/);
    assert.match(session, /"hard"[\s\S]{0,40}"easy"/);
  });

  function mocksChecklist(): string {
    const src = stripComments(read("src/components/landing/Mocks.tsx"));
    return src.slice(src.indexOf("CHECKLIST"), src.indexOf("];", src.indexOf("CHECKLIST")));
  }

  test("neither shipped feature carries a Coming soon pill", () => {
    const checklist = mocksChecklist();
    for (const shipped of [/Desmos/, /Module 2 adapts/]) {
      const line = checklist.split("\n").find((l) => shipped.test(l));
      assert.ok(line, `no checklist line matching ${shipped}`);
      assert.match(line, /live:\s*true/);
    }
  });

  test("the two landing sections agree with each other about Desmos", () => {
    const features = stripComments(read("src/components/landing/Features.tsx"));
    const calculator = features.slice(features.indexOf('id: "calculator"'));
    // Features has always said the calculator is live. The bug was Mocks
    // saying the opposite two screens further down the same page.
    assert.match(calculator.slice(0, 400), /status:\s*"live"/);
    const mocks = stripComments(read("src/components/landing/Mocks.tsx"));
    assert.doesNotMatch(mocks, /Desmos[^\n]*live:\s*false/);
  });

  // The same section was wrong in the other direction too, which is the more
  // damaging kind: it promised things about a MOCK that only the question bank
  // does. A mock's answers land in mock_answers and stop there - mock-session
  // never writes question_attempts, which is the table the Mistakes board
  // reads - and there is no post-mock review screen, so no explanation opens
  // on a mock question after the exam.
  //
  // These two assertions are joined on purpose: if a later change DOES feed
  // mock answers into question_attempts, the first fails and tells whoever
  // made it that the landing copy is now allowed to say so.
  test("mock answers still do not reach the Mistakes board", () => {
    const session = read("src/lib/mock-session.ts");
    assert.doesNotMatch(session, /question_attempts/);
  });

  test("so the mocks section does not promise the Mistakes board", () => {
    const mocks = stripComments(read("src/components/landing/Mocks.tsx"));
    assert.doesNotMatch(mocks, /Mistakes board/i);
  });

  test("and promises explanations on every mock question only while the review delivers them", () => {
    const checklist = mocksChecklist();
    const explanation = checklist.split("\n").find((l) => /official explanation/i.test(l));
    assert.ok(explanation, "expected the checklist to address explanations at all");
    // This used to pin live:false, because there was no post-mock review and
    // ExamScreen's "complete" branch told the student so. The review now
    // exists, and the flag is allowed to say so ONLY while it does: the route
    // must be there, and the question page must render the official rationale.
    // Delete either and this fails, telling whoever did it to put the Coming
    // soon pill back.
    const reviewDir = path.join(ROOT, "src/app/app/mocks/[sessionId]/review");
    const deliversIt =
      existsSync(path.join(reviewDir, "(table)", "page.tsx")) &&
      existsSync(path.join(reviewDir, "[n]", "page.tsx")) &&
      /rationaleHtml/.test(read("src/app/app/mocks/[sessionId]/review/[n]/page.tsx"));
    if (deliversIt) assert.match(explanation, /live:\s*true/);
    else assert.match(explanation, /live:\s*false/);
  });
});

describe("the results screen never shows a student a database enum", () => {
  // "Reading and Writing - Module 2 (easy)" told a student, in the app's own
  // voice, that the exam had decided they were the easy case. `variant` is a
  // column value ('base' | 'easy' | 'hard'), not copy.
  test("the module breakdown does not print m.variant", () => {
    const src = stripComments(read("src/components/mock/ExamResults.tsx"));
    assert.doesNotMatch(src, /\{\s*m\.variant\s*\}/);
  });
});

describe("public pages count the question bank rather than quoting it", () => {
  // src/lib/sat-topics.ts and src/lib/site-content.ts both read the real count
  // and drop the figure entirely when the database cannot be reached, because
  // a number typed into a page is a checkable claim that rots (CLAUDE.md:
  // never hardcode statistics in the UI). The exam-dates page was the one
  // public page still quoting 3,287 from memory.
  test("the Uzbek exam-dates page reads the count live", () => {
    const src = read("src/app/sat-imtihon-sanalari/page.tsx");
    assert.match(src, /getQuestionCount/);
    assert.doesNotMatch(stripComments(src), /3[\s,. ]*(&nbsp;|&#160;)?\s*287/);
  });
});

describe("the sign-up toast speaks in the app's voice", () => {
  test("no exclamation mark, no 'our platform'", () => {
    const src = stripComments(read("src/components/app/AuthToast.tsx"));
    const messages = src.slice(src.indexOf("const MESSAGES"), src.indexOf("} as const"));
    assert.doesNotMatch(messages, /!/);
    assert.doesNotMatch(messages, /our platform/i);
  });
});

describe("one destination, one name", () => {
  // A student who uses the app on a laptop and a phone sees the same places
  // through two different navigations. When the two disagree - "Practice" on
  // the phone, "Question Bank" on the sidebar, for the same route - they read
  // as two different features.
  const ITEM = /\{\s*label:\s*"([^"]+)",\s*href:\s*"([^"]+)"/g;

  function navLabels(file: string): Map<string, string> {
    const src = stripComments(read(file));
    const out = new Map<string, string>();
    for (const [, label, href] of src.matchAll(ITEM)) out.set(href, label);
    return out;
  }

  // Divergences that can only be closed in src/components/app/Sidebar.tsx,
  // which the change that added this test did not own. Both are the SIDEBAR's
  // to fix: every other sidebar entry spells its destination out in full
  // ("Question Bank", "Past Papers", "Available Courses"), so "Vocab" is the
  // outlier, and the vocabulary shell's own nav is labelled "Vocabulary
  // sections". Delete the entry once the sidebar says "Vocabulary".
  const PENDING_ON_SIDEBAR = new Set(["/app/vocabulary"]);

  test("every route both navigations offer is called the same thing in both", () => {
    const sidebar = navLabels("src/components/app/Sidebar.tsx");
    const phone = navLabels("src/components/app/MobileBottomBar.tsx");
    const shared = [...phone.keys()].filter((href) => sidebar.has(href));

    // Guards the parser itself: if either file stops using the
    // `{ label, href }` shape this test would silently pass on nothing.
    assert.ok(shared.length >= 8, `expected the two navs to share routes, found ${shared.length}`);

    const mismatched = shared
      .filter((href) => !PENDING_ON_SIDEBAR.has(href))
      .filter((href) => sidebar.get(href) !== phone.get(href))
      .map((href) => `${href}: sidebar "${sidebar.get(href)}" vs phone "${phone.get(href)}"`);
    assert.deepEqual(mismatched, []);
  });
});

describe("one dialect", () => {
  // The product is British-leaning by a wide margin (colour: 119 occurrences
  // to color's 3; -ise verbs 20 to -ize's 11), so "practise"/"practising" are
  // the house forms. "practice" as a NOUN is identical in both dialects and is
  // not what this checks - only the verb spellings differ.
  //
  // Scoped to the files the change that added this test owned. The known
  // remaining American verb forms elsewhere are listed in that change's
  // report; widen this list as they are fixed rather than loosening it.
  const OWNED = [
    "src/components/landing/Mocks.tsx",
    "src/components/landing/Features.tsx",
    "src/components/mock/ExamResults.tsx",
    "src/app/app/mocks/page.tsx",
    "src/components/app/MobileBottomBar.tsx",
    "src/components/practice/AiExplainPanel.tsx",
    "src/components/app/AuthToast.tsx",
  ];

  for (const file of OWNED) {
    test(`${file} uses practise/practising, not practicing/practiced`, () => {
      assert.doesNotMatch(read(file), /\bpracticing\b|\bpracticed\b/i);
    });
  }
});

// A SHARED ROOM CANNOT BE RENDERED IN TWO TIMEZONES.
//
// CommunityChat and the support thread are client components that are ALSO
// server-rendered, so the Netlify function writes the first HTML in UTC and
// the phone re-renders it in Tashkent five hours later. The clock text differs
// on every row; worse, day grouping comes off the same dates, so a message
// posted between 00:00 and 05:00 Tashkent sits on the previous UTC day and the
// two trees disagree about how many separator rows exist. React resolves a
// structural mismatch by discarding the server HTML and rebuilding the tree -
// a hundred-message room rebuilt on load, on a cheap Android phone.
describe("shared rooms format time in one timezone", () => {
  const chat = readFileSync(
    path.join(ROOT, "src/components/community/CommunityChat.tsx"),
    "utf8",
  );
  const thread = readFileSync(
    path.join(ROOT, "src/components/support/MessageThread.tsx"),
    "utf8",
  );

  test("the chat clock and day grouping are pinned", () => {
    assert.match(chat, /formatTashkentClock|tashkentDayKey/, "the chat still formats in the ambient timezone");
    assert.doesNotMatch(
      chat,
      /new Date\(iso\)\.toLocaleTimeString\("en-US", \{ hour: "numeric", minute: "2-digit" \}\)/,
      "the unpinned clock formatter is back",
    );
    assert.doesNotMatch(
      chat,
      /new Date\(a\)\.toDateString\(\) === new Date\(b\)\.toDateString\(\)/,
      "day grouping is back on the ambient timezone, which is a structural mismatch",
    );
  });

  test("the support thread is pinned too", () => {
    assert.match(thread, /formatTashkentDateTime/, "the support thread still formats in the ambient timezone");
  });
});

// ---------------------------------------------------------------------------
// THE PAST-PAPER DISCLOSURE HAS TO SURVIVE PAPER MODE.
//
// SAT-TOP-BUILD-SPEC-v2.md section D requires this exact line to be visible
// before a student starts, on every past-paper screen: these are 2017-2020
// PAPER sittings, and their timing and passage length are not the digital exam
// the student is actually preparing for.
//
// The section screen rendered it above <PastPaperRunner>, and the runner
// enters paper mode ON MOUNT - `fixed inset-0 z-50`, deliberately, because
// hiding the app shell is what makes the screen feel like a printed test. It
// hid the disclosure with it, and the paper's only heading beside it. A
// student went straight from the catalogue into a full-screen paper with
// nothing on the screen saying which paper it was or that its format differs
// from the exam they will sit.
//
// Both therefore live INSIDE the runner, on the surface that goes fullscreen,
// so paper mode cannot cover them.

describe("a student sitting a past paper can see what they are sitting", () => {
  const runner = read("src/components/practice/PastPaperRunner.tsx");
  const sectionPage = read("src/app/app/past-papers/[sectionId]/page.tsx");
  const DISCLOSURE = "The section";

  test("the disclosure is rendered by the runner, not behind it", () => {
    assert.ok(
      runner.includes("Paper SAT, 2017\u20132020 format."),
      "the runner must carry the disclosure itself"
    );
  });

  test("the disclosure sits inside the surface that goes fullscreen", () => {
    // Paper mode is `fixed inset-0` applied to the containerRef element.
    // Anything rendered before that element opens is underneath it.
    const container = runner.indexOf("ref={containerRef}");
    const banner = runner.indexOf("Paper SAT, 2017\u20132020 format.");
    assert.ok(container > -1, "containerRef element not found");
    assert.ok(banner > container, "the disclosure is outside the fullscreen surface");
    assert.ok(runner.indexOf(DISCLOSURE, banner) > banner, "the disclosure is truncated");
  });

  test("the paper's heading is inside it too", () => {
    const container = runner.indexOf("ref={containerRef}");
    const heading = runner.indexOf("{sectionLabel}");
    assert.ok(heading > container, "the section heading is outside the fullscreen surface");
  });

  test("the section page does not render a second copy behind the runner", () => {
    // Two copies drift. The page had the only copy and it was unreachable;
    // the runner now has the only copy and it is not.
    assert.ok(
      !sectionPage.includes("Paper SAT, 2017\u20132020 format."),
      "the disclosure must live in exactly one place"
    );
  });

  test("the catalogue keeps its own copy, which nothing covers", () => {
    // "on every past-paper screen" - the list screen has no paper mode, so its
    // banner is fine where it is, and it is what a student sees first.
    const listPage = read("src/app/app/past-papers/page.tsx");
    assert.ok(listPage.includes("Paper SAT, 2017\u20132020 format."));
  });
});
