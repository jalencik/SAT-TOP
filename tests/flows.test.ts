import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as aiLimits from "../src/lib/ai-explain-limits";
import * as aiSwitch from "../src/lib/ai-switch";
import * as practiceFilters from "../src/lib/practice-filters";
import { makeT } from "../src/lib/i18n/translate";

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
// functions, so most rules below are asserted from source text with comments
// stripped - the house pattern; see tests/dashboard.test.ts and
// tests/practice-page.test.ts. What a student SEES on Home and on Activate is
// not read but run: see appFile below.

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

// A page is transpiled and run WHOLE, with its imports faked, and what it draws
// is read back (as in tests/counts-and-buttons.test.ts).
type Props = Record<string, unknown>;
type Drawn = { tag: string; props: Props; inside: Piece[] };
type Piece = Drawn | string;
const jsx = (type: unknown, props: Props) => ({ type, props });
const nothing = () => null;

function appFile(file: string, fakes: Props): Props {
  const js = ts.transpileModule(read(file), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const imports: Props = {
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "next/link": { __esModule: true, default: "a" },
    ...fakes,
  };
  const exported: Props = {};
  const start = vm.runInThisContext(`(function (exports, require) {\n${js}\n})`, { filename: file }) as (
    exported: Props,
    load: (name: string) => unknown
  ) => void;
  start(exported, (name) => {
    assert.ok(name in imports, `${file} imports ${name}, and this test has no stand-in for it`);
    return imports[name];
  });
  return exported;
}

async function draw(node: unknown): Promise<Piece[]> {
  const it = await node;
  if (it === null || it === undefined || typeof it === "boolean") return [];
  if (typeof it === "string" || typeof it === "number") return [String(it)];
  if (Array.isArray(it)) {
    const pieces: Piece[] = [];
    for (const child of it) pieces.push(...(await draw(child)));
    return pieces;
  }
  const { type, props } = it as { type: unknown; props: Props };
  if (typeof type === "function") return draw(type(props));
  return [{ tag: String(type), props, inside: await draw(props.children) }];
}

const text = (pieces: Piece[]): string => pieces.map((p) => (typeof p === "string" ? p : text(p.inside))).join("");
const links = (pieces: Piece[]): Drawn[] =>
  pieces.flatMap((p) => (typeof p === "string" ? [] : p.tag === "a" ? [p] : links(p.inside)));
const classOf = ({ props }: Drawn) => String(props.className ?? "");

// The least height a control has at any width, in px: Tailwind's 11 is 44.
function leastHeight(control: Drawn): number {
  let phone = 0;
  const wider: number[] = [];
  for (const token of classOf(control).split(/\s+/)) {
    const size = token.match(/^(.+:)?(?:min-)?h-(?:([\d.]+)|\[([\d.]+)(rem|px)\])$/);
    if (!size) continue;
    const px = size[2] ? Number(size[2]) * 4 : Number(size[3]) * (size[4] === "rem" ? 16 : 1);
    if (size[1]) wider.push(px);
    else phone = Math.max(phone, px);
  }
  return Math.min(phone, ...wider);
}

// Home draws its button twice, beside the mountain for a computer and under it
// for a phone, and CSS hides one of them. This is the screen as one width shows
// it, so a rule about "the button" has to hold on both.
const HIDDEN = { phone: /(?:^|\s)hidden(?:\s|$)/, computer: /:hidden(?:\s|$)/ };
const WIDTHS = ["phone", "computer"] as const;
const seenOn = (width: (typeof WIDTHS)[number], pieces: Piece[]): Piece[] =>
  pieces
    .filter((p) => typeof p === "string" || !HIDDEN[width].test(classOf(p)))
    .map((p) => (typeof p === "string" ? p : { ...p, inside: seenOn(width, p.inside) }));

type Section = "math" | "rw";
type Run = { id: string; href: string; position: number; total: number };
const openRun = (section: Section, position: number, total: number): Run => ({
  id: `run-${section}`,
  href: `/app/question-bank/${section}/practice?sid=run-${section}`,
  position,
  total,
});

// Home for a student who last answered in this section and has these runs open.
async function home(resumeSection: Section | null, runs: Partial<Record<Section, Run>>): Promise<Piece[]> {
  const icons = { BookIcon: nothing, ChevronRightIcon: nothing, MountainIcon: nothing };
  const sectionTile = appFile("src/components/climb/SectionTile.tsx", { "@/components/app/icons": icons });
  const climbDayModule = appFile("src/lib/climb-day.ts", {});
  const { default: Home } = appFile("src/app/app/page.tsx", {
    "@/lib/profile": {
      syncCurrentProfile: async () => ({ name: "Aziza K", email: null, examDate: null, targetScore: null }),
      listExamDates: async () => [],
    },
    "@/lib/dashboard": {
      getDashboardStats: async () => ({
        resumeSection,
        sections: [
          { section: "math", solved: 40, total: 1697 },
          { section: "rw", solved: 60, total: 1590 },
        ],
        streakDays: 2,
        practicedToday: true,
        last7Days: [],
        mistakeCount: 9,
        savedCount: 4,
        accuracyPercent: 71,
      }),
    },
    "@/lib/practice-session": { getActiveSession: async (section: Section) => runs[section] ?? null },
    "@/lib/practice-filters": practiceFilters,
    "@/lib/exam-date": { daysUntil: () => 40 },
    "@/components/app/ExamCountdown": { ExamCountdown: nothing },
    "@/components/app/StreakCard": { StreakPeaks: nothing, streakTitle: () => "2 days in a row", streakWarning: nothing },
    "@/components/app/TargetScoreCard": { TargetScoreCard: nothing },
    "@/components/app/icons": icons,
    "@/components/app/AuthToast": { DashboardNotice: nothing },
    "@/components/climb/SectionTile": sectionTile,
    // The owner's "My climb" card (January 2027): run whole, with the drawing
    // itself left out, so its button is read like the rest of the page.
    "@/components/climb/ClimbHomeCard": appFile("src/components/climb/ClimbHomeCard.tsx", {
      "@/components/climb/ClimbBanner": { ClimbBanner: nothing },
      "@/components/climb/ClimbScene": { heightOfDay: () => 0.5, stageOfDay: () => "ridge" },
      "@/components/landing/MountainMark": { BrandSquare: nothing },
      "@/lib/climb-day": climbDayModule,
    }),
    "@/lib/climb-day": climbDayModule,
    "@/lib/next-step": appFile("src/lib/next-step.ts", { "@/components/climb/SectionTile": sectionTile }),
    // The English lines, as an English-speaking student sees them.
    "@/lib/i18n/server": { getT: async () => makeT("en"), getLocale: async () => "en" },
    // The Pro row (January 2027) reads its own data; it has no part in these flows.
    "@/components/pro/ProHomeCards": { ProHomeCards: nothing },
  });
  return draw(jsx(Home, { searchParams: Promise.resolve({}) }));
}

// Every way into practice on it, top to bottom. The section tiles are not among
// them: they open a section, not a set.
const waysIn = (screen: Piece[]) => links(screen).filter((link) => String(link.props.href).includes("/practice?"));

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

  test("and its main button points at that run, naming the position", async () => {
    for (const [section, run] of [
      ["math", openRun("math", 12, 25)],
      ["rw", openRun("rw", 3, 10)],
    ] as const) {
      const screen = await home(section, { [section]: run });
      for (const width of WIDTHS) {
        // The FIRST way in is the main button, and it must be the run's own URL
        // - not `/practice?len=25`, which draws a new set and ends this one.
        const [main] = waysIn(seenOn(width, screen));
        assert.ok(main, `no way back into practice on a ${width}`);
        assert.equal(main.props.href, run.href, `on a ${width} the main button leaves the open run behind`);
        // Truthful, not "Continue": a student is told which question they land
        // on, and both numbers come off the row.
        assert.match(text([main]), new RegExp(`\\b${run.position} of ${run.total}(?!\\d)`));
        // CLAUDE.md #6: every interactive element is at least 44x44 CSS pixels.
        assert.ok(leastHeight(main) >= 44, `on a ${width} the main button is ${leastHeight(main)}px tall`);
      }
    }
  });

  test("a new set is still one tap away, and says what it costs", async () => {
    const screen = await home("math", { math: openRun("math", 12, 25) });
    for (const width of WIDTHS) {
      const [, fresh, ...more] = waysIn(seenOn(width, screen));
      assert.ok(fresh, `on a ${width} the fresh draw is gone, and it must remain available as a second choice`);
      assert.equal(more.length, 0);
      const url = new URL(String(fresh.props.href), "https://satop.uz");
      assert.equal(url.pathname, "/app/question-bank/math/practice");
      assert.equal(url.searchParams.has("sid"), false, "the second way in is not a new set");
      assert.match(text([fresh]), /ends this one/, "a student is not told that a new set ends the one they left open");
      assert.ok(leastHeight(fresh) >= 44, `on a ${width} the second link is ${leastHeight(fresh)}px tall`);
    }
  });

  test("with nothing open there is one button, and it does not promise a run to go back to", async () => {
    // A run left open in the OTHER section is that section's own to offer: here
    // it would be the wrong subject under a button that names this one.
    for (const [section, runs] of [
      [null, {}],
      ["math", {}],
      ["math", { rw: openRun("rw", 3, 10) }],
    ] as const) {
      const screen = await home(section, runs);
      for (const width of WIDTHS) {
        const ways = waysIn(seenOn(width, screen));
        assert.equal(ways.length, 1);
        assert.doesNotMatch(String(ways[0].props.href), /sid=/);
        assert.doesNotMatch(text(ways), /Resume|question \d/);
      }
    }
  });

  test("the section screen offers the same way back, above Start", () => {
    assert.match(sectionPage, /getActiveSession\(/);
    // Drawn by ActiveRunCard, which reads the run again when the page is shown.
    const card = readFileSync(path.join(__dirname, "..", "src/components/practice/ActiveRunCard.tsx"), "utf8");
    assert.match(card, /href=\{run\.href\}/);
    // Both numbers go into the one translated line, off the row.
    assert.match(card, /position: run\.position\b/);
    assert.match(card, /total: run\.total\b/);
    // Above <FilterTree>, which is where Start lives - a way back offered
    // BELOW the button that ends the run is not a way back.
    assert.ok(
      sectionPage.indexOf("<ActiveRunCard") < sectionPage.indexOf("<FilterTree"),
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

// A REPLY THAT DID NOT REOPEN THE CONVERSATION WAS STILL "SENT" (2026-12-23).
// The message was stored, then the conversation row was updated with the
// result thrown away. When that second write failed, the student saw their
// message under "This conversation is closed", and staff never saw it as new.
// Now the update is checked and tried once more; if it still fails, the
// message is taken back and the student is told it did not go, so pressing
// Send again neither loses it nor posts it twice.
describe("support: a reply always reopens the conversation, or it is not reported as sent", () => {
  const reply = functionBody(support, "replyToThread");

  test("the conversation update keeps its result and is tried a second time", () => {
    assert.match(reply, /const patch = \(\) => supabase\.from\("support_threads"\)\.update\(threadPatch\)\.eq\("id", threadId\)/);
    assert.match(reply, /let \{ error: patchErr \} = await patch\(\);\s*if \(patchErr\) \(\{ error: patchErr \} = await patch\(\)\);/);
    assert.doesNotMatch(reply, /\n\s*await supabase\.from\("support_threads"\)\.update\(/, "no update whose result is dropped");
  });

  test("when it still fails, the stored message is taken back and the reply is not called sent", () => {
    const failed = reply.slice(reply.indexOf("if (patchErr) {"));
    assert.ok(reply.indexOf("if (patchErr) {") > 0);
    assert.match(failed, /from\("support_messages"\)\.delete\(\)\.eq\("id", sent\.id\)\.eq\("author_id", userId\)/);
    assert.ok(failed.indexOf("ok: false") < failed.indexOf("ok: true"), "the failure returns before the success");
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

// A FAILED READ IS AN ERROR, NEVER AN EMPTY CONVERSATION (2026-12-23).
// getThreadMessages read the viewer's role and the thread without looking at
// either error. A failed role read made a staff member a "student", a failed
// thread read looked like "no such thread", and both returned an empty list:
// staff saw a conversation with no messages, and the page then marked it read,
// so a student's message could go unanswered. Thrown, the page shows the error
// screen with "Try again" instead, before anything is marked read.
describe("support: a failed read of a conversation is an error, not an empty list", () => {
  for (const name of ["getThreadMessages", "markThreadReadByUser"]) {
    test(`${name} throws when the thread cannot be read`, () => {
      const body = functionBody(support, name);
      const read = body.match(/const \{ data: thread, error: (\w+) \} = await supabase\s*\.from\("support_threads"\)/);
      assert.ok(read, "the thread read must keep its error");
      assert.match(body, new RegExp(`if \\(${read[1]}\\) throw ${read[1]}`));
    });
  }

  test("getThreadMessages throws when the viewer's role cannot be read", () => {
    const body = functionBody(support, "getThreadMessages");
    const read = body.match(/const \{ data: profile, error: (\w+) \} = await supabase\.from\("profiles"\)\.select\("role"\)/);
    assert.ok(read, "the role read must keep its error, or staff become a student for one page");
    assert.match(body, new RegExp(`if \\(${read[1]}\\) throw ${read[1]}`));
  });

  test("the staff page marks a thread read only after its messages were read", () => {
    const page = read("src/app/app/admin/messages/[id]/page.tsx");
    assert.ok(page.indexOf("getThreadMessages(id)") < page.indexOf("markThreadReadByStaff(id)"));
    assert.match(read("src/app/app/error.tsx"), /Try again/);
  });
});

describe("the Activate empty state has a way out", () => {
  const SESSION = "the cards that are due";
  async function activate(due: unknown[]): Promise<Piece[]> {
    const { default: Page } = appFile("src/app/app/vocabulary/activate/page.tsx", {
      "@/lib/ai-explain-limits": aiLimits,
      "@/lib/ai-switch": aiSwitch,
      "@/lib/vocabulary": { getPracticeQueue: async () => due },
      "@/components/vocabulary/ActivateSession": { ActivateSession: () => SESSION },
      // The English lines, as an English-speaking student sees them.
      "@/lib/i18n/server": { getT: async () => makeT("en") },
    });
    return draw(jsx(Page, {}));
  }

  test("it links to the two screens it names", async () => {
    const empty = await activate([]);
    assert.match(text(empty), /Nothing due/);
    assert.match(text(empty), /Word bank/);
    assert.deepEqual(
      links(empty).map((link) => link.props.href),
      ["/app/vocabulary/bank", "/app/vocabulary/my-words"]
    );
  });

  test("and both links are real 44px tap targets", async () => {
    for (const link of links(await activate([]))) {
      assert.ok(leastHeight(link) >= 44, `"${text([link])}" is ${leastHeight(link)}px tall`);
    }
  });

  test("and a word that is due is practiced, not talked about", async () => {
    const screen = text(await activate([{ id: "word-1" }]));
    assert.ok(screen.includes(SESSION));
    assert.doesNotMatch(screen, /Nothing due/);
  });
});

// P10 + D12: a failed read of the open set looked like "there is none", and
// Home's main button then ended that set; a failed close of the old set
// handed the old one back as if it were new.
describe("a failed read or close of the open set never ends or swaps it silently", () => {
  const session = readFileSync(path.join(__dirname, "..", "src/lib/practice-session.ts"), "utf8").replace(/\r\n/g, "\n");
  const home = readFileSync(path.join(__dirname, "..", "src/app/app/page.tsx"), "utf8").replace(/\r\n/g, "\n");

  test("the read throws on an error instead of answering none", () => {
    const read = session.slice(session.indexOf("export async function getActiveSession("));
    assert.match(read.slice(0, 1600), /if \(error\) throw error;\s*if \(!data\) return null;/);
  });

  test("Home sends an unknown open set to the section page, never to a new draw", () => {
    assert.match(home, /getActiveSession\("rw"\)\.catch\(\(\) => "unknown" as const\)/);
    // The choice is made in src/lib/next-step.ts, which Home and the 30-day climb share.
    assert.match(home, /nextStep\(t, stats\.resumeSection/);
    const step = readFileSync(path.join(__dirname, "..", "src/lib/next-step.ts"), "utf8");
    assert.match(step, /activeRun === "unknown"\s*\?\s*\{ href: `\/app\/question-bank\/\$\{section\}`/);
  });

  test("Start stops when the old set could not be closed", () => {
    const create = session.slice(session.indexOf("export async function createPracticeSession("));
    const closeAt = create.indexOf("if (closeError) throw closeError;");
    assert.ok(closeAt !== -1 && closeAt < create.indexOf(".insert("), "a failed close falls through to the insert");
  });
});
