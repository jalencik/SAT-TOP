import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  MOCK_BLUEPRINT,
  QUESTIONS_PER_MOCK,
  blueprintDemand,
  mockBlueprintSpec,
} from "@/lib/mock-blueprint";

// WHY THE EXAM BLUEPRINT HAD TO LEAVE THE SCRIPTS FOLDER.
//
// The owner can create a mock's NAME in the admin panel and nothing else. The
// six parts it needs - Reading and Writing 1, 2-easy, 2-hard, and the same for
// Maths - came only from `scripts/generate-mock.ts`, a command he cannot run.
// So every mock he made was permanently unpublishable, and the Mocks screen
// told him to run a file.
//
// The reason a button could not simply be added is worth writing down, because
// it is the whole justification for this module existing: the domain tables,
// the per-difficulty split and the 32/35 minute limits lived ONLY inside that
// script, as module-scope constants next to a module-scope `main()` call and a
// `process.loadEnvFile(".env.local")`. Importing it would have generated a
// whole extra mock as a side effect. Copying it into a Server Action would
// have made a SECOND copy of the exam blueprint - and the copy students
// actually sit would then be the one nobody checks against College Board's
// specification. Two blueprints that can drift is a worse bug than no button.
//
// So the blueprint moved here, to one file that holds no client, reads no
// environment and performs no I/O - which is exactly why this test can import
// it under --conditions=react-server. The script and the Server Action are now
// both thin callers of it.
//
// The last test in this file is the one that matters most: it fails if the
// script ever grows its own copy back.

const ROOT = path.join(import.meta.dirname, "..");
// core.autocrlf=true, and several assertions below span lines.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("the blueprint describes one real Digital SAT", () => {
  test("six parts, and exactly the six the exam has", () => {
    // A Digital SAT is two sections of two modules. Module 2 exists twice
    // because it is adaptive - a student sits the easier or the harder one
    // depending on module 1, so both have to be built up front.
    const shape = MOCK_BLUEPRINT.map((m) => `${m.section}/${m.moduleNo}/${m.variant}`);
    assert.deepEqual(shape, [
      "rw/1/base",
      "rw/2/easy",
      "rw/2/hard",
      "math/1/base",
      "math/2/easy",
      "math/2/hard",
    ]);
  });

  test("each module carries the real question count", () => {
    // 27 Reading and Writing, 22 Maths. These are the College Board counts;
    // if one of them changes the exam is no longer the exam.
    for (const m of MOCK_BLUEPRINT) {
      const total = m.picks.reduce((n, p) => n + p.count, 0);
      assert.equal(
        total,
        m.section === "rw" ? 27 : 22,
        `${m.section} module ${m.moduleNo} (${m.variant}) totals ${total}`
      );
    }
  });

  test("each module carries the real time limit", () => {
    for (const m of MOCK_BLUEPRINT) {
      assert.equal(m.timeLimitSec, m.section === "rw" ? 32 * 60 : 35 * 60);
    }
  });

  test("a whole mock is 147 questions", () => {
    // 3 x 27 + 3 x 22. Stated as a constant because the admin screen has to
    // tell the owner how many questions a build will consume before he presses
    // the button, and a number computed in two places is a number that drifts.
    const counted = MOCK_BLUEPRINT.reduce(
      (n, m) => n + m.picks.reduce((k, p) => k + p.count, 0),
      0
    );
    assert.equal(counted, 147);
    assert.equal(QUESTIONS_PER_MOCK, 147);
  });

  test("module 1 spans all three difficulties; module 2 splits easy and hard", () => {
    // The adaptive rule: the first module is mixed, the second is either the
    // easier half (E+M) or the harder half (M+H). A module 2 that still
    // contained all three would not be adaptive at all.
    for (const m of MOCK_BLUEPRINT) {
      const seen = new Set(m.picks.filter((p) => p.count > 0).map((p) => p.difficulty));
      if (m.variant === "base") assert.deepEqual([...seen].sort(), ["E", "H", "M"]);
      if (m.variant === "easy") assert.deepEqual([...seen].sort(), ["E", "M"]);
      if (m.variant === "hard") assert.deepEqual([...seen].sort(), ["H", "M"]);
    }
  });

  test("every pick names a domain and a positive count", () => {
    for (const m of MOCK_BLUEPRINT) {
      for (const p of m.picks) {
        assert.ok(p.domain.length > 0, "a pick with no domain would match every question");
        assert.ok(p.count > 0, `${m.section}/${m.variant} ${p.domain} ${p.difficulty} has count ${p.count}`);
      }
    }
  });
});

