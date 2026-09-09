import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE MOCKS SCREEN TOLD ITS ONLY USER TO RUN A SCRIPT HE CANNOT RUN.
//
// One person uses /app/admin/mocks. He cannot read code and does not have a
// terminal. The screen used to answer him with:
//
//     "Its six modules (R&W and Math, adaptive easy/hard) come from
//      scripts/generate-mock.ts"
//     "Can't publish - missing modules: R&W module 2 (easy), ...
//      Run scripts/generate-mock.ts or add them directly before publishing."
//
// Both sentences are true and both are useless to him: they name a filename
// as the next step, so a mock he creates here is permanently unpublishable and
// the panel reads as broken. Nothing in the code stopped a filename from being
// put in front of him, so nothing stopped it coming back.
//
// These assertions read SOURCE TEXT, the same way tests/copy.test.ts and
// tests/admin-ux.test.ts do: this suite runs under
// `node --conditions=react-server`, where a client component or a page module
// cannot be imported, and src/lib/mocks-admin.ts is a "use server" module whose
// own imports ("@/lib/supabase/server", "next/cache") do not resolve here.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf is true in this repo and both source files under test are CRLF
// on disk. Every assertion below slices or matches against line-shaped
// patterns, so normalise first - otherwise ">Difficulty<" is really
// ">Difficulty\r<" and the match silently misbehaves.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

// Comments here quote the old copy while explaining why it changed, and the
// code comments deliberately DO name the script for whoever maintains this.
// Only what reaches the screen is under test.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const EDITOR = "src/components/admin/MockEditor.tsx";
const ACTIONS = "src/lib/mocks-admin.ts";
const PAGE = "src/app/app/admin/mocks/page.tsx";
const SCREENS = [EDITOR, ACTIONS, PAGE];

