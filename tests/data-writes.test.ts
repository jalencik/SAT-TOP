import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// WHY THIS FILE EXISTS.
//
// On 2026-09-06 a change meant to stop duplicate highlights shipped with its
// own payload in the wrong place. The `{ onConflict: ... }` option landed as a
// third argument to a console.warn() in the rejection branch instead of as the
// second argument to the .upsert() in the write path:
//
//     console.warn("[past-paper-annotations] refused a malformed highlight", {
//       ...
//     }, { onConflict: "user_id,question_id,target,start_offset,end_offset" });
//
// Every check passed. console.warn takes any number of arguments, so
// TypeScript had nothing to object to, lint had nothing to object to, and the
// build was green. It was wrong in all three annotation modules at once.
//
// The consequence is not cosmetic. supabase-js arbitrates an upsert conflict
// on the PRIMARY KEY when onConflict is absent, and none of these payloads
// carry an id - so Postgres mints a new one, finds no primary-key collision,
// and runs a plain INSERT. The unique index then refuses it with 23505, which
// `if (error) throw error` turns into a thrown server action nothing catches.
// A student tapping the same highlight twice got silence: no highlight, no
// error, nothing. That is worse than the duplicate it replaced.
//
// So this file pins the invariant rather than the incident: an .upsert() that
// does not name its conflict target is not an upsert, it is an insert with a
// misleading name. Delete an onConflict anywhere in src/lib and this fails.

const ROOT = path.resolve(__dirname, "..");
const LIB = path.join(ROOT, "src", "lib");

// Comments and string bodies are blanked (not removed) before scanning, so
// every index still lines up with the original source and a stray "(" inside
// a comment or a message cannot throw the bracket matching off.
function blankNoise(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    if (two === "//") {
      const end = src.indexOf("\n", i);
      const stop = end === -1 ? src.length : end;
      out += " ".repeat(stop - i);
      i = stop;
      continue;
    }
    if (two === "/*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end === -1 ? src.length : end + 2;
      out += " ".repeat(stop - i);
      i = stop;
      continue;
    }
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== ch) {
        if (src[j] === "\\") j += 1;
        j += 1;
      }
      // The quotes themselves are kept so a conflict target is still findable
      // as text; only the body is blanked, which is enough to hide brackets.
      out += ch + " ".repeat(Math.max(0, j - i - 1)) + (j < src.length ? ch : "");
      i = j + 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

// Returns the source text of the arguments to the call whose "(" is at `open`.
function argumentsAt(masked: string, original: string, open: number): string {
  let depth = 0;
  for (let i = open; i < masked.length; i += 1) {
    if (masked[i] === "(") depth += 1;
    else if (masked[i] === ")") {
      depth -= 1;
      if (depth === 0) return original.slice(open + 1, i);
    }
  }
  throw new Error(`unbalanced .upsert( starting at ${open}`);
}

type UpsertCall = { file: string; line: number; args: string };

function findUpserts(): UpsertCall[] {
  const calls: UpsertCall[] = [];
  for (const name of readdirSync(LIB)) {
    if (!name.endsWith(".ts")) continue;
    const original = readFileSync(path.join(LIB, name), "utf8");
    const masked = blankNoise(original);
    let from = 0;
    for (;;) {
      const at = masked.indexOf(".upsert(", from);
      if (at === -1) break;
      const open = at + ".upsert".length;
      calls.push({
        file: `src/lib/${name}`,
        line: original.slice(0, at).split("\n").length,
        args: argumentsAt(masked, original, open),
      });
      from = at + 1;
    }
  }
  return calls;
}

describe("every upsert names the conflict it is resolving", () => {
  const upserts = findUpserts();

  test("the scan actually found the write paths", () => {
    // Guards the test itself. If .upsert were ever renamed or these moved out
    // of src/lib, an empty scan would pass every assertion below while
    // checking nothing at all.
    assert.ok(
      upserts.length >= 15,
      `expected the app's upsert call sites to be found, saw ${upserts.length}`
    );
  });

  for (const call of findUpserts()) {
    test(`${call.file}:${call.line} passes onConflict`, () => {
      assert.match(
        call.args,
        /onConflict\s*:/,
        `Without onConflict, supabase-js arbitrates on the primary key. These ` +
          `payloads carry no id, so this silently degrades to a plain INSERT ` +
          `and throws 23505 at the student the second time they do the same ` +
          `thing. Name the unique index's columns.`
      );
    });
  }
});

