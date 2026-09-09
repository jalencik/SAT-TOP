import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { AdminRefusal, runAdminAction } from "../src/lib/admin-result";

// THE LAST FOUR ADMIN CONTROLS THAT STILL SPOKE FRAMEWORK.
//
// src/lib/admin-result.ts exists because Next strips the message off an error
// thrown out of a server action in a production build. tests/admin-ux.test.ts
// pins that cure for the editors. Four small controls never got it, and they
// are exactly the four the owner touches most often on a bad day:
//
//     setBugReportStatus  - the bug-reports screen, his whole diagnostic surface
//     setThreadStatus     - the student inbox
//     unblockUser         - the Community moderation panel
//     resolveClientError  - the recorded-errors to-do list
//
// All four were Promise<void>, all four threw, and all four components caught
// with `err instanceof Error ? err.message`. So the refusal requireRole and
// requireAdmin write for a human - "You do not have permission to do that." -
// arrived as a paragraph of Next.js boilerplate about omitted error messages,
// in small red text, to a reader who cannot read code.
//
// Source-text assertions where the module cannot be imported: every one of
// these files is "use server" and pulls in Clerk and Supabase at import time,
// so they cannot be loaded under --conditions=react-server. That is the house
// pattern (see tests/community.test.ts and tests/admin-ux.test.ts). The
// runtime assertions below drive runAdminAction itself, which is a plain
// module and can be.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true, so most files under src arrive with \r\n. Normalised
// before any slicing or matching, or a regex written with \n silently never
// matches and the test passes by accident.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// The one sentence that must mean "the request never left the phone", and
// nothing else. A refusal means the app worked and said no; this means nothing
// was even asked. The reader has to be able to tell those apart.
const NETWORK = "Could not reach the server. Nothing was changed.";

// The four, the component that has to show whatever they hand back, and the
// words that component falls back to when the result carries none of its own.
// Two of the four keep the sentence they already had, because it names what is
// still true rather than only that a button did not work - they gain the
// remedy, they do not lose the meaning.
const ACTIONS = [
  {
    action: "setBugReportStatus",
    lib: "src/lib/admin.ts",
    component: "src/components/admin/BugReportStatusSelect.tsx",
    fallback: "That did not save. Try again, and if it happens twice tell your developer.",
  },
  {
    action: "setThreadStatus",
    lib: "src/lib/support.ts",
    component: "src/components/admin/ThreadStatusSelect.tsx",
    fallback: "That did not save. Try again, and if it happens twice tell your developer.",
  },
  {
    action: "unblockUser",
    lib: "src/lib/community.ts",
    component: "src/components/admin/CommunityUnblockButton.tsx",
    fallback: "Could not unblock this student. Try again, and if it happens twice tell your developer.",
  },
  {
    action: "resolveClientError",
    lib: "src/lib/client-errors.ts",
    component: "src/components/admin/ResolveErrorButton.tsx",
    fallback: "Could not mark that resolved. Try again, and if it happens twice tell your developer.",
  },
] as const;

describe("the four remaining actions hand back a result instead of throwing one", () => {
  for (const { action, lib } of ACTIONS) {
    test(`${action} returns an AdminResult`, () => {
      const src = stripComments(read(lib));
      assert.match(
        src,
        new RegExp(`export async function ${action}\\([^)]*\\): Promise<AdminResult>`),
        `${action} must return something the browser can actually read`
      );
      assert.doesNotMatch(
        src,
        new RegExp(`export async function ${action}\\([^)]*\\): Promise<void>`),
        `${action} still throws its refusal into a boundary that deletes it`
      );
    });

    test(`${action}'s module runs its body through runAdminAction`, () => {
      const src = stripComments(read(lib));
      assert.match(src, /from "@\/lib\/admin-result"/);
      assert.match(
        src,
        new RegExp(`runAdminAction\\(\\(\\) => ${action}Impl\\(`),
        `${action} must wrap an Impl, the shape courses-admin.ts uses throughout`
      );
    });
  }
});

describe("the guard on each of the four is exactly as strict as it was", () => {
  // The conversion moves the body into an Impl. If a guard were left behind in
  // the wrapper - or dropped - these four endpoints would be callable by any
  // signed-in student, because a "use server" export is a public HTTP endpoint
  // whose id ships in the browser bundle.
  const GUARDS = [
    { action: "setBugReportStatus", lib: "src/lib/admin.ts", guard: /await requireStaffAdmin\(\)/ },
    { action: "setThreadStatus", lib: "src/lib/support.ts", guard: /await requireRole\(STAFF_ROLES\)/ },
    { action: "unblockUser", lib: "src/lib/community.ts", guard: /await requireRole\(STAFF_ROLES\)/ },
    { action: "resolveClientError", lib: "src/lib/client-errors.ts", guard: /await requireStaffAdmin\(\)/ },
  ];

  for (const { action, lib, guard } of GUARDS) {
    test(`${action} still re-checks the caller's role itself`, () => {
      const src = stripComments(read(lib));
      const start = src.indexOf(`async function ${action}Impl(`);
      assert.ok(start > -1, `${action}Impl not found`);
      const body = src.slice(start, src.indexOf("\n}\n", start));
      assert.match(body, guard, `${action} lost its own role check in the conversion`);
    });
  }

  test("a refusal from that guard is what the reader ends up seeing", async () => {
    // The exact sentence require-role.ts writes. This is the single most
    // likely failure any of these four controls will ever produce.
    const result = await runAdminAction(async () => {
      throw new AdminRefusal("You do not have permission to do that.");
    });
    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.message, "You do not have permission to do that.");
  });
});

