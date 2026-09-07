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
    // It differs per environment - production is clerk.sattop.uz, a branch
    // deploy is its own accounts.dev host. A hardcoded value would preconnect
    // to the wrong host on every preview and cost a handshake instead of
    // saving one. The key base64-decodes to "<host>$".
    assert.doesNotMatch(layout, /preconnect"\s+href="https:\/\/clerk\.sattop\.uz"/);
    assert.match(layout, /NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY/);
    assert.match(layout, /clerkFapiHost/);
  });

  test("an unparseable key emits nothing rather than a wrong host", () => {
    assert.match(layout, /if \(!encoded \|\| encoded === key\) return null;/);
    assert.match(layout, /\{clerkFapiHost && \(/);
  });
});

describe("one accuracy scale, drawn two ways", () => {
  const lib = read("src/lib/practice.ts");
  const page = read("src/app/app/performance/page.tsx");

  test("the bar and the headline share the same bands", () => {
    // They used to disagree: an inline three-tier scale on the bar (green from
    // 65, yellow from 33) against the four-tier build-spec scale on the
    // headline. 70% was a green bar under a yellow number, on the same row.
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
    for (const cls of ["text-red", "text-orange", "text-yellow", "text-green",
                       "bg-red", "bg-orange", "bg-yellow", "bg-green"]) {
      assert.ok(lib.includes(`"${cls}"`), `${cls} must appear as a literal string`);
    }
    // Comments stripped first: the rule is explained in a comment that quotes
    // the very pattern it forbids, and matching that would be matching prose.
    const code = lib.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    assert.doesNotMatch(code, /`(text|bg)-\$\{/, "an interpolated class name never reaches the CSS");
  });
});
