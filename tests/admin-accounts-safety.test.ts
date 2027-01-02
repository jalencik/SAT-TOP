import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE ADMIN PANEL IS THE ONE SCREEN THE OWNER OPERATES BY HAND.
//
// He cannot read code, cannot debug, and is usually on a phone. Two things on
// it were genuinely dangerous rather than merely awkward:
//
//   1. The role dropdown in AccountRow committed on `onChange`. One stray
//      scroll over a native <select> on Android changes the highlighted option
//      and fires change - so a thumb sliding down the accounts list could
//      promote a student to Owner, or demote a mentor, with no confirmation
//      before, no confirmation after, and no undo. Every other destructive
//      control in this panel (see ConfirmDelete in PastPaperEditor, MockCard's
//      confirmingDelete) asks twice. This one asked zero times.
//   2. The admin HOME page called listPastPapersAdmin() to print two numbers
//      on a tile. That function reads every past-paper question's full stem,
//      choices and rationale HTML (its own comment says so) - hundreds of
//      kilobytes of exam content, fetched on the first screen he opens, on an
//      Uzbek mobile connection, to render "3" and "424 questions".
//
// Source-text assertions, like tests/a11y.test.ts and tests/practice-page.test.ts:
// the runner uses --conditions=react-server, where React has no createContext,
// so a client component or a page cannot be imported here at all.
//
// CRLF is normalised first - core.autocrlf=true, and most files under src/ are
// checked out with \r\n, which silently breaks slicing and multi-line matches.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const ROW = stripComments(read("src/components/admin/AccountRow.tsx"));
const HOME = stripComments(read("src/app/app/admin/page.tsx"));
const ACCOUNTS = stripComments(read("src/app/app/admin/accounts/page.tsx"));

// The <select ... > element and everything up to its closing tag.
const selectBlock = (() => {
  const start = ROW.indexOf("<select");
  const end = ROW.indexOf("</select>", start);
  assert.ok(start !== -1 && end !== -1, "AccountRow no longer renders a role <select>");
  return ROW.slice(start, end);
})();

