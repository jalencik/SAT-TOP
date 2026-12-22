import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// The Performance page adds its checkpoint rows up, so a duplicated row is a
// student being told they did work they did not do.
//
// Measured on the live database on 2026-09-06: six byte-identical
// practice_checkpoints rows for ONE ten-question session
// (session 6c72bfa9-bc63-43ee-af71-ecfa55e66e65, user
// user_3IuINjdyr8LE9PF9Y1PLWOBA2vd), written 12 seconds apart, each saying
// questions_answered = 10 / correct_count = 7. That student's Performance
// page summed 60 questions for a session of 10. A client-side ref was added
// later to stop the double-tap that caused it, but a ref lives in one tab's
// memory: Restart on the summary clears it (QuestionScreen.handleRestart),
// two tabs never share it, and it does nothing about the rows already there.
//
// performance.ts is a "use server" module and cannot be imported here under
// the react-server condition, so these are source-text assertions - the house
// pattern, see tests/practice-page.test.ts.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const performance = stripComments(read("src/lib/performance.ts"));
const migrations = path.join(ROOT, "supabase/migrations");
const checkpointMigration = readdirSync(migrations)
  .filter((f) => f.includes("practice_checkpoints") && f.includes("dedupe"))
  .map((f) => readFileSync(path.join(migrations, f), "utf8"))
  .join("\n");

describe("one checkpoint per session, enforced by the database", () => {
  test("a migration removes the duplicates already written", () => {
    assert.ok(
      checkpointMigration.length > 0,
      "expected a migration that de-duplicates practice_checkpoints"
    );
    assert.match(checkpointMigration, /delete from public\.practice_checkpoints/i);
  });

  test("and adds a unique key on (user_id, session_id)", () => {
    assert.match(checkpointMigration, /create unique index/i);
    assert.match(checkpointMigration, /\(\s*user_id\s*,\s*session_id\s*\)/i);
    // session_id is nullable on this table (Saved/Mistakes practice writes no
    // checkpoint at all today, but the column allows it), and in Postgres
    // every NULL is distinct - so the index has to be partial or it would
    // silently permit exactly the duplicates it exists to stop being possible.
    assert.match(checkpointMigration, /where session_id is not null/i);
  });
});

