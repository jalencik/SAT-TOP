import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// The two server reads a student pays for most often, pinned so they cannot
// quietly go back to what they were on 2026-09-10:
//
//   * /app/practice pulled the FULL stem HTML of the whole Saved/Mistakes
//     backlog and then used nothing but the ids. Measured over the real bank,
//     stem_html averages 2,567 bytes (p99 47,314; max 108,015), so a student
//     tapping "Practice them all (183)" waited on Postgres detoasting and
//     JSON-shipping hundreds of KB the page throws away on the next line.
//
//   * /app/past-papers/[sectionId] made seven Supabase round trips strictly
//     one after another before it rendered - the screen a student then sits on
//     for 35-65 minutes, and the owner has already reported this class of lag
//     on its catalogue ("turning between math and reading ... taking sooo much
//     fucking time").
//
// Page and library modules cannot be imported here - `npm test` runs under
// --conditions=react-server, where React has no createContext and every one of
// these pulls in a client component - so these are source-text assertions.
// Same technique as tests/practice-page.test.ts and tests/a11y.test.ts.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true on this repo, so the same file is LF in one checkout and
// CRLF in the next. Every assertion below is on source text; without this,
// half of them would pass here and fail on a fresh clone.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

// Anchored on the DECLARATION, never on the first mention of a name: the first
// mention is usually the import at the top of the file, and a slice from there
// proves nothing about the function.
//
// The terminator is a closing brace ALONE on its own line, not merely "\n}":
// getSectionNeighbours declares an inline return type whose "}> {" line also
// begins with a brace, and cutting there would hand back the signature and
// call it the body.
function body(src: string, decl: string): string {
  const start = src.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is not in this file any more`);
  const rest = src.slice(start);
  const end = rest.search(/\n\}(?:\n|$)/);
  assert.notEqual(end, -1, `${decl} has no closing brace in column 1`);
  return rest.slice(0, end);
}

const count = (src: string, needle: string) => src.split(needle).length - 1;

// SQL comments open with "--", not "//". One rule below moved out of
// TypeScript entirely and is asserted against the migration that now holds it.
const CARDS_MIGRATION = "supabase/migrations/20261222210000_question_cards_show_the_given_equation.sql";
const cards = read(CARDS_MIGRATION).replace(/^\s*--.*$/gm, "");

describe("/app/practice loads the ids it uses, not the question HTML behind them", () => {
  const lib = stripComments(read("src/lib/practice-session.ts"));
  const page = stripComments(read("src/app/app/practice/page.tsx"));

  test("the page asks for ids", () => {
    assert.match(page, /getSavedQuestionIds/);
    assert.match(page, /getMistakeQuestionIds/);
    // The list loaders are for the list screens. This page never rendered a
    // preview, a domain or a difficulty in its life.
    assert.doesNotMatch(page, /getSavedQuestions/, "the practice sitting is back on the list loader");
    assert.doesNotMatch(page, /getMistakeQuestions/, "the practice sitting is back on the list loader");
  });

  test("the ids-only path selects no HTML columns - it makes no questions read at all", () => {
    const ids = body(lib, "async function getAttemptQuestionIds(");
    assert.doesNotMatch(ids, /stem_html/, "the ids path is pulling stem HTML again");
    assert.doesNotMatch(ids, /from\("questions"\)/, "the ids path is back to joining the bank");
    assert.doesNotMatch(ids, /\.select\(/, "the ids path selects columns of its own");
  });

  test("the list screens keep every column they render, and only they read it", () => {
    // MOVED to SQL, and this is the only rule in this file that did.
    //
    // /app/saved and /app/mistakes still draw a preview, a domain, a skill and
    // a difficulty chip for every row - what changed on 2026-09-10 is where
    // those come from. The list used to select stem_html for every attempt and
    // cut it to 140 characters on the next line; now attempt_question_cards
    // leaves the figure out in Postgres and ships back a short text. So the
    // assertion has the same two halves it always had, one on each side of the
    // move: every column is still there, and there is still exactly ONE reader.
    //
    // (The bytes this saved, and the HeadersOverflowError the old 400-id chunk
    // actually threw, are written up in the migration itself.)
    const fn = cards.match(
      /create or replace function public\.attempt_question_cards[\s\S]*?\$\$;/i,
    );
    assert.ok(fn, "attempt_question_cards is not in the migration any more");
    const returns = fn[0].match(/returns table \(([\s\S]*?)\)\s*language sql/i);
    assert.ok(returns, "attempt_question_cards no longer declares what it returns");
    for (const column of ["id", "section", "domain", "skill", "difficulty", "card_html"]) {
      assert.match(
        returns[1],
        new RegExp(`\\b${column}\\b`),
        `the list rows lost ${column}, which the Saved and Mistakes screens render`,
      );
    }

    // ONE reader, not two - the whole point of the assertion this replaces.
    assert.equal(
      count(lib, '.rpc("attempt_question_cards"'),
      1,
      "the heavy questions read exists in more than one place",
    );
    // ...and it is the WIDE sibling that makes it, the one that renders what
    // comes back. The ids path making this call would be the old bug wearing
    // the new read.
    assert.match(body(lib, "async function bankCards("), /attempt_question_cards/);
    assert.match(body(lib, "async function getAttemptQuestionList("), /bankCards\(/);
    assert.doesNotMatch(
      body(lib, "async function getAttemptQuestionIds("),
      /attempt_question_cards|bankCards/,
      "the ids path is paying for the preview again",
    );
    // And the select it replaced has not crept back in beside it.
    assert.equal(
      count(lib, '.select("id, section, domain, skill, difficulty, stem_html")'),
      0,
      "the whole-bank list read is back - the preview is built in SQL now",
    );
  });

  test("there is exactly ONE copy of which attempts count as saved, and one of mistakes", () => {
    // The whole risk of adding a narrow sibling: two predicates that drift, so
    // the list screen shows one set and the sitting practises another.
    //
    // It is read by two files now, the bank's and the books', so it is written
    // down in a third and neither of the two may spell it out.
    const own = read("src/lib/book-own-questions.ts");
    const rule = read("src/lib/practice-filters.ts");
    assert.match(rule, /saved: "saved\.eq\.true"/);
    assert.match(rule, /mistakes: "is_correct\.eq\.false,wrong_count\.gt\.0"/);
    for (const [name, source] of Object.entries({ "practice-session.ts": lib, "book-own-questions.ts": own })) {
      assert.equal(count(source, ".or(ATTEMPT_LIST[kind])"), 1, `${name} does not use the shared rule`);
      assert.doesNotMatch(source, /is_correct\.eq\.false|"saved", true|saved\.eq\.true/, `${name} has a copy of the rule`);
    }
  });

  test("both siblings reach that predicate through the same helper", () => {
    assert.equal(
      count(lib, "fetchAttemptRows(userId, kind)"),
      2,
      "the list and the ids path no longer share one attempts read",
    );
    const rows = body(lib, "async function fetchAttemptRows(");
    assert.match(rows, /fetchAllRows</, "the attempts read is unpaged - it truncates at 1,000 rows");
  });

  test("every read is still filtered to the signed-in student (CLAUDE.md #3)", () => {
    const rows = body(lib, "async function fetchAttemptRows(");
    assert.match(rows, /\.eq\("user_id", userId\)/, "the attempts read no longer filters by user");
    for (const fn of ["getSavedQuestionIds", "getMistakeQuestionIds"]) {
      const exported = body(lib, `export async function ${fn}(`);
      assert.match(
        exported,
        /const userId = await getCurrentUserId\(\);/,
        `${fn} no longer resolves the user from the session`,
      );
    }
    // practice-session.ts is "use server": every export is a public endpoint.
    // These two take no arguments, so no caller can aim them at another
    // student's rows.
    assert.match(lib, /export async function getSavedQuestionIds\(\): Promise<string\[\]>/);
    assert.match(lib, /export async function getMistakeQuestionIds\(\): Promise<string\[\]>/);
  });

  test("the unknown-source guard still runs before any read", () => {
    const guard = page.indexOf("notFound()");
    const load = page.indexOf("loadIds()");
    assert.notEqual(guard, -1, "the source-name guard is gone");
    assert.notEqual(load, -1, "the ids loader is not called");
    assert.ok(guard < load, "the guard must run before the read it gates");
  });
});

describe("/app/past-papers/[sectionId] stops paying for seven serial round trips", () => {
  const lib = stripComments(read("src/lib/past-papers.ts"));
  const page = stripComments(read("src/app/app/past-papers/[sectionId]/page.tsx"));

  test("the section row and its questions are read together - neither needs the other", () => {
    // getSectionQuestions takes only sectionId, which is known from params
    // before either call. It never needed the section row.
    assert.match(
      page,
      /const \[section, questions\] = await Promise\.all\(\[\s*getSectionWithPaper\(sectionId\),\s*getSectionQuestions\(sectionId\),?\s*\]\)/,
    );
  });

  test("the attempts and the neighbouring passages are read together", () => {
    // getSectionAttempts needs the question ids; getSectionNeighbours needs
    // the section. Both are known once the first layer resolves, and neither
    // needs the other's result.
    assert.match(page, /const \[attemptsMap, neighbours\] = await Promise\.all\(\[\s*getSectionAttempts\(/);
  });

  test("nothing on the page waits on a read of its own any more", () => {
    assert.equal(count(page, "await getSection"), 0, "a section read is still sequential");
    assert.equal(count(page, "await Promise.all("), 2, "the page is not two layers of reads");
  });

  test("the 404 guard still runs before the student's own attempts are read", () => {
    const guard = page.indexOf("if (!section) notFound();");
    const mine = page.indexOf("getSectionAttempts(");
    assert.notEqual(guard, -1, "the missing-section guard is gone");
    assert.notEqual(mine, -1, "the attempts read is gone");
    assert.ok(guard < mine, "a user-scoped read must not race the guard that gates the page");
  });

  test("authorization is not racing the reads it gates", () => {
    // ROLE-05 (tests/a11y.test.ts) pins this for the admin overview. Neither
    // page here carries its own role guard: every route under /app is
    // protected once, in the layout - and that guard must stay ahead of the
    // layout's own Promise.all.
    const layout = stripComments(read("src/app/app/layout.tsx"));
    const guard = layout.indexOf("await auth.protect();");
    const reads = layout.indexOf("Promise.all(");
    assert.notEqual(guard, -1, "the /app layout no longer protects its routes");
    assert.ok(guard < reads, "auth.protect() must complete before the layout reads anything");
    assert.doesNotMatch(page, /auth\.protect/, "the page grew its own guard - re-check the ordering");
  });

  test("the two reads that now race carry no user data between them", () => {
    // Parallelising is only safe because these are pure reads of shared
    // content. Neither resolves a user, so neither can be handed a stale or
    // missing id by the other.
    const withPaper = body(lib, "export async function getSectionWithPaper(");
    const questions = body(lib, "export async function getSectionQuestions(");
    assert.doesNotMatch(withPaper, /getCurrentUserId/);
    assert.doesNotMatch(questions, /getCurrentUserId/);
  });

  test("the one user-scoped read on this route still filters by the signed-in id", () => {
    const attempts = body(lib, "export async function getSectionAttempts(");
    assert.match(attempts, /const userId = await getCurrentUserId\(\);/);
    assert.match(attempts, /\.eq\("user_id", userId\)/);
  });

  test("getSectionWithPaper: the section row and its question count key on sectionId alone", () => {
    const fn = body(lib, "export async function getSectionWithPaper(");
    assert.match(fn, /await Promise\.all\(\[/, "its three reads are still strictly sequential");
    // Only the papers read is left waiting, because it needs section.past_paper_id.
    assert.equal(count(fn, "await supabase"), 1, "more than one read still waits its turn");
  });

  test("getSectionNeighbours: its two reads do not depend on each other", () => {
    const fn = body(lib, "export async function getSectionNeighbours(");
    assert.match(fn, /await Promise\.all\(\[/, "its two reads are still sequential");
    assert.equal(count(fn, "await supabase"), 0);
    // ...and it still asks for exactly the rows it always did.
    assert.match(fn, /\.eq\("past_paper_id", section\.pastPaperId\)/);
    assert.match(fn, /\.eq\("subject", section\.subject\)/);
    assert.match(fn, /\.neq\("subject", section\.subject\)/);
    assert.match(fn, /\.order\("source_page_start", \{ ascending: true \}\)/);
  });
});
