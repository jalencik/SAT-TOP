import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildReview, rowsFor, type BuildReviewInput, type ReviewFilter } from "@/lib/mock-review-grade";

// THE MOCK REVIEW, TAP BY TAP.
//
// The owner: "it's not smooth enough when you're tapping the buttons". Three
// taps in the mock review were each a full server round trip that did not
// need to be one:
//
//   - Next on a reviewed question rebuilt the whole review on the server and
//     only started doing so when the finger landed.
//   - All / Incorrect / Omitted on Score details asked the server for the
//     same table again, with nothing on screen changing until it answered.
//   - Resume on the mocks list went through a server action whose only job
//     was to look up a session id the card already had.
//
// Pages and "use client" components cannot be imported under
// --conditions=react-server, so the wiring is read as source text. Where a
// rule lives in a small module-scope helper, the helper is lifted out of the
// file and RUN, the same trick tests/mobile-bottom-bar.test.ts uses - so what
// is pinned is what the code does, not how it is spelled.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const ONE = "src/app/app/mocks/[sessionId]/review/[n]/page.tsx";
const LIST = "src/app/app/mocks/[sessionId]/review/(table)/page.tsx";
const TABLES = "src/components/mock/ReviewQuestionTables.tsx";
const MOCKS = "src/app/app/mocks/page.tsx";