describe("recordCheckpoint is idempotent for a session", () => {
  test("it looks for this session's existing row before inserting", () => {
    assert.match(
      performance,
      /from\("practice_checkpoints"\)[\s\S]{0,200}\.eq\("session_id", sessionId\)/
    );
  });

  test("a second finish updates that row instead of adding another", () => {
    assert.match(performance, /\.from\("practice_checkpoints"\)\s*\.update\(payload\)/);
    // ...and the same payload the insert would have used, so an updated
    // checkpoint and a first-written one cannot say different things.
    assert.match(performance, /const payload = \{[\s\S]{0,300}questions_answered/);
    assert.match(performance, /\.insert\(\{ user_id: userId, session_id: sessionId, \.\.\.payload \}\)/);
  });

  test("and a lost race writes nothing rather than throwing at the student", () => {
    // Two tabs finishing the same run hit the unique index; the loser's
    // 23505 means the row it wanted is already there.
    assert.match(performance, /23505/);
  });

  test("the update never shrinks a checkpoint", () => {
    // questions_answered only grows within a session, so the fullest
    // server-derived account of the batch is the truest one.
    assert.match(performance, /resolved\.length\s*>=\s*\(?\s*existing\.questions_answered/);
  });
});

// ---------------------------------------------------------------------------
// Round trips and repaints a student on mobile data actually pays for.

describe("the answer-key guard runs alongside the read it protects", () => {
  const aiExplain = stripComments(read("src/lib/ai-explain.ts"));
  const practiceSession = stripComments(read("src/lib/practice-session.ts"));

  test("getSimplerExplanation no longer waits a full round trip to start", () => {
    // The guard and the cache read depend only on (userId, questionId) and
    // neither mutates what the other reads, so the sequential await was one
    // whole Netlify-to-Supabase hop on every tap of "Simpler explanation" -
    // the more used of the two AI features.
    // Anchored on the FUNCTION, not on the first mention of the guard: the
    // first mention is the import at the top of the file, and a slice from
    // there proves nothing about this function.
    const fn = aiExplain.slice(aiExplain.indexOf("export async function getSimplerExplanation"));
    assert.match(fn.slice(0, 2500), /Promise\.all\(\[\s*assertNotInLiveExam/);
  });

  test("it is the same shape practice-session.ts already proved safe", () => {
    // Promise.all rejects as soon as either does, so a live-exam question
    // still never reaches a return with an explanation attached. That
    // reasoning is written out at the precedent; this asserts the precedent is
    // still there, so the two cannot drift apart silently.
    assert.match(practiceSession, /Promise\.all\(\[\s*\n?\s*assertNotInLiveExam/);
  });

  test("the guard still runs before anything is spent", () => {
    // Its ordering requirement was never "first", it was "before the budget is
    // charged" - a guard after the cache would be skipped in exactly the
    // cheapest, most repeatable case. consumeAiBudget must still come after.
    const fn = aiExplain.slice(aiExplain.indexOf("export async function getSimplerExplanation"));
    assert.ok(
      fn.indexOf("consumeAiBudget") > fn.indexOf("Promise.all"),
      "the budget must still be charged after the guard has run"
    );
  });
});

describe("a poll that changes nothing repaints nothing", () => {
  const chat = stripComments(read("src/components/community/CommunityChat.tsx"));

  test("the read-count poll returns the same object when no count moved", () => {
    // `{ ...prev, ...counts }` is a new object every tick even when every
    // count is identical, and liveReadCounts is read inline while rendering
    // the message list - so the whole scrollback, with its per-row date
    // formatting, re-rendered every 8 seconds for any student who had posted,
    // on top of the 5s and 10s polls already running. Read counts barely
    // change; almost every tick was a no-op costing a full list render.
    const fn = chat.slice(chat.indexOf("getReadCounts(myIds)"));
    assert.match(fn.slice(0, 900), /return changed \? \{ \.\.\.prev, \.\.\.counts \} : prev;/);
  });

  test("the poll still stops while the tab is hidden", () => {
    // The guard that was already there must survive this change.
    const fn = chat.slice(chat.indexOf("getReadCounts(myIds)") - 600);
    assert.match(fn.slice(0, 900), /document\.visibilityState !== "visible"/);
  });
});

// THE SIGN-IN FORM WAS FOUR SERIALIZED NETWORK WAVES FROM EXISTING.
//
// Clerk mounts its form from its own Frontend API host. Nothing told the
// browser that host existed until the JavaScript that needed it had already
// been fetched and run - so a DNS lookup, a TCP handshake and a TLS handshake
// all stacked in front of the first byte of the thing the student is waiting
// for. On Uzbek mobile data that is the SAT TOP mountain, the words "Sign in
// or create your account", and then an empty gap.
describe("the auth host is resolved before the JS that needs it", () => {
  const layout = read("src/app/layout.tsx");

  test("the root layout emits preconnect and dns-prefetch for Clerk", () => {
    assert.match(layout, /rel="preconnect"/);
    assert.match(layout, /rel="dns-prefetch"/);
    // crossOrigin is required or the preconnect opens a second, unused
    // connection for the credentialed request that follows.
    assert.match(layout, /rel="preconnect"[\s\S]{0,80}crossOrigin=""/);
  });

  test("the host is derived from the publishable key, not hardcoded", () => {
    // It differs per environment - production is clerk.satop.uz, a branch
    // deploy is its own accounts.dev host. A hardcoded value would preconnect
    // to the wrong host on every preview and cost a handshake instead of
    // saving one. The key base64-decodes to "<host>$".
    // Any typed-out host, not one by name: this named clerk.sattop.uz, and
    // stopped guarding anything the day the domain changed.
    assert.doesNotMatch(layout, /preconnect"\s+href="https:\/\//);
    assert.match(layout, /NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY/);
    assert.match(layout, /clerkFapiHost/);
  });

  test("an unparseable key emits nothing rather than a wrong host", () => {
    assert.match(layout, /if \(!encoded \|\| encoded === key\) return null;/);
    assert.match(layout, /\{clerkFapiHost && \(/);
  });
});

describe("one accuracy scale", () => {
  const lib = read("src/lib/practice.ts");
  const page = read("src/app/app/performance/page.tsx");

  test("the bar takes its band from the one place that decides them", () => {
    // It used to have an inline three-tier scale of its own (green from 65,
    // yellow from 33) beside the four-tier one of the build spec, so 70% was
    // green here and yellow there.
    assert.match(lib, /export function percentTier\(/);
    assert.match(page, /percentBar\(percent\)/);
    assert.doesNotMatch(
      page,
      /percent >= 65 \? "bg-green"/,
      "the inline second scale is back",
    );
  });

  test("every class name is a literal Tailwind can see", () => {
    // `bg-${tier}` is invisible to Tailwind's source scan, so the colour would
    // never be generated and the bar would render with no fill at all.
    for (const cls of ["bg-step-red", "bg-step-orange", "bg-sun", "bg-step-green"]) {
      assert.ok(lib.includes(`"${cls}"`), `${cls} must appear as a literal string`);
    }
    // Comments stripped first: the rule is explained in a comment that quotes
    // the very pattern it forbids, and matching that would be matching prose.
    const code = lib.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    assert.doesNotMatch(code, /`(text|bg)-\$\{/, "an interpolated class name never reaches the CSS");
  });
});

// ---------------------------------------------------------------------------
// PAST PAPERS BELONG ON THIS SCREEN TOO.
//
// The owner: "past papers also should be went into performance section as well
// you know so that they should be able to see their performance in past papers
// as well". A student who has worked six Reading passages from the printed
// papers saw nothing here at all, because this page only ever read
// practice_checkpoints.
//
// The past-paper bank measured against the live database on 2026-09-19: 42
// sections (3 Math, 23 Reading, 16 Writing) holding 571 questions, and 95
// answered rows across 14 students. is_correct is written the instant an
// answer is given and is non-null on every one of those 95 rows, so "how many
// right" is a counted fact here and not a proxy for one.
//
// The rules below are the ones that would cost a student something if they
// broke: another student's rows reaching this page, a second way of adding the
// same numbers up so this screen and the Past Papers catalogue disagree, the
// whole attempts table being shipped to be counted in JavaScript on the page
// that was just moved OFF that pattern, a number nobody counted, and a paper
// result dressed up as a digital SAT score.

const readLf = (p: string) => read(p).replace(/\r\n/g, "\n");

// Anchored on the DECLARATION, and terminated by a closing brace alone in
// column 1 - the helper tests/student-route-reads.test.ts already uses.
function fnBody(src: string, decl: string): string {
  const start = src.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is not in this file any more`);
  const rest = src.slice(start);
  const end = rest.search(/\n\}(?:\n|$)/);
  assert.notEqual(end, -1, `${decl} has no closing brace in column 1`);
  return rest.slice(0, end);
}

// SQL comments open with "--", so they need their own stripper: every rule
// below is quoted and explained in the migration it is asserted against, and
// matching that prose instead of the code would prove nothing.
const migrationSql = readdirSync(migrations)
  .map((f) => readFileSync(path.join(migrations, f), "utf8").replace(/\r\n/g, "\n"))
  .join("\n")
  .replace(/^\s*--.*$/gm, "");

describe("the Performance screen counts a student's past-paper work", () => {
  const page = stripComments(readLf("src/app/app/performance/page.tsx"));
  const lib = stripComments(readLf("src/lib/past-papers.ts"));
  const aggregate = () => fnBody(lib, "export async function getMyPastPaperPerformance");

  test("the page reads a past-paper aggregate", () => {
    assert.match(page, /getMyPastPaperPerformance/);
    assert.match(page, /from "@\/lib\/past-papers"/);
  });

  test("it is read beside the checkpoints, not in a second wave after them", () => {
    // This page is one server round trip today. Awaiting a second read after
    // the first turns a phone on Uzbek mobile data into two serial waits for
    // one screen, and these two depend on nothing of each other's.
    assert.match(page, /Promise\.all\(\[[\s\S]{0,200}getMyPastPaperPerformance/);
  });

  test("the read is scoped to the signed-in student, and takes no id it could be handed", () => {
    // CLAUDE.md non-negotiable #3. The id comes from Clerk inside the
    // function; there is no argument a caller could substitute.
    assert.match(lib, /export async function getMyPastPaperPerformance\(\):/);
    const fn = aggregate();
    assert.match(fn, /const userId = await getCurrentUserId\(\);/);
    assert.match(fn, /p_user_id: userId/);
  });

  test("and the SQL filters by that same id", () => {
    assert.match(migrationSql, /create or replace function public\.past_paper_performance/i);
    assert.match(migrationSql, /where a\.user_id = p_user_id/i);
  });

  test("no rows are pulled to be counted in JavaScript", () => {
    // The audit of 2026-09-10 found the home screen reading a student's whole
    // history to print ten scalars, and dashboard_stats fixed it. Adding a
    // paged read of past_paper_attempts to the Performance page would put the
    // same pattern straight back on the next-heaviest screen.
    const fn = aggregate();
    assert.match(fn, /\.rpc\(\s*"past_paper_performance"/);
    assert.doesNotMatch(fn, /fetchAllRows/, "the aggregate is pulling rows again");
    assert.doesNotMatch(
      fn,
      /\.from\("past_paper_attempts"\)/,
      "the aggregate is reading the attempts table directly"
    );
  });

  test("the aggregate cannot be called from a student's browser", () => {
    assert.ok(
      migrationSql.includes(
        "revoke all on function public.past_paper_performance(text) from public, anon, authenticated;"
      ),
      "past_paper_performance is not revoked from anon/authenticated"
    );
    assert.ok(
      migrationSql.includes(
        "grant execute on function public.past_paper_performance(text) to service_role;"
      ),
      "past_paper_performance is not granted to service_role"
    );
  });

  test("a right answer is counted by the same rule the Past Papers catalogue uses", () => {
    // Two screens adding the same rows up two different ways is worse than one
    // screen showing nothing: a student who reads 12 of 31 on one page and 13
    // of 31 on the other cannot tell which is lying.
    //
    // THE RULE USED TO BE WRITTEN TWICE - once in readMyPastPaperResults, once
    // in this SQL - with a comment on each asking the next person to keep them
    // in step. A comment is not a mechanism. It is written ONCE now, in
    // public.past_paper_section_results (20260919150000): the catalogue reads
    // it per section, and past_paper_performance SUMS THAT FUNCTION'S OWN ROWS
    // per subject. The two cannot disagree without a sum differing from its
    // terms.
    assert.match(migrationSql, /create or replace function public\.past_paper_section_results/i);
    assert.match(migrationSql, /filter \(where a\.is_correct is true\)/i);
    assert.match(fnBody(lib, "async function readMyPastPaperResults"), /\.rpc\("past_paper_section_results"/);

    const newest = migrationSql.lastIndexOf(
      "create or replace function public.past_paper_performance"
    );
    const sqlFn = migrationSql.slice(newest, migrationSql.indexOf("$$;", newest));
    assert.match(sqlFn, /public\.past_paper_section_results\(p_user_id\)/);
    assert.doesNotMatch(
      sqlFn,
      /from public\.past_paper_attempts/i,
      "Performance is counting the attempt rows a second time, its own way"
    );
    // Neither side treats "answered but never checked" as unanswered: 62 of
    // the 95 live rows have checked_at null, and every one of them is an
    // answer a student gave.
    assert.doesNotMatch(sqlFn, /checked_at/i);
  });

  test("a student who has done none of it is told where to start", () => {
    const block = fnBody(page, "function PastPaperPerformance(");
    const empty = block.slice(block.indexOf("data.answered === 0"));
    assert.match(empty, /No past-paper answers yet/);
    const link = empty.match(/<Link\s+href="\/app\/past-papers"\s+className=(?:"([^"]*)"|\{(\w+)\})/);
    assert.ok(link, "the empty block names the past papers and does not lead there");
    // The classes of this page's quiet links have a name, and one place.
    const classes = link[1] ?? page.match(new RegExp(`const ${link[2]} =\\s*"([^"]*)"`))?.[1];
    // CLAUDE.md non-negotiable #6: Tailwind's 11 is 44px.
    const height = classes?.match(/(?:^|\s)min-h-(\d+)(?:\s|$)/);
    assert.ok(height && Number(height[1]) >= 11, `the way out is under 44px tall: ${classes}`);
  });

  test("the block renders whatever the checkpoint history says", () => {
    // A student who has only ever worked past papers has no checkpoints at
    // all, and used to land on "No checkpoints yet" with their real
    // past-paper work nowhere on the screen.
    const render = page.slice(page.indexOf("export default async function PerformancePage"));
    const emptyArm = render.indexOf("checkpoints.length === 0 ?");
    const block = render.indexOf("<PastPaperPerformance");
    const historyGuard = render.indexOf("checkpoints.length > 0 &&");
    assert.ok(emptyArm > -1 && block > -1 && historyGuard > -1, "the page no longer has the shape this pins");
    assert.ok(
      emptyArm < block && block < historyGuard,
      "the past-paper block must sit outside the checkpoint branch, above the history list"
    );
  });

  test("nothing on it is a hardcoded statistic", () => {
    // CLAUDE.md: never hardcode student statistics. The bank's own sizes are
    // counted in SQL too - 571 questions across 42 sections today, and both
    // move with the next import.
    const block = fnBody(page, "function PastPaperPerformance(");
    assert.doesNotMatch(block, /\b(571|240|174|157|95)\b/, "a measured count is written into the page");
    assert.doesNotMatch(block, /\{\s*\d[\d,]*\s*\}/, "a bare number is rendered instead of a counted one");
    assert.match(block, /data\.answered/);
    assert.match(block, /data\.bankQuestions/);
  });

  test("a paper result is never dressed up as a digital SAT score", () => {
    // These are 2017-2020 printed papers. Nothing in this codebase equates a
    // paper raw score with a digital scaled score, and this screen must not be
    // the first place that quietly does.
    const block = fnBody(page, "function PastPaperPerformance(");
    assert.doesNotMatch(block, /\b1600\b|\b1,600\b|scaledScore|toSatScore/);
    assert.match(block, /not a digital SAT score/);
  });

  test("an unapplied migration hides the block instead of breaking the page", () => {
    // The migration is handed to the owner rather than applied, so the code
    // reaches production first. past-papers.ts already does exactly this for
    // reading_passage_types: warn with the migration to run, and hide the one
    // thing that needs it rather than take the whole screen down.
    //
    // "The function is not there yet" is now recognised in ONE place, because
    // every aggregate on this screen and on the Past Papers catalogue needs
    // the same test and they must not drift into recognising different codes.
    // PGRST202 is PostgREST's "no such function"; 42883 is Postgres's own.
    assert.match(lib, /function isMissingFunction\(error: \{ code\?: string \} \| null\): boolean/);
    assert.match(lib, /error\.code === "PGRST202" \|\| error\.code === "42883"/);
    const fn = aggregate();
    assert.match(fn, /if \(isMissingFunction\(error\)\) \{/);
    assert.match(fn, /return null;/);
  });

  test("and anything other than a missing function still throws", () => {
    // A function that exists and failed, a dropped connection, a revoked
    // permission: none of those mean "the migration has not been run", and
    // treating them as such would hide a real fault behind an empty block or a
    // slower path that happens to work.
    const fn = aggregate();
    assert.match(fn, /throw error;/);
    const results = fnBody(lib, "async function readMyPastPaperResults");
    assert.match(results, /if \(!isMissingFunction\(error\)\) throw error;/);
  });
});