describe("a role change cannot be made by a stray scroll", () => {
  test("the dropdown stages a choice and nothing else - onChange never calls the server", () => {
    // This is the whole bug. `onChange={(e) => handleRoleChange(...)}` where
    // handleRoleChange awaited setAccountRole meant the change WAS the tap.
    assert.doesNotMatch(
      selectBlock,
      /setAccountRole/,
      "the dropdown's own handler must not reach the server"
    );
    assert.doesNotMatch(
      selectBlock,
      /handleRoleChange/,
      "the commit-on-change handler must be gone, not merely renamed around"
    );
    assert.match(selectBlock, /setPendingRole\(/, "the dropdown must only stage a pending value");
  });

  test("committing is a separate, named button", () => {
    assert.match(ROW, /Change access/, 'the commit control must say what it does');
    assert.match(ROW, /const \[pendingRole, setPendingRole\] = useState<Role>\(account\.role\)/);
    // Nothing to commit while the staged value is the one already in force.
    assert.match(ROW, /pendingRole !== account\.role/);
  });

  test("and that button only arms a confirmation - the second tap is what calls the server", () => {
    assert.match(ROW, /const \[confirmingRole, setConfirmingRole\] = useState\(false\)/);
    assert.equal(
      (ROW.match(/setAccountRole\(/g) ?? []).length,
      1,
      "exactly one call site, and it must be the confirmed one"
    );
    const commit = ROW.slice(ROW.indexOf("function commitRoleChange"));
    assert.ok(commit.length > 0, "no commitRoleChange function");
    assert.match(commit.slice(0, 900), /setAccountRole\(account\.id, pendingRole\)/);
    // Arming and committing are different controls, so no pixel is tapped twice.
    assert.match(ROW, /onClick=\{\(\) => setConfirmingRole\(true\)\}/);
  });

  test("the confirmation names the person, not just the action", () => {
    // "Are you sure?" is a question nobody reads. The name is what turns the
    // second tap into a decision.
    assert.match(ROW, /const who = account\.name\?\.trim\(\) \|\| account\.email/);
    assert.match(ROW, /`Make \$\{who\} \$\{article\} \$\{ROLE_LABELS\[pendingRole\]\}\?`/);
    // "Make Aziz a Owner?" - two of the five labels start with a vowel sound.
    assert.match(ROW, /const article = \/\^\[AEIOU\]\/\.test\(ROLE_LABELS\[pendingRole\]\)/);
  });

  test("and says what the new level will be able to do", () => {
    assert.match(ROW, /ROLE_POWERS\[pendingRole\]/);
  });

  test("an address with no name in front of it cannot run off the screen", () => {
    // MEASURED at 375px while building this: `who` falls back to the raw email
    // when a Google sign-up carried no display name, and an address is one
    // unbreakable token - the confirm sentence ran past the panel edge, where
    // AppShellClient's overflow-hidden clips it. The owner would have been
    // asked a question whose end was not on the screen.
    assert.match(ROW, /className="text-sm break-words text-text">\{confirmSentence\}/);
  });

  test("a way out is offered beside the way through", () => {
    assert.match(ROW, /Keep as is/);
    assert.match(ROW, /setPendingRole\(account\.role\)/, "cancelling must put the dropdown back");
  });

  test("both controls in the armed state are real touch targets", () => {
    const armed = ROW.slice(ROW.indexOf("{confirmingRole ? ("), ROW.indexOf("</section>"));
    assert.ok(armed.length > 0, "no armed block found");
    assert.ok(
      (armed.match(/min-h-11/g) ?? []).length >= 2,
      "44px minimum, in both the armed and unarmed states"
    );
  });
});

describe("the change confirms itself afterwards too", () => {
  test("the success line names the person and their new level", () => {
    assert.match(ROW, /`\$\{who\} is now \$\{article\} \$\{ROLE_LABELS\[pendingRole\]\}\.`/);
    assert.match(ROW, /role="status"/, "it has to be announced, not just drawn");
  });

  test("it stays on screen for at least five seconds", () => {
    // A line that vanishes in a second is a line he will not have read.
    const match = ROW.match(/setTimeout\(\(\) => setNotice\(null\), (\d+)\)/);
    assert.ok(match, "the success line must be cleared on a timer, not on the next render");
    assert.ok(
      Number(match[1]) >= 5000,
      `the success line is cleared after ${match[1]}ms, which is too fast to read`
    );
  });
});

describe("every level in the dropdown explains itself", () => {
  const powers = ROW.slice(
    ROW.indexOf("const ROLE_POWERS"),
    ROW.indexOf("}", ROW.indexOf("const ROLE_POWERS")) + 1
  );

  test("all five roles carry a plain-English line", () => {
    assert.ok(powers.length > 0, "no ROLE_POWERS map");
    for (const role of ["developer", "owner", "math_mentor", "english_mentor", "student"]) {
      assert.match(powers, new RegExp(`\\b${role}:\\s*\\n?\\s*"`), `${role} has no description`);
    }
  });

  test("the two lines that matter most describe what the code actually enforces", () => {
    // setAccountRole is requireRole(["developer"]) - Developer only, not Owner.
    // isAdminLevel(owner) is true everywhere else.
    assert.match(powers, /only account that can change/i);
    assert.match(powers, /except change/i);
  });
});

describe("the admin home stops downloading the exam papers to print two numbers", () => {
  test("listPastPapersAdmin is gone from the first screen he opens", () => {
    assert.doesNotMatch(
      HOME,
      /listPastPapersAdmin/,
      "that function reads every past-paper question's stem, choices and rationale HTML"
    );
  });

  test("the tile's two numbers are counted in Postgres instead", () => {
    assert.match(HOME, /from\("past_papers"\)/);
    assert.match(HOME, /from\("past_paper_questions"\)/);
    // Every read on the page, not just this tile's two: Messages, Bug reports
    // and Mocks are counted here as well now.
    assert.equal(
      (HOME.match(/\.select\("id", \{ count: "exact", head: true \}\)/g) ?? []).length,
      (HOME.match(/\.select\(/g) ?? []).length,
      "head:true fetches no rows at all - that is the entire point"
    );
  });

  test("no question content is selected anywhere on this page", () => {
    assert.doesNotMatch(HOME, /stem_html|rationale_html|choices/);
  });

  test("the student guard still runs before any read, including the new one", () => {
    // tests/a11y.test.ts ROLE-05 pins this; repeated here because the count
    // helper introduces a second Promise.all that must sit below the guard.
    const guard = HOME.indexOf("if (!isStaffRole(profile.role)) notFound();");
    const reads = HOME.indexOf("Promise.all(");
    assert.ok(guard !== -1 && reads !== -1);
    assert.ok(guard < reads, "the guard must still come first");
  });
});

describe("the panel says what it is for, in words he uses", () => {
  test('the subtitle no longer says "answer questions", which reads as SAT questions', () => {
    assert.doesNotMatch(HOME, /answer questions/);
    assert.match(
      HOME,
      /See who has signed up, reply to students, and check what is broken\./
    );
  });

  test("the tiles are ordered by how often he needs them", () => {
    const hrefs = [...HOME.matchAll(/href="\/app\/admin\/([a-z-]+)"/g)].map((m) => m[1]);
    // "content" and "pro" are the banners above the grid, not tiles.
    const tiles = hrefs.filter((h) => h !== "content" && h !== "pro");
    assert.deepEqual(tiles, [
      // Lesson sign-ups leads. Everybody behind the other tiles is already a
      // student and will still be here tomorrow; somebody who left a phone
      // number on the public booking page and has not been rung back is the
      // one person on this screen who leaves.
      "signups",
      "messages",
      "bug-reports",
      "community",
      "accounts",
      "past-papers",
      "mocks",
      "courses",
      "students",
      "errors",
    ]);
  });

  test("the Vocabulary tile stops pretending to be one of the working ones", () => {
    // Its own page says "Not built yet." A tile that is the same size, weight
    // and colour as the working ones, and links somewhere, is a lie.
    assert.doesNotMatch(HOME, /href="\/app\/admin\/vocabulary"/);
    assert.match(HOME, /Not built yet/);
  });

  test("the numbers read as something a person would say out loud", () => {
    assert.doesNotMatch(HOME, /note=\{`unread of/);
    assert.doesNotMatch(HOME, /note=\{`open of/);
  });
});

describe("a search that finds nobody says what to try next", () => {
  test("the dead end is replaced with an instruction", () => {
    assert.doesNotMatch(ACCOUNTS, /No accounts match/);
    assert.match(ACCOUNTS, /Nobody matches that\./);
    assert.match(ACCOUNTS, /Try part of an email address instead of a name/);
    assert.match(ACCOUNTS, /many accounts have no name/);
  });
});

describe("Exam date says what it is for", () => {
  test("the field admits it is optional and whose countdown it drives", () => {
    // profiles.exam_date is what ExamCountdown reads on the student's own
    // dashboard (src/app/app/page.tsx) and in their settings. Nothing else.
    assert.match(ROW, /Optional\./);
    assert.match(ROW, /countdown/i);
  });
});