describe("the demand table the admin screen counts headroom with", () => {
  test("it totals the same 147 questions", () => {
    const demand = blueprintDemand();
    const total = demand.reduce((n, d) => n + d.count, 0);
    assert.equal(total, QUESTIONS_PER_MOCK);
  });

  test("it collapses the six modules into one row per bucket", () => {
    // The pool is shared across modules, so "how many more mocks can I build"
    // is answered per (section, domain, difficulty) - not per module. Reading
    // and Writing has 4 domains, Maths has 4; module 1 uses 3 difficulties and
    // module 2 uses 2 of them, so every bucket is reachable.
    const demand = blueprintDemand();
    const keys = demand.map((d) => `${d.section}|${d.domain}|${d.difficulty}`);
    assert.equal(new Set(keys).size, keys.length, "a bucket is listed twice");
    assert.equal(keys.length, 24, "4 domains x 3 difficulties x 2 sections");
  });

  test("Standard English Conventions at medium is the tightest bucket", () => {
    // Not an arbitrary assertion: measured against the live bank on
    // 2026-09-10, this bucket had 46 unused questions and needs 9 per mock,
    // making it the first to run dry and therefore the one whose name the
    // refusal message has to be able to print. If the blueprint ever changes
    // so that it is no longer 9, the headroom figure shown to the owner
    // changes with it and this test should be re-read, not deleted.
    const demand = blueprintDemand();
    const sec = demand.find(
      (d) => d.section === "rw" && d.domain === "Standard English Conventions" && d.difficulty === "M"
    );
    assert.ok(sec, "the bucket is missing from the demand table");
    assert.equal(sec.count, 9);
  });
});

describe("the spec handed to the database", () => {
  test("it is plain JSON, so it can cross into Postgres unchanged", () => {
    const spec = mockBlueprintSpec();
    assert.deepEqual(JSON.parse(JSON.stringify(spec)), spec, "the spec is not round-trippable as JSON");
  });

  test("it carries everything a module row needs", () => {
    // The database function builds mock_modules straight from this, so a
    // missing field here becomes a NOT NULL violation at build time rather
    // than a type error at compile time.
    for (const m of mockBlueprintSpec()) {
      for (const field of ["section", "module_no", "variant", "time_limit_sec", "picks"]) {
        assert.ok(field in m, `the spec module is missing ${field}`);
      }
    }
  });
});

describe("there is only one blueprint", () => {
  test("the generator script no longer declares its own domain tables", () => {
    // THE POINT OF THIS WHOLE MODULE. Two copies of the exam blueprint is the
    // failure that made a button unsafe to add: the copy students actually sit
    // would be whichever one the Server Action used, and nobody would be
    // checking that one against the specification.
    const script = read("scripts/generate-mock.ts");
    assert.doesNotMatch(
      script,
      /const\s+RW_DOMAINS\s*[:=]/,
      "the script has grown its own domain table back - the blueprint is duplicated again"
    );
    assert.doesNotMatch(
      script,
      /const\s+MATH_DOMAINS\s*[:=]/,
      "the script has grown its own domain table back - the blueprint is duplicated again"
    );
    assert.doesNotMatch(
      script,
      /const\s+MODULES\s*[:=]/,
      "the script has grown its own module list back - the blueprint is duplicated again"
    );
  });

  test("the generator script imports the shared blueprint instead", () => {
    const script = read("scripts/generate-mock.ts");
    assert.match(
      script,
      /from\s+"[^"]*mock-blueprint"/,
      "the script must build from the same blueprint the admin button uses"
    );
  });

  test("the 32 and 35 minute limits appear in the blueprint and nowhere else", () => {
    const script = read("scripts/generate-mock.ts");
    assert.doesNotMatch(script, /32\s*\*\s*60/, "a second copy of the Reading and Writing time limit");
    assert.doesNotMatch(script, /35\s*\*\s*60/, "a second copy of the Maths time limit");
  });

  test("the blueprint module pulls in no client and no environment", () => {
    // It is imported by a Server Action, by a script, and by this test under
    // --conditions=react-server. Anything that reads process.env or builds a
    // Supabase client here would break at least one of those three.
    //
    // Scanned with comments stripped, because the file's own docblock explains
    // this rule by naming the very things it forbids - and an assertion that
    // cannot tell code from prose fails on a file that documents itself well.
    const src = stripComments(read("src/lib/mock-blueprint.ts"));
    assert.doesNotMatch(src, /createServerSupabaseClient|createClient|@supabase/);
    assert.doesNotMatch(src, /process\.env|loadEnvFile/);
    assert.doesNotMatch(src, /"use client"/);
  });
});
