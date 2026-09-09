import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { mentorSubject } from "@/lib/roles";

// EVERY "ADD SECTION" CLICK IN THE ADMIN PANEL FAILED.
//
// Migration 20260909120000 added past_paper_sections.subject as NOT NULL with
// no default, and a CHECK that the two columns agree:
//
//     (section = 'math' and subject = 'math')
//     or (section = 'rw' and subject in ('reading', 'writing'))
//
// createPastPaperSection never wrote a subject. So the insert violated NOT
// NULL every single time, runAdminAction turned the Postgres error into
// "Something went wrong on our side and nothing was changed. Try again..." -
// and the owner, who cannot read code, was told to retry an action that could
// never succeed.
//
// Two smaller failures shared the same root. The section id was
// `${pastPaperId}-${section}`, so the second English passage in a sitting
// claimed the first one's primary key - and a paper SAT has NINE English
// passages, five Reading and four Writing and Language. And the admin list
// labelled a section by `section`, which cannot tell those two tests apart, so
// every imported Writing and Language passage read "Reading" on the screen the
// owner uses to check an import.
//
// A "use server" module may only export async functions, so its decision
// tables cannot be imported here and are read out of the source instead - the
// same way tests/copy.test.ts, tests/seo.test.ts and tests/data-writes.test.ts
// read theirs. What IS behavioural is what the tables are then checked
// against: the real CHECK constraint parsed out of the migration, and
// mentorSubject() imported from @/lib/roles.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true, so most files on disk are CRLF. Every slice and every
// multi-line match below would silently mean something else without this.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

const lib = read("src/lib/past-papers-admin.ts");
const editor = read("src/components/admin/PastPaperEditor.tsx");
const migration = read(
  "supabase/migrations/20260909120000_writing_and_language_needs_its_own_subject.sql"
);
const importer = read("scripts/import-past-papers.ts");

const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const libCode = stripComments(lib);
const editorCode = stripComments(editor);

// The body of `const NAME = ... { ... }` in a source file, as text.
function tableBody(src: string, name: string): string {
  const start = src.indexOf(`const ${name}`);
  assert.notEqual(start, -1, `${name} is not in past-papers-admin.ts any more`);
  const open = src.indexOf("{", start);
  const close = src.indexOf("};", open);
  assert.ok(open !== -1 && close > open, `${name} is not a table literal`);
  return src.slice(open + 1, close);
}

// ---------------------------------------------------------------------------