describe("no sentence on the Mocks admin screen names a script or a file", () => {
  // Each of these is a shape the old copy actually used, or the obvious next
  // way someone would reach for the same shortcut.
  const NAMES_SOMETHING_HE_CANNOT_RUN: [RegExp, string][] = [
    [/scripts\//, "a path into the scripts folder"],
    [/generate-mock/, "the generator's filename"],
    [/\.tsx?\b/, "a .ts/.tsx filename"],
    [/npx\b/, "an npx command"],
    [/npm run\b/, "an npm script"],
    [/\bterminal\b/i, "the terminal"],
    [/\bcommand line\b/i, "the command line"],
  ];

  for (const screen of SCREENS) {
    test(`${screen} speaks English to him`, () => {
      const visible = stripComments(read(screen));
      for (const [pattern, what] of NAMES_SOMETHING_HE_CANNOT_RUN) {
        assert.doesNotMatch(visible, pattern, `${screen} still puts ${what} in front of him`);
      }
    });
  }
});

describe("the words on the screen are the owner's words, not the schema's", () => {
  test("an empty mock says what that means for a student", () => {
    const editor = stripComments(read(EDITOR));
    assert.match(editor, /This mock has no questions yet, so students cannot sit it\./);
    // The old line. "Not playable" is a developer's word for it.
    assert.doesNotMatch(editor, /not playable/i);
  });

  test("the table headers are Part and Difficulty, not Module and Variant", () => {
    const editor = read(EDITOR);
    assert.match(editor, />\s*Part\s*</, "no Part column header");
    assert.match(editor, />\s*Difficulty\s*</, "no Difficulty column header");
    assert.doesNotMatch(editor, />\s*Module\s*</, "still a Module column header");
    assert.doesNotMatch(editor, />\s*Variant\s*</, "still a Variant column header");
  });

  test("the database's own values never reach the screen raw", () => {
    const editor = stripComments(read(EDITOR));
    // 'base' | 'easy' | 'hard' used to be printed straight out of the row with
    // a CSS capitalize, so the owner read the column as "Base / Easy / Hard".
    assert.doesNotMatch(editor, /capitalize/, "a raw column value is still being CSS-capitalised");
    for (const label of ["Standard", "Easier", "Harder"]) {
      assert.match(editor, new RegExp(`"${label}"`), `no plain-English label for ${label}`);
    }
    // kind: 'generated' | 'manual' read as "Auto-generated" / "Manual", which
    // says nothing about where the questions came from.
    assert.doesNotMatch(editor, /Auto-generated/);
    assert.doesNotMatch(editor, /"Manual"/);
  });

  test("a module is called a part everywhere he can see one", () => {
    const editor = stripComments(read(EDITOR));
    // The identifiers (mock.modules, ModuleTable, AdminMock["modules"]) are
    // code and stay. What must not survive is the word reaching him inside a
    // rendered sentence - the summary line under every mock's title read
    // "Manual · 6 modules", and the add-a-mock hint said "its six modules".
    assert.doesNotMatch(editor, /\bmodule\{/, "the summary line still counts modules at him");
    assert.doesNotMatch(editor, /six modules/i);
    assert.match(editor, /\bpart\{/, "the summary line does not count parts");
  });
});

describe("the screen explains what the buttons actually do", () => {
  test("Unpublish says the three things the code comment promises", () => {
    // Pinned to the comment in mocks-admin.ts that documents the real
    // behaviour. If unpublishing ever stops parking attempts, that comment is
    // what gets rewritten - and this test then points at the screen copy that
    // is now lying to him.
    const actions = read(ACTIONS);
    assert.match(actions, /PARKED/, "the unpublish comment no longer describes parking");
    assert.match(actions, /carry on where it stopped/);

    const editor = stripComments(read(EDITOR));
    assert.match(editor, /takes this mock off the students/, "the screen never says it disappears");
    assert.match(editor, /can still finish it/, "the screen never says a part in progress survives");
    assert.match(editor, /nothing is lost/i, "the screen never says nothing is lost");
    assert.match(editor, /carries on where they stopped/, "the screen never says publishing resumes them");
  });

  test("the delete confirmation says what is lost and what is not", () => {
    const editor = stripComments(read(EDITOR));
    assert.match(editor, /stay in the question bank/, "does not say the questions survive");
    assert.match(editor, /already sat this mock/, "does not say a sat mock cannot be deleted");
    // The old confirm was "Delete X and all its modules?" - schema words, and
    // silent about the one case where SAT TOP refuses.
    assert.doesNotMatch(editor, /and all its modules/);
  });
});

describe("the publish refusal tells him what is wrong in English", () => {
  test("it names the six parts the way he would", () => {
    const actions = stripComments(read(ACTIONS));
    for (const label of [
      "Reading and Writing part 1",
      "Reading and Writing part 2 (easier)",
      "Reading and Writing part 2 (harder)",
      "Math part 1",
      "Math part 2 (easier)",
      "Math part 2 (harder)",
    ]) {
      assert.match(actions, new RegExp(label.replace(/[()]/g, "\\$&")), `no label for ${label}`);
    }
    // The old refusal, built out of column values: "R&W module 2 (easy)".
    assert.doesNotMatch(actions, /module \$\{/);
    assert.doesNotMatch(actions, /missing modules/i);
  });

  test("it still refuses - the guard is copy work, not a loosened check", () => {
    const actions = stripComments(read(ACTIONS));
    assert.match(actions, /requireStaffAdmin\(\)/);
    assert.match(actions, /REQUIRED_SLOTS/);
    assert.match(actions, /throw new AdminRefusal\(/);
    // One guard per exported action, always. The exported functions are thin
    // wrappers and the guard sits in the Impl they call, so the counts match
    // one-for-one; an action added without a guard tips the balance and fails
    // here rather than shipping an unguarded write.
    const exported = actions.match(/export async function \w+/g) ?? [];
    assert.ok(exported.length >= 5, `only ${exported.length} exported actions found`);
    const guards = actions.match(/await requireStaffAdmin\(\)/g) ?? [];
    assert.ok(
      guards.length >= exported.length,
      `${exported.length} exported actions but only ${guards.length} requireStaffAdmin guards`
    );
  });
});

describe("adding the first mock looks like it worked", () => {
  test("the form closes after a successful add", () => {
    const editor = read(EDITOR);
    // The bug: the submit handler read the mocks prop it was rendered with,
    // which is the PRE-refresh list. After adding the very first mock that is
    // still [], so the form re-opened itself and the screen looked unchanged.
    assert.doesNotMatch(
      editor,
      /setAddingNew\(mocks\.length === 0\)/,
      "the submit handler still reads the stale mocks prop"
    );
    assert.match(editor, /setAddingNew\(false\)/, "the form is never closed on success");
    // The initial state may legitimately still read the prop - it is fresh then.
    assert.match(editor, /useState\(mocks\.length === 0\)/);
  });
});

describe("every control on the screen is still tappable at 375px", () => {
  test("no button lost its 44px minimum", () => {
    const editor = read(EDITOR);
    const buttons = editor.split("<button").slice(1);
    assert.ok(buttons.length >= 5, `only ${buttons.length} buttons found`);
    for (const button of buttons) {
      // Not the first ">" - every one of these has an arrow function in its
      // onClick, so ">" lands inside "() =>" long before the tag closes.
      const className = button.match(/className="([^"]*)"/);
      assert.ok(className, `a button has no literal className: ${button.slice(0, 120)}`);
      assert.match(className[1], /min-h-11/, `a button lost min-h-11: ${className[1]}`);
    }
  });
});
