import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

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
// condition here ("@/lib/supabase/server" does not resolve). So these are
// source-text assertions - the house pattern, see tests/performance.test.ts.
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

  test("shows the banked estimate for every full four-module exam, a zeroed module included", () => {
    // This used to hide the estimate whenever a module was voided, so a card
    // said "54 / 98 correct" beside a results screen showing a scaled score for
    // the same attempt. Since 2026-09-30 a voided module is an ordinary part of
    // a finished exam, and the banked estimate already counts it as wrong.
    assert.match(fn(), /const fullAttempt = modulesSat === 4;/);
    assert.doesNotMatch(fn(), /modulesVoided === 0/);
    assert.match(fn(), /fullAttempt \? parseStoredEstimate\(row\.score_estimate\)/);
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

  test("points an empty history at the mocks page", () => {
    const block = fnBody(page, "function MockHistory(");
    assert.match(block, /href="\/app\/mocks"[\s\S]{0,200}min-h-11/);
  });

  test("names every way an attempt can end", () => {
    assert.match(page, /completed: "Completed"/);
    assert.match(page, /timeout: "Time ran out on the last module"/);
    assert.match(page, /focus: "Ended early - focus mode"/);
  });

  test("shows the newest three and folds the rest, with one filled button", () => {
    // A long history must not push the past-paper results off a phone screen,
    // and must not stack a column of identical filled buttons.
    const history = fnBody(page, "function MockHistory(");
    assert.match(history, /attempts\.slice\(0, 3\)/);
    assert.match(history, /<details[\s\S]{0,200}<summary[^>]*min-h-11/);
    assert.match(history, /primary=\{i === 0\}/);
    assert.match(history, /primary=\{false\}/);
  });

  test("writes no statistic into the page", () => {
    const block = wholeBlock();
    assert.doesNotMatch(block, /\{\s*\d[\d,]*\s*\}/, "a bare number is rendered instead of a counted one");
    assert.match(block, /attempt\.estimate\.totalMid/);
    assert.match(block, /attempt\.correct/);
  });
});