describe("adding a section writes the subject the database demands", () => {
  test("the insert into past_paper_sections carries a subject", () => {
    const insert = libCode.slice(
      libCode.indexOf('.from("past_paper_sections").insert('),
      libCode.indexOf('.from("past_paper_sections").insert(') + 400
    );
    assert.ok(
      insert.length > 0,
      "past-papers-admin.ts no longer inserts a section at all"
    );
    assert.match(
      insert,
      /\bsubject\b/,
      "past_paper_sections.subject is NOT NULL with no default - an insert " +
        "without it fails every time, and the owner is told to try again"
    );
  });

  test("the form is asked which TEST it is, not which column value to store", () => {
    // "rw" is not a question a person can answer, and it is two tests.
    assert.match(libCode, /formData\.get\("subject"\)/);
    assert.doesNotMatch(
      libCode,
      /formData\.get\("section"\)/,
      "section is derived from subject, never sent alongside it - a browser " +
        "that sends both can send a mismatched pair straight at the CHECK"
    );
    assert.match(editorCode, /name="subject"/);
  });

  test("the three subjects the form offers are exactly the three that exist", () => {
    const body = tableBody(libCode, "SECTION_FOR_SUBJECT");
    const pairs = [...body.matchAll(/(\w+):\s*"(\w+)"/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(
      pairs.map(([subject]) => subject).sort(),
      ["math", "reading", "writing"],
      "the paper SAT is three tests: Math, Reading, Writing and Language"
    );
    for (const value of ["math", "reading", "writing"]) {
      assert.match(editorCode, new RegExp(`value="${value}"`), `the form cannot pick ${value}`);
    }
  });

  test("every pair it can produce satisfies the constraint in the migration", () => {
    // The real check, parsed out of the migration that added it - so this
    // fails if either side drifts, not only if the map does.
    const clause = migration.slice(migration.indexOf("past_paper_sections_subject_check\n  check ("));
    const allowed = new Set<string>();
    for (const m of clause.matchAll(/section = '(\w+)' and subject = '(\w+)'/g)) {
      allowed.add(`${m[2]}/${m[1]}`);
    }
    for (const m of clause.matchAll(/section = '(\w+)' and subject in \(([^)]*)\)/g)) {
      for (const s of m[2].matchAll(/'(\w+)'/g)) allowed.add(`${s[1]}/${m[1]}`);
    }
    assert.ok(allowed.size >= 3, "could not read the CHECK constraint out of the migration");

    const body = tableBody(libCode, "SECTION_FOR_SUBJECT");
    const pairs = [...body.matchAll(/(\w+):\s*"(\w+)"/g)].map((m) => [m[1], m[2]]);
    for (const [subject, section] of pairs) {
      assert.ok(
        allowed.has(`${subject}/${section}`),
        `subject "${subject}" is filed under section "${section}", which the ` +
          `database refuses - allowed: ${[...allowed].join(", ")}`
      );
    }
  });
});

// ---------------------------------------------------------------------------

describe("two English passages in one sitting cannot collide", () => {
  test("the id is no longer just the paper and the section", () => {
    assert.doesNotMatch(
      libCode,
      /`\$\{pastPaperId\}-\$\{section\}`/,
      "a sitting has five Reading and four Writing passages; this id gives " +
        "them all the same primary key"
    );
  });

  test("a passage id is numbered, the way the importer names them", () => {
    // scripts/import-past-papers.ts spells the convention out in its own
    // refusal, and all 27 imported sections are named that way. A section
    // added by hand has to be indistinguishable from an imported one.
    assert.match(importer, /"<paper>-reading-pN" or "<paper>-writing-pN"/);
    assert.match(
      libCode,
      /`\$\{pastPaperId\}-\$\{subject\}-p\$\{\w+\}`/,
      "admin-created passages must use the importer's own id shape"
    );
    assert.match(libCode, /`\$\{pastPaperId\}-math`/, "Math keeps its <paper>-math id");
  });

  test("the number is the first one not already taken, not a row count", () => {
    // Delete passage 2 of 3 and a count would hand the next one "-p3".
    assert.match(libCode, /\.eq\("past_paper_id", pastPaperId\)/);
    assert.match(libCode, /\.eq\("subject", subject\)/);
    assert.match(libCode, /taken\.has\(candidate\)/);
  });

  test("a lost race is a sentence, not a Postgres constraint name", () => {
    const fn = libCode.slice(libCode.indexOf("async function createPastPaperSectionImpl"));
    assert.match(fn.slice(0, 2600), /error\?\.code === "23505"/);
  });
});

// ---------------------------------------------------------------------------

describe("a mentor is scoped by subject, because English is two tests", () => {
  const allowedFor = (mentor: "math" | "english"): string[] => {
    const body = tableBody(libCode, "SUBJECTS_FOR_MENTOR");
    const row = new RegExp(`${mentor}:\\s*\\[([^\\]]*)\\]`).exec(body);
    assert.ok(row, `SUBJECTS_FOR_MENTOR has no row for ${mentor}`);
    return [...row[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  };

  test("an English Mentor may add Reading AND Writing and Language", () => {
    const mentor = mentorSubject("english_mentor");
    assert.equal(mentor, "english");
    const allowed = allowedFor("english");
    assert.ok(allowed.includes("reading"), "an English Mentor owns Reading");
    assert.ok(
      allowed.includes("writing"),
      "Writing and Language is an English test - scoping the mentor to " +
        "Reading alone locks them out of four passages per sitting"
    );
  });

  test("an English Mentor may not add Math, and a Math Mentor may add only Math", () => {
    assert.ok(!allowedFor("english").includes("math"));
    assert.deepEqual(allowedFor("math"), ["math"]);
    assert.equal(mentorSubject("math_mentor"), "math");
  });

  test("nobody but a mentor is scoped at all", () => {
    for (const role of ["developer", "owner"] as const) {
      assert.equal(mentorSubject(role), null);
    }
    assert.match(libCode, /if \(!mentor\) return;/);
  });

  test("the gate reads the section's subject, not its section", () => {
    const gate = libCode.slice(
      libCode.indexOf("async function requireSectionAccess"),
      libCode.indexOf("export type AdminPastPaperQuestion")
    );
    assert.match(gate, /\.select\("subject"\)/);
    assert.doesNotMatch(
      gate,
      /\.select\("section"\)/,
      "'rw' cannot tell Reading from Writing and Language"
    );
  });
});

// ---------------------------------------------------------------------------

describe("the admin list can tell Reading from Writing and Language", () => {
  test("the read asks for the subject", () => {
    const fn = libCode.slice(
      libCode.indexOf("export async function listPastPapersAdmin"),
      libCode.indexOf("function slugify")
    );
    assert.match(fn, /\.select\("id, past_paper_id, section, subject, source_page_start, source_page_end"\)/);
    assert.match(fn, /subject: s\.subject/);
  });

  test("the type it hands the editor carries the subject", () => {
    const type = libCode.slice(
      libCode.indexOf("export type AdminPastPaperSection"),
      libCode.indexOf("export type AdminPastPaper =")
    );
    assert.match(type, /subject:/);
  });

  test("the section label comes from the subject and names all three tests", () => {
    // Scoped to the row header rather than the whole file, because ONE other
    // string in this component still labels from `section`: the delete
    // confirmation, `Delete the ${section.section === "math" ? "Math" :
    // "Reading"} section?`. It has the same bug - a Writing and Language
    // section is confirmed away as "the Reading section" - but it is pinned
    // verbatim by tests/admin-ux.test.ts, so fixing it means editing that file
    // too. Recorded here so it is not lost.
    const listLabel = editorCode.slice(
      editorCode.indexOf("function SectionBlock"),
      editorCode.indexOf("· pages")
    );
    assert.doesNotMatch(
      listLabel,
      /section\.section === "math"/,
      'a Writing and Language section rendered as "Reading" on the one ' +
        "screen the owner uses to check an import"
    );
    assert.match(listLabel, /SUBJECT_LABEL\[section\.subject\]/);
    assert.match(editorCode, /writing:\s*"Writing and Language"/);
    assert.match(editorCode, /reading:\s*"Reading"/);
    assert.match(editorCode, /math:\s*"Math"/);
  });
});

// ---------------------------------------------------------------------------

describe("the words the owner actually reads", () => {
  const gone = (src: string, phrase: string, where: string) =>
    assert.ok(!src.includes(phrase), `${where} still says "${phrase}"`);

  test("the subject control asks a question a person can answer", () => {
    assert.ok(editorCode.includes("Which test is this?"));
    assert.ok(editorCode.includes("Writing and Language"));
    gone(editorCode, "Reading &amp; Writing", "the add-section form");
  });

  test("the page boxes say where the numbers come from", () => {
    assert.ok(editorCode.includes("First page in the PDF"));
    assert.ok(editorCode.includes("Last page in the PDF"));
    gone(editorCode, ">Page start<", "the add-section form");
    gone(editorCode, ">Page end<", "the add-section form");
  });

  test("a question's number is called a number", () => {
    assert.ok(editorCode.includes("Question number"));
    gone(editorCode, ">Position<", "the question form");
  });

  test("the health warning says what to do about it", () => {
    assert.ok(
      editorCode.includes(
        "Question numbers skip or repeat — every question needs its own number, 1, 2, 3 and so on."
      )
    );
    gone(editorCode, "positions have a gap or duplicate", "the section health check");
  });

  test("the empty states offer the way forward before the way out", () => {
    assert.ok(editorCode.includes("No sections yet. Add one below, or delete this sitting."));
    assert.ok(editorCode.includes("No questions yet. Add one below, or delete this section."));
    gone(editorCode, "this sitting can be deleted", "the empty sitting");
    gone(editorCode, "this section can be deleted", "the empty section");
  });

  test("the region is spelled out and the month is a list of months", () => {
    assert.ok(editorCode.includes(">International<"));
    gone(editorCode, ">INT<", "the region control");
    gone(editorCode, 'placeholder="1-12"', "the month field");
    assert.match(editorCode, /name="month"/);
    assert.match(editorCode, /MONTH_NAMES/);
    assert.match(editorCode, /"January"/);
    assert.match(editorCode, /"December"/);
  });

  test("the server's refusals name the thing and the next move", () => {
    assert.ok(
      libCode.includes(
        "That sitting could not be found. Go back to Past papers and open it again."
      )
    );
    assert.ok(
      libCode.includes("Fill in the first and last page numbers from the paper's PDF.")
    );
    assert.ok(
      libCode.includes("That question could not be found. Reload the page and try again.")
    );
    assert.ok(
      libCode.includes(
        "That question lives in another section. Open it from the section it belongs to."
      )
    );
    assert.ok(libCode.includes("Give this question a number, starting from 1."));
    for (const old of [
      '"Missing paper."',
      '"Source page range is required."',
      '"Missing question."',
      '"That question belongs to a different section."',
      '"A valid section and position are required."',
    ]) {
      gone(libCode, old, "past-papers-admin.ts");
    }
  });
});

// ---------------------------------------------------------------------------

describe("the two things that looked broken on a slow phone", () => {
  test("Add section says it is working", () => {
    const form = editorCode.slice(
      editorCode.indexOf("function AddSectionForm"),
      editorCode.indexOf("function SectionBlock")
    );
    assert.match(
      form,
      /pending \? "Adding…" : "Add section"/,
      "disabled with static text just looks dead on a slow connection"
    );
  });

  test("adding the first sitting closes the form", () => {
    // `papers` is the pre-refresh prop, so papers.length === 0 was still true
    // the moment the FIRST sitting was added - the form stayed open, blank,
    // and it looked as though nothing had happened.
    assert.doesNotMatch(
      editorCode,
      /setAddingPaper\(papers\.length === 0\)/,
      "this reads the stale prop, so the first save looks like a no-op"
    );
    assert.match(editorCode, /formEl\.reset\(\);\s*setAddingPaper\(false\)/);
  });
});
