import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { AdminRefusal, runAdminAction } from "../src/lib/admin-result";

// THE OWNER CANNOT READ CODE, AND THE APP KEPT SPEAKING TO HIM IN CODE.
//
// The admin modules are full of sentences written for him:
//
//     throw new Error("That question belongs to a different section.");
//     throw new Error("Can't delete this question - students have already answered it.");
//
// and every admin screen catches them with `e instanceof Error ? e.message`.
// In development that reads perfectly. In production none of it arrives: Next
// strips the message from an error thrown out of a server action before it
// reaches the browser, on purpose, so an app cannot leak internals by
// accident. What the owner saw instead was a masked placeholder or a minified
// React error - which, to someone who cannot read code, says only "broken".
//
// Next's own guidance is the fix, and it is the whole design here: "model
// expected errors as return values rather than using try/catch blocks or
// throwing errors". A returned value always survives the round trip.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

describe("a refusal reaches the owner; a bug does not reach him as jargon", () => {
  test("a refusal comes back as its own words", () => {
    // This is the case the owner actually hit.
    return runAdminAction(async () => {
      throw new AdminRefusal("That question belongs to a different section.");
    }).then((result) => {
      assert.equal(result.ok, false);
      assert.equal(
        result.ok === false && result.message,
        "That question belongs to a different section."
      );
    });
  });

  test("success is a value too, not the absence of an exception", async () => {
    let ran = false;
    const result = await runAdminAction(async () => {
      ran = true;
    });
    assert.equal(ran, true);
    assert.deepEqual(result, { ok: true });
  });

  test("an action that did more than was asked can say so in one sentence", async () => {
    const note = "Saved. 2 earlier answers were marked again.";
    assert.deepEqual(await runAdminAction(async () => note), { ok: true, note });
  });

  test("a raw database error never reaches the screen", async () => {
    // The exact string Postgres produces for a foreign-key violation. It names
    // a table and a constraint and tells the owner nothing except that the
    // panel is broken - past-papers-admin.ts's own comment says so.
    const result = await runAdminAction(async () => {
      throw new Error(
        'update or delete on table "past_paper_questions" violates foreign key constraint "past_paper_attempts_question_id_fkey"'
      );
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.doesNotMatch(result.message, /foreign key|constraint|past_paper_attempts/);
    // And it still says something a person can act on.
    assert.match(result.message, /nothing was changed/i);
    assert.match(result.message, /bug report/i);
  });

  test("a thrown non-Error is handled rather than crashing the handler", async () => {
    // Supabase rejects with a plain object, not an Error instance.
    const result = await runAdminAction(async () => {
      throw { code: "23505", message: "duplicate key value violates unique constraint" };
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.doesNotMatch(result.message, /23505|unique constraint/);
  });
});

describe("the past-paper actions return their refusals instead of throwing them", () => {
  const lib = read("src/lib/past-papers-admin.ts");
  const editor = read("src/components/admin/PastPaperEditor.tsx");

  test("every deliberate refusal is an AdminRefusal", () => {
    // A plain `throw new Error` here is a message that will not arrive.
    assert.doesNotMatch(lib, /throw new Error\(/);
    assert.ok(
      (lib.match(/throw new AdminRefusal\(/g) ?? []).length >= 15,
      "the module's authored refusals must all be the kind that survives"
    );
  });

  test("all six mutating actions hand back a result", () => {
    for (const name of [
      "createPastPaper",
      "deletePastPaper",
      "createPastPaperSection",
      "deletePastPaperSection",
      "savePastPaperQuestion",
      "deletePastPaperQuestion",
    ]) {
      assert.match(
        lib,
        new RegExp(`export async function ${name}\\([^)]*\\): Promise<AdminResult>`),
        `${name} must return a result the browser can read`
      );
    }
  });

  test("the editor reads the message instead of the exception", () => {
    // The old shape. Leaving even one of these behind means one screen in the
    // panel still shows framework text.
    assert.doesNotMatch(editor, /e instanceof Error \? e\.message/);
    assert.ok(
      (editor.match(/if \(!result\.ok\)/g) ?? []).length >= 6,
      "every call site has to look at the outcome"
    );
  });
});

describe("the three destructive controls need a second tap", () => {
  const editor = read("src/components/admin/PastPaperEditor.tsx");

  test("delete sitting, delete section and delete question are all confirmed", () => {
    assert.match(editor, /function ConfirmDelete\(/);
    assert.equal(
      (editor.match(/<ConfirmDelete/g) ?? []).length,
      3,
      "a sitting, a section and a question are the three things that vanish outright"
    );
  });

  test("the confirmation names what is about to be destroyed", () => {
    // "Are you sure?" is a question nobody reads. The paper's title, the
    // section and the question number are what make the second tap a decision
    // rather than a reflex.
    assert.match(editor, /Delete "\$\{paper\.title\}"\?/);
    // NAMED FROM THE SUBJECT, NOT FROM THE SECTION. This assertion used to
    // pin `section.section === "math" ? "Math" : "Reading"`, and that ternary
    // only has two answers because 'rw' used to mean one test. Since Writing
    // and Language became its own subject, a Writing section was confirmed
    // away as "the Reading section" - caught on the live site while deleting
    // a real one. The row above it already reads SUBJECT_LABEL; the sentence
    // that destroys the thing has to agree with the row that named it.
    assert.match(editor, /Delete the \$\{SUBJECT_LABEL\[section\.subject\]\} section\?/);
    assert.doesNotMatch(
      editor,
      /section\.section === "math" \? "Math" : "Reading"/,
      "the two-answer ternary cannot describe three subjects"
    );
    assert.match(editor, /Delete question \$\{question\.position\}\?/);
  });

  test("the confirm step is a different button, not the same one twice", () => {
    // Re-tapping the same pixel is not a confirmation, it is a double tap -
    // which on a phone is exactly what the student-side WordCard fix was
    // about. The armed state offers Delete and Keep as new controls.
    const fn = editor.slice(editor.indexOf("function ConfirmDelete("));
    assert.match(fn.slice(0, 2000), /Keep/);
    assert.match(fn.slice(0, 2000), /setArmed\(false\)/);
    // Still a real touch target in both states.
    assert.ok((fn.slice(0, 2000).match(/min-h-11/g) ?? []).length >= 2);
  });
});

describe("the whole admin panel speaks in sentences now, not just past papers", () => {
  // The same failure existed in all three admin modules. Fixing one and
  // leaving the others means the owner learns that SOME screens explain
  // themselves and some do not, which is worse than a consistent failure.
  // admin.ts joined this list on 2026-09-07. It was the one admin module the
  // enumeration never covered, so the accounts screen kept throwing its two
  // refusals - "Mentors can only edit student accounts." and "You can't revoke
  // your own developer access." - straight through a boundary that replaces
  // them with framework text in production. The staff member saw "An error
  // occurred in the Server Components render" and had no idea they had been
  // refused, let alone why.
  const modules = ["past-papers-admin.ts", "courses-admin.ts", "mocks-admin.ts", "admin.ts"];
  const editors = ["PastPaperEditor.tsx", "CourseEditor.tsx", "MockEditor.tsx"];

  for (const libFile of modules) {
    test(`${libFile} has no un-survivable throws left`, () => {
      const src = read(`src/lib/${libFile}`);
      assert.doesNotMatch(
        src,
        /throw new Error\(/,
        "a plain Error thrown from a server action loses its message in production"
      );
      assert.match(src, /runAdminAction/);
    });
  }

  for (const editor of editors) {
    test(`${editor} reads outcomes instead of exceptions`, () => {
      const src = read(`src/components/admin/${editor}`);
      assert.doesNotMatch(src, /instanceof Error \? (?:e|err)\.message/);
      assert.match(src, /if \(!result\.ok\)/);
    });
  }

  test("a double-tapped Add quiz says what happened", () => {
    // course_quizzes has unique (course_id), and the form only re-renders
    // after revalidation - so the second tap violated it and the owner saw
    // 'duplicate key value violates unique constraint
    // "course_quizzes_course_id_key"'.
    const src = read("src/lib/courses-admin.ts");
    const fn = src.slice(src.indexOf("async function createQuizImpl"));
    assert.match(fn.slice(0, 1400), /error\?\.code === "23505"/);
    assert.match(fn.slice(0, 1400), /This course already has a quiz\./);
  });
});

describe("a wrong role is a refusal, not a system failure", () => {
  // REGRESSION from this session's own admin refactor, found by attacking it.
  // requireRole threw a plain Error("Access denied"), which runAdminAction
  // then sorted into the UNEXPECTED branch - so the single most likely refusal
  // a mentor will ever hit told them "Something went wrong on our side... send
  // a bug report" about access control that was working perfectly. That
  // teaches staff to file bug reports about correct behaviour.
  //
  // The lib-level test above only checks the admin modules, so it could never
  // have caught this: the throw is one file upstream, in the shared guard.
  const guard = read("src/lib/require-role.ts");

  test("the shared guard refuses in words the caller can show", () => {
    assert.match(guard, /throw new AdminRefusal\(/);
    assert.doesNotMatch(guard, /throw new Error\("Access denied"\)/);
  });

  test("and says nothing about who they are or what exists", () => {
    // Not which role is required, not whether the target even exists. A
    // refusal is not a place to describe the system.
    assert.match(guard, /You do not have permission to do that\./);
    assert.doesNotMatch(guard, /AdminRefusal\([^)]*\$\{/);
  });

  test("it is still a throw, so no call site can forget to check it", () => {
    // Deliberately NOT converted to a return value. This guard runs deep
    // inside helpers; making it returnable would mean every caller could
    // ignore it, which is the one thing authorization must never allow.
    assert.match(guard, /export async function requireRole/);
    assert.doesNotMatch(guard, /return \{ ok: false/);
  });
});

describe("the confirmation fits on a phone, including its cancel button", () => {
  // REGRESSION IN THE FIX ITSELF, found by a hostile mobile sweep of today's
  // own changes. The first version rendered the armed state inline inside a
  // shrink-0 flex span in a row that could not wrap. Computed at 360px the
  // content came to roughly 380px against 336px available - and
  // AppShellClient wraps the app in overflow-hidden precisely because
  // overflow here is CLIPPED rather than scrollable. The element pushed off
  // the edge is the last one in the row: "Keep".
  //
  // A confirmation whose cancel button cannot be reached on a phone is worse
  // than no confirmation, because the only reachable option is the
  // destructive one.
  const editor = read("src/components/admin/PastPaperEditor.tsx");
  // Bounded to the component, not to a fixed number of characters: a 3000-char
  // window from ConfirmDelete runs past its closing brace into the FIELD
  // constant, which also contains min-h-11 - so the touch-target count below
  // was counting a text input.
  const confirmDelete = editor.slice(
    editor.indexOf("function ConfirmDelete("),
    editor.indexOf("const FIELD =")
  );

  test("the armed state takes a line of its own", () => {
    assert.match(confirmDelete, /className="flex w-full flex-wrap items-center justify-end gap-2"/);
  });

  test("every row that holds one can wrap", () => {
    // w-full only drops to its own line if the parent is allowed to wrap.
    // All three call sites, or the fix works nowhere.
    assert.doesNotMatch(
      editor,
      /<span className="flex shrink-0 gap-2">/,
      "the question row's action group must be able to shrink and wrap"
    );
    const wrapRows = (editor.match(/flex flex-wrap items-center justify-between gap-3/g) ?? []).length;
    assert.ok(wrapRows >= 2, `expected the two can-be-deleted rows to wrap, found ${wrapRows}`);
    assert.match(editor, /<li className="flex flex-wrap items-center justify-between gap-3/);
  });

  test("the sentence naming what dies is full size and full contrast", () => {
    // It was text-xs text-text-2 - 12px, dimmed - for the one sentence that
    // has to be read before an irreversible tap. WordCard's equivalent, which
    // this is modelled on, uses text-sm text-text.
    assert.match(confirmDelete, /className="mr-auto text-sm text-text">\{confirm\}/);
  });

  test("both buttons in the armed state are real touch targets", () => {
    assert.equal((confirmDelete.match(/min-h-11/g) ?? []).length, 2);
  });
});

// ---------------------------------------------------------------------------
// THE BUG REPORTS SCREEN IS HOW THE OWNER FINDS OUT ANYTHING IS WRONG.
//
// He cannot read code and cannot debug. This screen, and the email Resend
// sends alongside it, are his entire diagnostic surface - so a report that
// silently fails to appear on it is not a cosmetic problem, it is the failure
// of the one channel students have for telling him the site is broken.
//
// listBugReports selected with no .range(). PostgREST caps an unbounded select
// at 1000 rows and reports no error at all, so the 1001st report onwards
// simply would not exist as far as the screen is concerned. Ordered
// created_at DESC the rows dropped are the OLDEST, which is the direction that
// hides an unresolved report rather than a new one. The number on the admin
// home is counted in Postgres, so it would still be right, and the list would be
// short of it without saying why.
//
// The same select also fans out to profiles to put a name against each report,
// and that read was unbounded in the same way.

describe("every bug report a student files reaches the owner's screen", () => {
  const admin = read("src/lib/admin.ts");
  const listing = admin.slice(
    admin.indexOf("export async function listBugReports"),
    admin.indexOf("export", admin.indexOf("export async function listBugReports") + 10)
  );

  test("the reports themselves are paged", () => {
    assert.ok(listing.length > 0, "listBugReports not found");
    assert.ok(listing.includes("fetchAllRows"), "bug_reports select must page");
    assert.ok(listing.includes(".range(from, to)"), "bug_reports select must use .range");
  });

  test("the reporter lookup is paged too", () => {
    // One page of reports can name more than 1000 distinct students only in
    // theory, but this read is capped by the same rule and failing it would
    // blank the reporter's name rather than the report - which reads on screen
    // as a report from nobody.
    const profiles = listing.slice(listing.indexOf('from("profiles")'));
    assert.ok(profiles.length > 0, "profiles lookup not found");
    assert.ok(profiles.includes(".range(from, to)"), "profiles lookup must page");
  });

  // MEASURED, not assumed: on 2026-09-08 past_paper_questions held 424 rows
  // (npm run verify-past-papers), so this read is 576 rows short of the cap
  // and is NOT truncating today. It is paged anyway because the failure mode
  // is silent and the trigger is the owner doing exactly what he is supposed
  // to do - importing more papers. Worse, the query orders by position across
  // EVERY section at once, so the rows a cap would drop are the high-numbered
  // questions of every paper: each one would appear to simply end early, on
  // the screen he would use to check that an import had worked.
  test("the past-paper admin listing is paged before it needs to be", () => {
    const papers = read("src/lib/past-papers-admin.ts");
    const listing = papers.slice(papers.indexOf("export async function listPastPapersAdmin"));
    const fn = listing.slice(0, listing.indexOf("export ", 40));
    assert.ok(fn.includes("fetchAllRows"), "past_paper_questions must page");
    assert.ok(fn.includes(".range(from, to)"), "past_paper_questions must use .range");
  });

  test("paging is ordered by something unique, so no page repeats or skips a row", () => {
    // .range() pages a SORT, not a snapshot. Ordering only by created_at
    // leaves rows created in the same millisecond in an undefined order
    // between one page request and the next, so a row can appear twice or
    // never. The primary key breaks every tie.
    assert.ok(
      /order\("created_at",\s*\{\s*ascending:\s*false\s*\}\)[\s\S]{0,120}order\("id"/.test(listing),
      "created_at ordering needs a unique tiebreak"
    );
  });
});
