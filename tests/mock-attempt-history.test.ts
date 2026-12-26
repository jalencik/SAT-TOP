import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as practice from "../src/lib/practice";
import * as scoreEstimate from "../src/lib/score-estimate";
import * as i18n from "../src/lib/i18n/translate";
import type { MockAttempt } from "../src/lib/mock-attempts";

// EVERY FINISHED MOCK IS SAVED ON THE PERFORMANCE SCREEN, AND EACH ONE LEADS
// BACK INTO ITS REVIEW.
//
// The owner wants every mock a student finishes "saved in the performance
// section". Before this, /app/performance held no mock data at all, and the
// mocks page links only the LATEST finished attempt at each mock - measured on
// 2026-09-30, nineteen student+mock pairs had older attempts nothing in the app
// led to.
//
// src/lib/mock-attempts.ts imports the service-role client and Clerk, and the
// page is a server component; neither can be imported under the react-server
// condition here ("@/lib/supabase/server" does not resolve). So most of these
// are source-text assertions - the house pattern, see tests/performance.test.ts.
// The ones about a score, or about what a card shows, run the two real files on
// attempts as the database hands them over: see historyOf and performance below.
//
// The rules pinned below are the ones that would cost a student something if
// they broke: another student's attempts reaching this page, a timed-out exam
// silently missing from the list, a finish time that is null on every row, a
// card that disagrees with the results screen, a page that 500s because a
// migration has not been run yet, and a link to a review route that does not
// exist.

const ROOT = path.resolve(__dirname, "..");
const readLf = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
// SQL comments open with "--". Every rule below is also explained in prose in
// the migration's header, and matching the prose would prove nothing.
const stripSql = (src: string) => src.replace(/--.*$/gm, "");

const MIGRATION = "supabase/migrations/20260930120000_a_finished_mock_stays_reachable.sql";
const sql = stripSql(readLf(MIGRATION));
const lib = stripComments(readLf("src/lib/mock-attempts.ts"));
const libRaw = readLf("src/lib/mock-attempts.ts");
const page = stripComments(readLf("src/app/app/performance/page.tsx"));

// The function body, from its declaration to the closing dollar-quote.
function sqlFunctionBody(): string {
  const start = sql.search(/create or replace function public\.mock_attempt_history\(p_user_id text\)/i);
  assert.notEqual(start, -1, "public.mock_attempt_history(p_user_id text) is not declared");
  const end = sql.indexOf("$$;", start);
  assert.notEqual(end, -1, "mock_attempt_history has no closing $$;");
  return sql.slice(start, end);
}

