import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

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
      /<OfficialExplanation\b/.test(stripComments(read("src/app/app/mocks/[sessionId]/review/[n]/page.tsx")));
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
  // outlier, and the vocabulary shell's own nav is labeled "Vocabulary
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
  // THE SITE IS WRITTEN IN AMERICAN ENGLISH, the English of the exam itself:
  // "practice" as a verb too, "color", "gray", "favorite", "-ize". A student
  // who learns a spelling here meets it again in a Writing question.
  //
  // Only words a person can read on a page are checked: the text between tags,
  // and quoted text that is a sentence or begins with a capital. Names in the
  // code, comments, column names, attributes and what goes to the server's log are not
  // copy.
  const IZE =
    "author|organ|recogn|real|memor|summar|optim|custom|personal|apolog|priorit|minim|maxim|emphas|final|normal|" +
    "initial|capital|synchron|categor|general|special|util|standard|serial|visual|central|critic|familiar|penal|" +
    "modern|popular|stabil|symbol|random|anonym|equal|local|character|digital|formal|legal|public|social|token";
  const BRITISH = new RegExp(
    "\\b(?:" +
      [
        "practis(?:e|es|ed|ing|er|ers)",
        "(?:dis)?colour\\w*",
        "grey(?:s|ed|ish)?",
        "favour\\w*",
        "(?:behaviour|honour|neighbour|labour|flavour|humour|rumour)\\w*",
        "centre[ds]?|centring|metres?|litres?|theatres?",
        "(?:travell|cancell|modell|labell|signall|fuell)(?:ed|ing|er|ers)",
        "catalogues?|programmes?|licences?|defence|offence|cheques?",
        "learnt|spelt|whilst|amongst|maths|fulfil|enrol|enrolments?|skilful(?:ly)?|judgements?|ageing",
        "(?:anal|paral|catal)ys(?:e|es|ed|ing)",
        `(?:${IZE})is(?:e|es|ed|er|ers|ing|ation|ations)`,
      ].join("|") +
      ")\\b",
    "gi",
  );

  type Found = { word: string; line: number };

  function britishWordsIn(source: string, tsx: boolean): Found[] {
    const file = ts.createSourceFile(
      tsx ? "page.tsx" : "page.ts",
      source,
      ts.ScriptTarget.Latest,
      true,
      tsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const found: Found[] = [];
    const isCopy = (text: string) =>
      // "id, note, colour" is a list of columns.
      !/^\w+(?:,\s*\w+)+$/.test(text.trim()) && (/\S\s+\S/.test(text) || /^[A-Z]/.test(text.trim()));
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && /^console\./.test(node.expression.getText(file))) return;
      const isText = ts.isJsxText(node);
      const isQuoted =
        ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
      if (isText || (isQuoted && isCopy(node.text))) {
        for (const [word] of node.text.matchAll(BRITISH)) {
          const at = source.indexOf(word, isText ? node.pos : node.getStart(file));
          found.push({ word, line: file.getLineAndCharacterOfPosition(at).line + 1 });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    return found;
  }

  test("the reader finds a British word in copy, and only in copy", () => {
    // Guards the guard: a reader that found nothing would pass on any page.
    const sample = [
      "// Practise the colour.",
      'const COLUMNS = "id, note, colour";',
      'console.error("[notes] refused an unknown colour");',
      'const label = "Practise";',
      "const line = `${n} questions to practise now`;",
      'export const Page = () => <p data-colour="grey" title="Your favourite set">',
      "  Start practising",
      "</p>;",
    ].join("\n");
    assert.deepEqual(britishWordsIn(sample, true), [
      { word: "Practise", line: 4 },
      { word: "practise", line: 5 },
      { word: "favourite", line: 6 },
      { word: "practising", line: 7 },
    ]);
  });

  test("nothing on the site is spelled the British way", () => {
    const files = (readdirSync(path.join(ROOT, "src"), { recursive: true }) as string[])
      .map((f) => `src/${f.replaceAll("\\", "/")}`)
      .filter((f) => /\.tsx?$/.test(f));
    assert.ok(files.length > 200, `expected the whole of src, found ${files.length} files`);
    const wrong = files.flatMap((f) => {
      const source = read(f);
      if (source.search(BRITISH) === -1) return [];
      return britishWordsIn(source, f.endsWith("x")).map(({ word, line }) => `${f}:${line} ${word}`);
    });
    assert.deepEqual(wrong, []);
  });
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
// student went straight from the catalog into a full-screen paper with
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
    // The runner hands it to the page of the paper, which has to draw it.
    assert.ok(runner.lastIndexOf("intro={", banner) > runner.lastIndexOf("<PaperSectionView", banner));
    assert.match(stripComments(read("src/components/practice/PaperSectionView.tsx")), /\{intro\}/);
  });

  test("the paper's heading is inside it too", () => {
    const container = runner.indexOf("ref={containerRef}");
    const heading = runner.search(/<h1\b[^>]*>(?:(?!<\/h1>)[\s\S])*\{paperTitle\}/);
    assert.ok(heading > container, "the paper's name is outside the fullscreen surface");
    // The printed name of the sitting ("January 2017 USA"), as the catalog has it.
    assert.match(stripComments(sectionPage), /<PastPaperRunner\b[\s\S]*?paperTitle=\{section\.paper\.title\}/);
  });

  test("the section page does not render a second copy behind the runner", () => {
    // Two copies drift. The page had the only copy and it was unreachable;
    // the runner now has the only copy and it is not.
    assert.ok(
      !sectionPage.includes("Paper SAT, 2017\u20132020 format."),
      "the disclosure must live in exactly one place"
    );
  });

  test("the catalog keeps its own copy, which nothing covers", () => {
    // "on every past-paper screen" - the list screen has no paper mode, so its
    // banner is fine where it is, and it is what a student sees first.
    const listPage = read("src/app/app/past-papers/page.tsx");
    assert.ok(listPage.includes("Paper SAT, 2017\u20132020 format."));
  });
});