describe("annotation upserts name the columns their unique index actually has", () => {
  // The onConflict list and the index have to agree EXACTLY. Postgres does not
  // guess: a list that does not match a real unique index fails with 42P10
  // ("no unique or exclusion constraint matching the ON CONFLICT
  // specification") on the first write, and a list that matches a DIFFERENT
  // index silently resolves the wrong conflict. Neither is visible in review,
  // both are visible here.
  const migration = readFileSync(
    path.join(ROOT, "supabase/migrations/20260906220000_annotations_no_duplicate_ranges.sql"),
    "utf8"
  );

  const cases = [
    { module: "annotations.ts", index: "question_annotations_one_per_range_idx" },
    { module: "past-paper-annotations.ts", index: "past_paper_annotations_one_per_range_idx" },
    { module: "mock-annotations.ts", index: "mock_annotations_one_per_range_idx" },
  ];

  for (const { module, index } of cases) {
    test(`${module} matches ${index}`, () => {
      const declaration = migration.slice(migration.indexOf(index));
      const columns = declaration.slice(declaration.indexOf("("), declaration.indexOf(")"));
      const expected = columns
        .replace(/[()\s]/g, "")
        .split(",")
        .filter(Boolean)
        .join(",");

      const source = readFileSync(path.join(LIB, module), "utf8");
      const found = source.match(/onConflict:\s*"([^"]+)"/);
      assert.ok(found, `${module} declares no onConflict target at all`);
      assert.equal(
        found[1].replace(/\s/g, ""),
        expected,
        `${module}'s conflict target must be exactly the columns of ${index}`
      );
    });
  }
});

describe("two taps on Start cannot become two live mock attempts", () => {
  // WHY THIS MATTERS MORE THAN A SPARE ROW. startOrResumeSession read "does
  // this student already have a live attempt?" and inserted if not, with no
  // constraint behind it. Two taps inside one round trip both read "no".
  //
  // The two halves of the app then disagreed about which attempt was real:
  // startOrResumeSession took the lower uuid (.order("id")), while listMocks
  // kept the last in_progress session it walked past. uuids are random, so
  // those are two independent coin flips - a student could answer a whole
  // module, press Start again from the mocks list, and be handed the OTHER
  // attempt: an empty Module 1, with their work nowhere on screen.
  //
  // Verified against the live database on 2026-09-06: the index refuses a
  // second live attempt with unique_violation (probed inside a transaction
  // that always rolls back; 29 sessions before and after).

  const mockSession = readFileSync(path.join(LIB, "mock-session.ts"), "utf8");
  const migration = readFileSync(
    path.join(ROOT, "supabase/migrations/20260906240000_one_live_mock_attempt_per_student.sql"),
    "utf8"
  );

  test("the database refuses the second attempt", () => {
    assert.match(migration, /create unique index/i);
    assert.match(migration, /\(user_id, mock_id\)/i);
    assert.match(
      migration,
      /where status = 'in_progress'/i,
      "partial - a student must be able to finish a mock and sit it again"
    );
  });

  test("losing the race resumes the winner instead of failing", () => {
    const fn = mockSession.slice(
      mockSession.indexOf("export async function startOrResumeSession"),
      mockSession.indexOf("export async function startCurrentModule")
    );
    assert.match(fn, /23505/, "the unique_violation has to be recognised");
    // The point of the whole fix: both taps end up on ONE attempt. A 23505
    // that threw would just move the bug from "two sessions" to "Start is
    // broken when you tap it twice".
    assert.match(
      fn,
      /winnerId/,
      "the request that lost must read back and return the session that won"
    );
    // An unexplained 23505 must still surface. Swallowing every error here
    // would hide a genuinely broken insert behind a made-up session id.
    assert.match(fn, /if \(!winnerId\) throw createErr/);
  });

  test("the first module row tolerates both taps arriving", () => {
    const fn = mockSession.slice(
      mockSession.indexOf("export async function startOrResumeSession"),
      mockSession.indexOf("export async function startCurrentModule")
    );
    // The loser now holds the winner's session id, and the winner may not
    // have written seq 1 yet. A plain insert would throw at whoever is second.
    assert.match(fn, /ignoreDuplicates: true/);
    assert.match(fn, /onConflict: "session_id,seq"/);
  });
});

describe("one module per slot in a mock", () => {
  // mock_modules is keyed in the app by (mock_id, section, module_no, variant)
  // and BOTH reads of it end in .single() - startOrResumeSession's first-module
  // lookup and the adaptive routing to the next one. PostgREST answers
  // .single() with an error when the filter matches two rows, so a duplicate
  // slot does not degrade a mock, it breaks it outright for every student who
  // tries to start or advance through it, with no self-heal path.
  //
  // Nothing prevented one: scripts/generate-mock.ts writes these rows, and
  // re-running a generator or patching content by hand are ordinary
  // operations. Checked before writing: 30 modules live, 0 duplicate tuples.
  const migration = readFileSync(
    path.join(ROOT, "supabase/migrations/20260906260000_one_module_per_slot_in_a_mock.sql"),
    "utf8"
  );

  test("the slot is unique in the database", () => {
    assert.match(migration, /create unique index/i);
    assert.match(migration, /\(mock_id, section, module_no, variant\)/);
  });

  test("it is not partial - every module occupies a real slot", () => {
    // Unlike the session indexes, there is no status here that makes an older
    // row stop counting. Two rows for one slot are always wrong.
    assert.doesNotMatch(migration, /\bwhere\b/i);
  });
});