// A module-scope helper lifted out of a .tsx and made callable. It works while
// the helper keeps its type annotations in the signature and none in the body,
// takes no optional parameters, and closes over nothing at module scope - each
// helper lifted here says so where it is defined.
function liftFunction(file: string, name: string): (...args: unknown[]) => unknown {
  const src = read(file);
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} is gone from ${file}; the behavioural tests below cannot run`);
  const end = src.indexOf("\n}\n", start);
  assert.ok(end > start, `could not find the end of ${name}`);
  const declared = src.slice(start, end + 2);
  const params = declared
    .slice(declared.indexOf("(") + 1, declared.indexOf(")"))
    .split(",")
    .map((p) => p.split(":")[0].trim())
    .filter(Boolean);
  const body = declared.slice(declared.indexOf("{") + 1, declared.lastIndexOf("}"));
  return new Function(...params, body) as (...args: unknown[]) => unknown;
}

// Two modules of three questions, in the loader's own shapes: one right, one
// wrong, one left blank in each - and, in the second run below, one question
// withheld because it is also on a live exam.
function fixture(overrides: Partial<BuildReviewInput> = {}): BuildReviewInput {
  return {
    sessionModules: [
      { seq: 1, mock_module_id: "rw1", submitted_at: "2026-09-01T10:00:00Z", raw_score: 1, ended_by: "student" },
      { seq: 2, mock_module_id: "rw2", submitted_at: "2026-09-01T10:40:00Z", raw_score: 1, ended_by: "timeout" },
    ],
    moduleDefs: [
      { id: "rw1", section: "rw", module_no: 1, question_count: 3 },
      { id: "rw2", section: "rw", module_no: 2, question_count: 3 },
    ],
    moduleQuestions: [
      { mock_module_id: "rw1", position: 1, question_id: "a" },
      { mock_module_id: "rw1", position: 2, question_id: "b" },
      { mock_module_id: "rw1", position: 3, question_id: "c" },
      { mock_module_id: "rw2", position: 1, question_id: "d" },
      { mock_module_id: "rw2", position: 2, question_id: "e" },
      { mock_module_id: "rw2", position: 3, question_id: "f" },
    ],
    answers: [
      { question_id: "a", choice: "A", marked_for_review: false },
      { question_id: "b", choice: "B", marked_for_review: true },
      { question_id: "d", choice: "C", marked_for_review: false },
      { question_id: "e", choice: "A", marked_for_review: false },
    ],
    keys: ["a", "b", "c", "d", "e", "f"].map((id) => ({
      id,
      question_type: "mcq" as const,
      correct_answer: id === "e" ? "B" : id === "b" ? "D" : id === "d" ? "C" : "A",
      domain: "Craft and Structure",
      skill: "Words in Context",
      difficulty: "M",
    })),
    liveQuestionIds: new Set(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------

describe("Next is already loaded when it is pressed", () => {
  const links = () => [...stripComments(read(ONE)).matchAll(/<Link\b[\s\S]*?<\/Link>/g)].map((m) => m[0]);

  test("the Next link fetches the next question in full while this one is being read", () => {
    // On the default `auto`, a dynamic route prefetches only as far as its
    // loading.tsx, so every Next showed the skeleton and then waited on the
    // whole server read. A full prefetch has that read done before the tap.
    const next = links().find((l) => /next\.index/.test(l));
    assert.ok(next, "no Next link to the following question");
    assert.match(next, /\sprefetch(?:=\{true\})?[\s>]/, "Next waits for the server again after the tap");
  });

  test("Previous stays on the default, so a student pays for one question ahead, not two", () => {
    const prev = links().find((l) => /prev\.index/.test(l));
    assert.ok(prev, "no Previous link to the question before");
    assert.doesNotMatch(prev, /\bprefetch\b/, "Previous now spends a second full server render per question viewed");
  });
});

describe("Show: All / Incorrect / Omitted answers the tap on the phone", () => {
  test("the filter is the browser's: the server page no longer reads ?show=", () => {
    // Every row is already on the page. A server page that reads ?show= is a
    // page that re-renders - and re-reads the whole review - per chip.
    const page = stripComments(read(LIST));
    assert.doesNotMatch(page, /searchParams/, "the table page reads the filter again, so a chip is a server round trip again");
    assert.match(page, /<ReviewQuestionTables\b/, "the table page no longer renders the client tables");
  });

  test("a chip writes the address bar without asking the server for the page", () => {
    const src = stripComments(read(TABLES));
    assert.match(src, /^"use client";/m);
    assert.match(src, /history\.replaceState\(/, "the address bar no longer follows the chosen filter");
    assert.doesNotMatch(src, /useRouter|router\.(push|replace|refresh)/, "a router navigation is the round trip this removed");
    // The first value comes from the address bar itself, inside the browser,
    // so a Back that restores an older render can never show one filter
    // while the URL says another.
    assert.match(src, /useSearchParams\(/);
  });

  test("a chip is still a real link with a real href, and says which view is showing", () => {
    const src = stripComments(read(TABLES));
    const chip = src.match(/<a\b[\s\S]*?<\/a>/)?.[0];
    assert.ok(chip, "the chips are no longer anchors - middle-click and open-in-new-tab are lost, and a tap before hydration does nothing");
    assert.match(chip, /href=\{/);
    assert.match(chip, /aria-current=\{[^}]*"page"/);
    assert.match(chip, /preventDefault\(\)/);
    assert.match(chip, /min-h-11/, "a chip lost its 44px target");
    assert.match(chip, /\brounded-control\b/, "a chip has the corner of everything else a student presses");
  });

  test("a modified click is left to the browser", () => {
    const plainClick = liftFunction(TABLES, "plainClick");
    const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    assert.equal(plainClick(click), true);
    assert.equal(plainClick({ ...click, ctrlKey: true }), false, "ctrl-click must open a new tab, not filter");
    assert.equal(plainClick({ ...click, metaKey: true }), false);
    assert.equal(plainClick({ ...click, shiftKey: true }), false);
    assert.equal(plainClick({ ...click, altKey: true }), false);
    assert.equal(plainClick({ ...click, button: 1 }), false, "middle-click must open a new tab, not filter");
  });

  test("every link carries the chosen filter, and All is the bare address", () => {
    const filterHref = liftFunction(TABLES, "filterHref");
    assert.equal(filterHref("s1", "all", null), "/app/mocks/s1/review");
    assert.equal(filterHref("s1", "incorrect", null), "/app/mocks/s1/review?show=incorrect");
    assert.equal(filterHref("s1", "omitted", null), "/app/mocks/s1/review?show=omitted");
    // A Review link opened from "Incorrect" must step through mistakes only.
    assert.equal(filterHref("s1", "incorrect", 5), "/app/mocks/s1/review/5?show=incorrect");
    assert.equal(filterHref("s1", "all", 5), "/app/mocks/s1/review/5");
  });

  test("the table shows exactly the list the question page steps through", () => {
    // Open a question from "Incorrect" and Previous/Next walk rowsFor(...,
    // "incorrect") on the server. If the browser's filter chose a different
    // list, Next would land on a question the table never showed.
    const forTheTable = liftFunction(LIST, "forTheTable");
    const shownIn = liftFunction(TABLES, "shownIn");
    for (const live of [new Set<string>(), new Set(["b"])]) {
      const built = buildReview(fixture({ liveQuestionIds: live }));
      const modules = forTheTable(built.modules) as { rows: { index: number }[] }[];
      const slim = modules.flatMap((m) => m.rows);
      for (const filter of ["all", "incorrect", "omitted"] as ReviewFilter[]) {
        assert.deepEqual(
          (shownIn(slim, filter) as { index: number }[]).map((r) => r.index),
          rowsFor(built.rows, filter).map((r) => r.index),
          `the "${filter}" table and its Previous/Next disagree`
        );
      }
    }
  });

  test("the browser is handed only what the table prints", () => {
    // These rows become client props, so every field is shipped to the phone.
    // Domain, skill, difficulty and the question's own id are not printed in
    // the table - they wait for the question page.
    const forTheTable = liftFunction(LIST, "forTheTable");
    const built = buildReview(fixture({ liveQuestionIds: new Set(["b"]) }));
    const modules = forTheTable(built.modules) as Record<string, unknown>[];
    assert.equal(modules.length, 2);
    for (const m of modules) {
      assert.deepEqual(Object.keys(m).sort(), ["endedBy", "moduleNo", "questionCount", "rawScore", "rows", "section", "seq", "voided"]);
      for (const r of m.rows as Record<string, unknown>[]) {
        assert.deepEqual(Object.keys(r).sort(), ["correctAnswer", "index", "numberInModule", "verdict", "withheld", "yourAnswer"]);
      }
    }
    // A withheld row still carries no answer key into the browser.
    const withheld = modules.flatMap((m) => m.rows as Record<string, unknown>[]).find((r) => r.withheld);
    assert.ok(withheld);
    assert.equal(withheld.correctAnswer, null);
    assert.equal(withheld.verdict, null);
  });

  test("neither half of the table ships question HTML", () => {
    for (const file of [LIST, TABLES]) {
      assert.doesNotMatch(
        stripComments(read(file)),
        /stimulus_?[hH]tml|stem_?[hH]tml|rationale_?[hH]tml|dangerouslySetInnerHTML/,
        `${file} carries question HTML onto the table`
      );
    }
  });

  test("the student's answer is printed as text, and tables keep square corners", () => {
    const src = stripComments(read(TABLES));
    assert.doesNotMatch(src, /__html/);
    const table = src.match(/<table\b[^>]*>/)?.[0];
    assert.ok(table, "the per-module table is gone");
    assert.doesNotMatch(table, /rounded/, "CLAUDE.md sets radius 0 on tables");
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/, "raw hex instead of a design token");
  });
});

describe("Resume goes straight to the attempt it names", () => {
  test("an in-progress card links to its own session", () => {
    const resumeHref = liftFunction(MOCKS, "resumeHref");
    assert.equal(resumeHref({ sessionStatus: "in_progress", sessionId: "s1" }), "/app/mocks/s1");
    for (const sessionStatus of ["submitted", "expired", null]) {
      // Take again, Start over and Start exam really do create a session, so
      // they keep the server action.
      assert.equal(resumeHref({ sessionStatus, sessionId: sessionStatus ? "s1" : null }), null);
    }
    assert.equal(resumeHref({ sessionStatus: "in_progress", sessionId: null }), null);
  });

  test("the card renders that link, and the action only when there is no attempt to resume", () => {
    const src = stripComments(read(MOCKS));
    // Resume is a ResumeLink - a Next <Link> plus a useLinkStatus "Resuming…"
    // label, which has to live in a client component - and still a link, not
    // the server action.
    const branch = src.match(/\?\s*\(\s*(<ResumeLink\b[\s\S]*?\/>)\s*\)\s*:\s*\(\s*<form action=\{openMock\}/);
    assert.ok(branch, "Resume goes through the server action again: one POST and a server-side redirect before the exam even starts loading");
    const link = branch[1];
    assert.match(link, /href=\{resume\}/);
    assert.match(link, /ariaLabel=\{/, "a screen reader cannot tell which mock this Resume opens");
    // Every button of the card shares one set of classes, kept under a name.
    const look = link.match(/className=\{(\w+)\}/)?.[1];
    const classes = src.match(new RegExp(`const ${look} =\\s*"([^"]*)"`))?.[1] ?? "";
    const height = classes.match(/(?:^|\s)min-h-(\d+)(?:\s|$)/);
    assert.ok(height && Number(height[1]) >= 11, `the Resume link lost its 44px target: "${classes}"`);
    assert.match(classes, /(?:^|\s)rounded-(?:control|choice)(?:\s|$)/, "its corners are not the ones buttons have here");
    const comp = stripComments(read("src/components/mock/ResumeLink.tsx"));
    assert.match(comp, /<Link\b[^>]*href=\{href\}[^>]*aria-label=\{ariaLabel\}/, "ResumeLink must render a real link carrying the mock's name");
  });
});