describe("each component reads the outcome, and says which kind of failure it was", () => {
  for (const { action, component, fallback } of ACTIONS) {
    const src = stripComments(read(component));

    test(`${path.basename(component)} no longer mines a thrown exception for words`, () => {
      assert.doesNotMatch(
        src,
        /instanceof Error \? (?:e|err)\.message/,
        "in production that message has already been replaced by framework text"
      );
      assert.match(src, /if \(!result\.ok\)/, `${action}'s call site must look at what came back`);
      assert.match(src, /result\.message/, "and must render the sentence it was handed");
    });

    test(`${path.basename(component)} keeps a separate word for an unreachable server`, () => {
      // The caught branch is still worth having - it is a real, different
      // failure - but it must not be mistaken for a refusal.
      assert.ok(src.includes(NETWORK), `expected the house wording: ${NETWORK}`);
      assert.ok(src.includes(fallback), `expected the fallback wording: ${fallback}`);
      assert.notEqual(fallback, NETWORK, "a refusal and an unreachable server must not read the same");
      // Every fallback ends in the same instruction, so the owner learns one
      // thing to do rather than four.
      assert.match(fallback, /tell your developer\.$/);
      // And the message the action actually returned wins over the fallback.
      assert.match(src, /result\.message \|\| /);
    });
  }

  test("nobody is told only 'Could not update status.'", () => {
    // A sentence with no verb for the reader. Both selects used it.
    for (const { component } of ACTIONS) {
      assert.ok(!read(component).includes("Could not update status."), component);
    }
  });

  test("the two remaining house sentences keep their meaning and gain a remedy", () => {
    const unblock = read("src/components/admin/CommunityUnblockButton.tsx");
    assert.ok(unblock.includes("Could not unblock this student."));
    assert.match(unblock, /tell your developer/);

    const resolve = read("src/components/admin/ResolveErrorButton.tsx");
    assert.ok(resolve.includes("Could not mark that resolved."));
    assert.match(resolve, /tell your developer/);
  });

  test("no status value reaches the screen in the raw lowercase the column stores", () => {
    // "open" is a database value; "Open" is a word. Both selects label their
    // own options, so this is only about what they render.
    const bug = stripComments(read("src/components/admin/BugReportStatusSelect.tsx"));
    assert.match(bug, /<option value="open">Open<\/option>/);
    assert.match(bug, /<option value="resolved">Resolved<\/option>/);
    const thread = stripComments(read("src/components/admin/ThreadStatusSelect.tsx"));
    assert.match(thread, /<option value="open">Open<\/option>/);
    assert.match(thread, /<option value="closed">Closed<\/option>/);
  });
});

describe("the moderation queue confirms the way the rest of the panel does", () => {
  const src = stripComments(read("src/components/community/ReportActions.tsx"));

  test("no browser dialog is used to make a moderation decision", () => {
    // window.prompt is the worse of the two: it returns null for Cancel and ""
    // for an empty box, and the empty box is the NORMAL case here because the
    // reason is optional - so the moderator's cancel and their intent to block
    // with no reason are one keystroke apart and look identical.
    assert.doesNotMatch(src, /window\.confirm|window\.prompt/);
    assert.doesNotMatch(src, /reason === null/);
  });

  test("both destructive controls arm in React state, not by rewriting a button", () => {
    // NOT ContentFields.tsx's `button.textContent = "Sure?"` plus a setTimeout:
    // that fights React's own rendering and can leave a button reading "Remove"
    // while still armed - one tap from destroying something.
    assert.doesNotMatch(src, /\.textContent\s*=/);
    assert.doesNotMatch(src, /setTimeout/);
    assert.ok((src.match(/useState\(false\)/g) ?? []).length >= 2, "one armed flag per destructive control");
    assert.ok((src.match(/setArmed\(false\)/g) ?? []).length >= 2, "each must be cancellable");
  });

  test("the wording that was already good is kept", () => {
    assert.ok(src.includes("Delete this message for everyone? The text is erased, not hidden."));
    // Was a template literal inside window.prompt; now JSX, so the braces
    // carry no dollar sign. Either spelling is the same sentence.
    assert.match(src, /Pause \$?\{authorName\} from posting in Community\?/);
    assert.match(src, /Optional reason/);
  });

  test("the block reason stays optional, and says so where it is typed", () => {
    assert.match(src, /shown to them/);
    assert.match(src, /[Ll]eave (it )?blank/, "an empty box must not look like a mistake");
  });

  test("every armed control is still a real touch target and offers a way out", () => {
    assert.ok((src.match(/min-h-11/g) ?? []).length >= 6, "four buttons plus two armed pairs, all 44px");
    assert.ok((src.match(/>\s*Keep\s*</g) ?? []).length >= 2, "Keep is the cancel in this panel");
    // w-full on a flex-wrap row, so the armed state drops to its own line
    // rather than being clipped off the edge of a 375px screen.
    assert.ok((src.match(/flex w-full flex-wrap/g) ?? []).length >= 2);
  });
});