// Anchored on the DECLARATION and terminated by a closing brace alone in
// column 1 - the helper tests/performance.test.ts already uses.
function fnBody(src: string, decl: string): string {
  const start = src.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is not in this file any more`);
  const rest = src.slice(start);
  const end = rest.search(/\n\}(?:\n|$)/);
  assert.notEqual(end, -1, `${decl} has no closing brace in column 1`);
  return rest.slice(0, end);
}

// Runs one of the app's own files WHOLE, with stand-ins for its imports, and
// hands back what it exports (as in tests/counts-and-buttons.test.ts).
type Props = Record<string, unknown>;
type Drawn = { tag: string; props: Props; inside: Piece[] };
type Piece = Drawn | string;
const jsx = (type: unknown, props: Props) => ({ type, props });
const Fragment = Symbol("Fragment");
const nothing = () => null;

function appFile(file: string, fakes: Props): Props {
  const js = ts.transpileModule(readLf(file), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const imports: Props = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment },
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

// What a page returns, down to plain tags and text.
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
  if (type === Fragment) return draw(props.children);
  return [{ tag: String(type), props, inside: await draw(props.children) }];
}

const text = (pieces: Piece[]): string => pieces.map((p) => (typeof p === "string" ? p : text(p.inside))).join("");
const tags = (pieces: Piece[], tag: string): Drawn[] =>
  pieces.flatMap((p) => (typeof p === "string" ? [] : [...(p.tag === tag ? [p] : []), ...tags(p.inside, tag)]));
const classOf = ({ props }: Drawn) => String(props.className ?? "");
// The height a phone gives a control, in px: Tailwind's 11 is 44.
const heightOf = (control: Drawn) => Number(classOf(control).match(/(?:^|\s)min-h-(\d+)(?:\s|$)/)?.[1] ?? 0) * 4;

// A whole exam, as public.mock_attempt_history hands it over.
const ESTIMATE: scoreEstimate.ScoreEstimate = {
  rw: { section: "rw", raw: 30, rawMax: 54, low: 540, high: 580, mid: 560, ability: 0.2 },
  math: { section: "math", raw: 24, rawMax: 44, low: 560, high: 600, mid: 580, ability: 0.3 },
  totalLow: 1100,
  totalHigh: 1180,
  totalMid: 1140,
  calibratedItems: 40,
  totalItems: 98,
};
const ROW = {
  session_id: "attempt-1",
  mock_id: "mock-1",
  mock_title: "Mock 1",
  status: "submitted",
  finished_at: "2026-12-05T13:00:00Z",
  modules_sat: 4,
  modules_voided: 0,
  last_ended_by: "submit",
  rw_correct: 30,
  rw_total: 54,
  math_correct: 24,
  math_total: 44,
  score_estimate: ESTIMATE,
};

// What the app makes of such rows.
async function historyOf(...rows: Props[]): Promise<MockAttempt[]> {
  const { getMyMockHistory } = appFile("src/lib/mock-attempts.ts", {
    "server-only": {},
    "@/lib/supabase/server": {
      createServerSupabaseClient: () => ({ rpc: async () => ({ data: rows, error: null }) }),
    },
    "@/lib/current-user": { getCurrentUserId: async () => "me" },
    "@/lib/score-estimate": scoreEstimate,
  });
  return (getMyMockHistory as () => Promise<MockAttempt[]>)();
}

// The Performance page for a student with this history and nothing else.
async function performance(history: MockAttempt[]): Promise<Piece[]> {
  const { default: Page } = appFile("src/app/app/performance/page.tsx", {
    "@/lib/performance": { getUserCheckpoints: async () => [] },
    "@/lib/past-papers": {
      getMyPastPaperPerformance: async () => null,
      getMyPastPaperImprovement: async () => null,
      PAST_PAPER_SUBJECT_LABEL: {},
    },
    "@/lib/mock-attempts": { getMyMockHistory: async () => history },
    "@/lib/practice": practice,
    "@/lib/profile": { syncCurrentProfile: async () => ({ targetScore: null }) },
    "@/components/app/BackLink": { BackLink: nothing },
    "@/components/app/icons": { PerformanceIcon: nothing },
    "@/components/climb/ScoreLine": { ScoreLine: nothing },
    "@/components/climb/SectionTile": { SECTION_LABEL: { math: "Math", rw: "Reading & Writing" } },
    // The English lines, as an English-speaking student sees them.
    "@/lib/i18n/server": { getLocale: async () => "en", getT: async () => i18n.makeT("en") },
    "@/lib/i18n/translate": i18n,
  });
  return draw(jsx(Page, {}));
}

describe("the mock history RPC", () => {
  test("filters by the student it was handed, on the table that holds user_id", () => {
    // CLAUDE.md non-negotiable #3. mock_session_modules has no user_id; it is
    // reachable only through the session the filter admitted.
    const fn = sqlFunctionBody();
    assert.match(fn, /where s\.user_id = p_user_id/i);
    assert.match(fn, /where sm\.session_id = s\.id/i);
  });

  test("cannot be called from a student's browser", () => {
    assert.ok(
      sql.includes(
        "revoke all on function public.mock_attempt_history(text) from public, anon, authenticated;"
      ),
      "mock_attempt_history is not revoked from public/anon/authenticated"
    );
    assert.ok(
      sql.includes("grant execute on function public.mock_attempt_history(text) to service_role;"),
      "mock_attempt_history is not granted to service_role"
    );
    const fn = sqlFunctionBody();
    assert.match(fn, /security invoker/i);
    assert.doesNotMatch(fn, /security definer/i);
  });

  test("treats an expired attempt as finished", () => {
    // 'expired' is the server closing the last module on the clock. Two of
    // the 71 finished attempts on 2026-09-30 ended that way, with all four
    // modules sat - a real exam, and status = 'submitted' alone loses it.
    const fn = sqlFunctionBody();
    assert.match(fn, /s\.status in \('submitted', 'expired'\)/i);
    assert.doesNotMatch(fn, /status = 'submitted'/i, "an expired attempt is being dropped");
  });

  test("never dates an attempt by mock_sessions.started_at", () => {
    // Null on every finished row - measured 0 of 71 set on 2026-09-30.
    assert.doesNotMatch(sql, /started_at/i);
  });

  test("dates an attempt by its last submitted module, and lists newest first", () => {
    const fn = sqlFunctionBody();
    assert.match(fn, /max\(sm\.submitted_at\)\s+as finished_at/i);
    assert.match(fn, /order by t\.finished_at desc nulls last, s\.id/i);
  });

  test("counts sections the way the results screen does", () => {
    // ExamResults.tsx sumBy: submitted modules only, raw_score ?? 0, and
    // question_count by section. A voided module is sat and scores 0 of its
    // questions - left out, it would flatter an ejected attempt.
    const fn = sqlFunctionBody();
    assert.match(fn, /and sm\.submitted_at is not null/i);
    assert.match(fn, /sum\(coalesce\(sm\.raw_score, 0\)\)\s+filter \(where mm\.section = 'rw'\)/i);
    assert.match(fn, /sum\(mm\.question_count\)\s+filter \(where mm\.section = 'math'\)/i);
    assert.match(fn, /count\(\*\) filter \(where sm\.ended_by = 'violation'\)/i);
    assert.doesNotMatch(
      fn,
      /ended_by\s*(<>|!=)\s*'violation'/i,
      "a voided module is being dropped from the totals"
    );
  });

  test("keeps attempts at a mock that has since been unpublished", () => {
    const fn = sqlFunctionBody();
    assert.doesNotMatch(fn, /mk\.status/i, "attempts at a withdrawn mock are being hidden");
  });
});

describe("getMyMockHistory", () => {
  const fn = () => fnBody(lib, "export async function getMyMockHistory");

  test("is a server-only module, not a server action file", () => {
    // "use server" would make every export a POST endpoint, and one non-async
    // export silently breaks that whole module.
    assert.match(libRaw, /^import "server-only";/);
    assert.doesNotMatch(lib, /["']use server["']/);
  });

  test("takes no user id, and fetches the signed-in one itself", () => {
    assert.match(lib, /export async function getMyMockHistory\(\): Promise<MockAttempt\[\] \| null>/);
    assert.match(fn(), /const userId = await getCurrentUserId\(\);/);
    assert.match(fn(), /\.rpc\("mock_attempt_history", \{ p_user_id: userId \}\)/);
  });

  test("an unapplied migration returns null instead of breaking the page", () => {
    assert.match(lib, /error\.code === "PGRST202" \|\| error\.code === "42883"/);
    assert.match(fn(), /if \(isMissingFunction\(error\)\) \{[\s\S]{0,400}return null;/);
    assert.match(fn(), /20260930120000_a_finished_mock_stays_reachable\.sql/);
  });

  test("and anything other than a missing function still throws", () => {
    assert.match(fn(), /throw error;/);
  });

  test("shows the banked estimate for every full four-module exam, a zeroed module included", async () => {
    // This used to hide the estimate whenever a module was voided, so a card
    // said "54 / 98 correct" beside a results screen showing a scaled score for
    // the same attempt. Since 2026-09-30 a voided module is an ordinary part of
    // a finished exam, and the banked estimate already counts it as wrong.
    const history = await historyOf(
      ROW,
      { ...ROW, session_id: "attempt-2", modules_voided: 1 },
      { ...ROW, session_id: "attempt-3", modules_voided: 1, modules_sat: 3 }
    );
    const [whole, zeroed, early] = history;
    assert.equal(whole.estimate?.totalMid, 1140);
    assert.equal(zeroed.estimate?.totalMid, 1140, "a zeroed module hides the score that the results screen shows");
    // Three modules are not an exam, so there is no score to show for them.
    assert.equal(early.estimate, null);

    // ...and that is what stands on the three cards.
    const cards = tags(await performance(history), "li").map((card) => text([card]));
    assert.match(cards[0], /1140estimated/);
    assert.match(cards[1], /1140estimated.*1 module scored 0/);
    assert.match(cards[2], /54 of 98correct.*Ended early/);
  });

  test("an exam opened and left empty is not one of the student's results", async () => {
    // It ends with 400, because the test gives that for nothing, and drew the
    // worst day of the year into the line of scores.
    const empty = { ...ROW, session_id: "left-empty", rw_correct: 0, math_correct: 0 };
    const [real, blank, voided, oneRight] = await historyOf(
      ROW,
      empty,
      // Zeros with a reason: focus mode took the module.
      { ...empty, session_id: "voided", modules_voided: 1 },
      { ...empty, session_id: "one-right", math_correct: 1 }
    );
    assert.deepEqual([real, blank, voided, oneRight].map((a) => a.blank), [false, true, false, false]);

    const links = async (history: MockAttempt[]) =>
      tags(await performance(history), "a").map((link) => String(link.props.href));
    const shown = await links([real, blank]);
    assert.ok(shown.some((href) => href.includes("attempt-1")), "the real exam has no link");
    assert.ok(!shown.some((href) => href.includes("left-empty")), "the empty one is in the list");
    assert.deepEqual(await links([blank]), await links([]), "with nothing but an empty one, the page is the one of a new student");
  });

  test("tells an old early-ended attempt apart from a finished exam with a zeroed module", () => {
    const outcome = fnBody(lib, "export function mockAttemptOutcome");
    assert.match(outcome, /modulesVoided > 0 && modulesSat < 4\) return "focus"/);
    assert.match(outcome, /modulesVoided > 0\) return "zeroed"/);
    assert.ok(
      outcome.indexOf('return "focus"') < outcome.indexOf('return "zeroed"'),
      "an attempt with fewer than four modules must be labelled ended early, not merely zeroed",
    );
    assert.match(page, /scored 0 \(focus mode\)/);
  });

  test("names focus mode before the clock, so a voided 0 is never 'Completed'", () => {
    const outcome = fnBody(lib, "export function mockAttemptOutcome");
    const focus = outcome.indexOf('return "focus"');
    const timeout = outcome.indexOf('return "timeout"');
    assert.ok(focus > -1 && timeout > -1 && focus < timeout, "focus mode must be checked first");
  });
});

describe("the Mock exams block on /app/performance", () => {
  const render = page.slice(page.indexOf("export default async function PerformancePage"));

  test("is read in the page's one Promise.all, last", () => {
    // One read wave. A second await would be a second serial trip on a phone.
    assert.match(page, /Promise\.all\(\[[\s\S]{0,300}getMyMockHistory\(\),\s*\]\)/);
    assert.equal(render.match(/await /g)?.length, 1, "the page is awaiting more than one wave");
  });

  test("sits outside the checkpoint branch and above the past papers", () => {
    // A student who has only sat mocks has no checkpoints at all.
    const emptyArm = render.indexOf("checkpoints.length === 0 ?");
    const branchEnd = render.indexOf("</>\n      )}");
    const block = render.indexOf("<MockHistory");
    const pastPapers = render.indexOf("<PastPaperPerformance");
    assert.ok(emptyArm > -1 && branchEnd > -1 && block > -1 && pastPapers > -1, "the page no longer has the shape this pins");
    assert.ok(emptyArm < branchEnd && branchEnd < block && block < pastPapers,
      "the mock block must follow the checkpoint ternary and precede PastPaperPerformance");
  });

  test("renders nothing when the migration has not been run", () => {
    assert.match(fnBody(page, "function MockHistory("), /if \(!attempts\) return null;/);
  });

  // The block is two components since the list was folded: MockHistory lays
  // out the newest three and the <details> for the rest, and MockAttemptCard
  // draws one attempt. Assertions about what a card shows read both.
  const wholeBlock = () =>
    fnBody(page, "function MockHistory(") + "\n" + fnBody(page, "function MockAttemptCard(");

  test("links each attempt to its review, with a 44px target", () => {
    const block = wholeBlock();
    assert.match(block, /href=\{`\/app\/mocks\/\$\{attempt\.sessionId\}\/review`\}/);
    assert.match(block, /\/review`\}[\s\S]{0,400}min-h-11/);
    assert.match(block, /Review answers/);
  });

  test("points an empty history at the mocks page", async () => {
    const screen = await performance([]);
    assert.match(text(screen), /No finished mocks yet/);
    const ways = tags(screen, "a").filter((link) => link.props.href === "/app/mocks");
    assert.equal(ways.length, 1, "a student with no mocks is not shown the way to one");
    assert.ok(heightOf(ways[0]) >= 44, `the way there is ${heightOf(ways[0])}px tall`);
  });

  test("names every way an attempt can end", () => {
    assert.match(page, /completed: "Completed"/);
    assert.match(page, /timeout: "Time ran out on the last module"/);
    assert.match(page, /focus: "Ended early - focus mode"/);
  });

  test("shows the newest three and folds the rest, with one filled button", async () => {
    // A long history must not push the past-paper results off a phone screen,
    // and must not stack a column of identical filled buttons.
    const ids = ["attempt-5", "attempt-4", "attempt-3", "attempt-2", "attempt-1"];
    const screen = await performance(await historyOf(...ids.map((session_id) => ({ ...ROW, session_id }))));
    const reviews = (pieces: Piece[]) =>
      tags(pieces, "a").filter((link) => /^\/app\/mocks\/[^/]+\/review$/.test(String(link.props.href)));
    const all = reviews(screen);
    assert.deepEqual(
      all.map((link) => link.props.href),
      ids.map((id) => `/app/mocks/${id}/review`),
      "an attempt has no way back into its review, or they are not newest first"
    );

    const folds = tags(screen, "details");
    assert.equal(folds.length, 1);
    assert.equal(all.length - reviews(folds).length, 3, "three are in sight");
    assert.ok(!("open" in folds[0].props), "the rest is open from the start");
    const [fold] = tags(folds, "summary");
    assert.match(text([fold]), /2 earlier mocks/);
    assert.ok(heightOf(fold) >= 44, `the fold is ${heightOf(fold)}px tall`);

    const filled = all.filter((link) => classOf(link).split(" ").includes("bg-blue-button"));
    assert.deepEqual(filled, [all[0]], "only the newest attempt may have the filled button");
    for (const link of all) assert.ok(heightOf(link) >= 44);
  });

  test("writes no statistic into the page", () => {
    const block = wholeBlock();
    assert.doesNotMatch(block, /\{\s*\d[\d,]*\s*\}/, "a bare number is rendered instead of a counted one");
    assert.match(block, /attempt\.estimate\.totalMid/);
    assert.match(block, /attempt\.correct/);
  });
});
