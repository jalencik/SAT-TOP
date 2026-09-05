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
