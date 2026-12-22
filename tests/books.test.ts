import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { emailKey, parseEmails } from "../src/lib/course-email";
import { problemsIn, type BookFile } from "../scripts/book-file";

// WHO MAY OPEN A BOOK.
//
// The owner's rule: everybody sees that the books exist, and only students on
// the course can go in. The books carry Uzbek solutions that name the answer to
// 938 questions, so the rule has to hold in three places at once: the list the
// emails are matched against, every page behind the cover, and the Materials
// page in front of it, which must not be able to reach a solution at all.

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("an email is compared the way its mailbox works", () => {
  test("capital letters and stray spaces never matter", () => {
    assert.equal(emailKey("  Aziz@Mail.RU "), "aziz@mail.ru");
  });

  test("Gmail ignores dots and a plus tag, so they do not lock a student out", () => {
    for (const same of ["aziz.karimov@gmail.com", "AzizKarimov@gmail.com", "azizkarimov+sat@googlemail.com"]) {
      assert.equal(emailKey(same), "azizkarimov@gmail.com", same);
    }
  });

  test("anywhere else a dot is part of the name, and dropping it would let a stranger in", () => {
    assert.notEqual(emailKey("a.ziz@mail.ru"), emailKey("aziz@mail.ru"));
    assert.notEqual(emailKey("aziz+sat@mail.ru"), emailKey("aziz@mail.ru"));
    // Not Gmail, only spelled like it.
    assert.notEqual(emailKey("a.ziz@gmail.com.uz"), emailKey("aziz@gmail.com"));
  });

  test("what is not an email has no key, so it can never match one", () => {
    for (const no of ["", "aziz", "aziz@", "@gmail.com", "aziz@gmail", "a b@gmail.com", "...@gmail.com", "a@b@c.uz"]) {
      assert.equal(emailKey(no), "", JSON.stringify(no));
    }
  });
});

describe("staff can paste a list in any shape", () => {
  test("lines, commas, spaces, names in front, and the same student twice", () => {
    const { emails, invalid } = parseEmails(
      "1. Aziz Karimov <aziz.k@gmail.com>,\nmalika@mail.ru; AzizK@gmail.com\n  Bekzod bek@inbox.uz."
    );
    assert.deepEqual(emails, [
      { key: "azizk@gmail.com", email: "aziz.k@gmail.com" },
      { key: "malika@mail.ru", email: "malika@mail.ru" },
      { key: "bek@inbox.uz", email: "bek@inbox.uz" },
    ]);
    assert.deepEqual(invalid, []);
  });

  test("a typo is given back to be corrected, and a plain name is not called one", () => {
    const { emails, invalid } = parseEmails("Malika\nmalika@gmailcom\naziz@gmail.com");
    assert.deepEqual(emails.map((e) => e.key), ["aziz@gmail.com"]);
    assert.deepEqual(invalid, ["malika@gmailcom"]);
  });
});

// ---------------------------------------------------------------------------
// The door itself, run against a pretend database.

describe("the door", () => {
  type Row = { email_key: string; opened_at: string | null };
  let list: Row[];
  let tablesExist: boolean;
  let writes: { url: string; body: unknown }[];

  beforeEach(() => {
    list = [];
    tablesExist = true;
    writes = [];
  });

  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://books.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const reply = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (!tablesExist) return reply(404, { code: "PGRST205", message: "no such table" });
    if (init?.method === "PATCH") {
      writes.push({ url: url.toString(), body: JSON.parse(String(init.body)) });
      return new Response(null, { status: 204 });
    }
    const key = url.searchParams.get("email_key")?.replace(/^eq\./, "");
    return reply(200, list.filter((row) => row.email_key === key));
  }) as typeof fetch;

  test("open for a student on the list, however they write their own address", async () => {
    const { canOpenBooks } = await import("../src/lib/books");
    list = [{ email_key: "azizkarimov@gmail.com", opened_at: null }];
    assert.equal(await canOpenBooks("Aziz.Karimov@gmail.com", "student"), true);
  });

  test("closed for everybody else, an account with no email included", async () => {
    const { canOpenBooks, enterBooks } = await import("../src/lib/books");
    list = [{ email_key: "aziz@mail.ru", opened_at: null }];
    for (const email of ["malika@mail.ru", "aziz@mail.ru.uz", ""]) {
      assert.equal(await canOpenBooks(email, "student"), false, email);
      assert.equal(await enterBooks(email, "student"), false, email);
    }
    assert.deepEqual(writes, [], "a visit was written down for somebody who did not get in");
  });

  test("staff can always look inside, on the list or not", async () => {
    const { canOpenBooks, enterBooks } = await import("../src/lib/books");
    for (const role of ["developer", "owner", "math_mentor", "english_mentor"] as const) {
      assert.equal(await canOpenBooks("staff@mail.ru", role), true, role);
      assert.equal(await enterBooks("staff@mail.ru", role), true, role);
    }
    assert.deepEqual(writes, []);
  });

  test("the first visit is written down, once, and only for that student", async () => {
    const { enterBooks } = await import("../src/lib/books");
    list = [{ email_key: "aziz@mail.ru", opened_at: null }];
    assert.equal(await enterBooks("aziz@mail.ru", "student"), true);
    assert.equal(writes.length, 1);
    assert.match(decodeURIComponent(writes[0].url), /email_key=eq\.aziz@mail\.ru/);
    assert.match(writes[0].url, /opened_at=is\.null/, "a later visit would overwrite the first one's date");

    list = [{ email_key: "malika@mail.ru", opened_at: "2026-12-22T10:00:00Z" }];
    assert.equal(await enterBooks("malika@mail.ru", "student"), true);
    assert.equal(writes.length, 1, "a second visit was written down too");
  });

  test("before the tables exist there are no books, and nobody is let in", async () => {
    const { canOpenBooks, listBooks } = await import("../src/lib/books");
    tablesExist = false;
    assert.deepEqual(await listBooks(), []);
    assert.equal(await canOpenBooks("aziz@mail.ru", "student"), false);
  });
});

// ---------------------------------------------------------------------------
// Every page behind the cover, and the one in front of it.

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : /\.tsx?$/.test(full) ? [full] : [];
  });
}
const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");

function importsOf(file: string): string[] {
  const src = readFileSync(file, "utf8");
  return [...src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].flatMap(([, spec]) => {
    const base = spec.startsWith("@/")
      ? path.join(SRC, spec.slice(2))
      : spec.startsWith(".")
        ? path.resolve(path.dirname(file), spec)
        : null;
    if (!base) return [];
    return [base + ".ts", base + ".tsx", path.join(base, "index.ts"), path.join(base, "index.tsx")]
      .filter(existsSync)
      .slice(0, 1);
  });
}

function reachableFrom(files: string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...files];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    queue.push(...importsOf(file));
  }
  return seen;
}

describe("the solutions stay behind the door", () => {
  const files = walk(SRC);
  const pages = files.filter((f) => /[\\/](page|layout)\.tsx$/.test(f));
  const inBooks = (f: string) => rel(f).startsWith("src/app/app/materials/[book]/");
  const SOLUTIONS = "src/lib/book-questions.ts";

  test("no page outside the books can reach them, the Materials page above all", () => {
    const outside = pages.filter((f) => !inBooks(f));
    assert.ok(outside.map(rel).includes("src/app/app/materials/page.tsx"), "the Materials page moved");
    const reached = [...reachableFrom(outside)].map(rel);
    assert.ok(reached.includes("src/lib/books.ts"), "the walk no longer follows imports");
    assert.ok(!reached.includes(SOLUTIONS), "a page outside /app/materials/[book] can read a book's solutions");
  });

  test("every book page asks at the door before it reads anything inside", () => {
    const bookPages = pages.filter(inBooks);
    assert.ok(bookPages.length >= 3, `expected the book, chapter and practice pages, found ${bookPages.length}`);
    for (const file of bookPages) {
      const src = stripComments(readFileSync(file, "utf8").split("\r\n").join("\n"));
      const page = src.slice(src.indexOf("export default async function"));
      const door = page.indexOf("enterBooks(profile.email, profile.role)");
      assert.ok(door !== -1, `${rel(file)} never asks who is at the door`);
      const inside = page.search(/\b(getChapters|getSolutions|readOpeningQuestion)\(/);
      if (rel(file).endsWith("[book]/page.tsx")) {
        // The one page a closed book still shows. What it shows is chosen by
        // the answer, and the closed half reads names and counts only.
        assert.match(page, /\{open \? \(\s*<OpenBook /);
        const closed = src.slice(src.indexOf("async function ClosedBook("));
        assert.doesNotMatch(closed, /getChapters|getSolutions/, "a closed book reads what is inside it");
      } else {
        const shut = page.indexOf("if (!open) redirect(");
        assert.ok(shut > door && inside > shut, `${rel(file)} reads the book before the door is checked`);
      }
    }
  });

  test("nothing in the solutions file can be called from a browser", () => {
    const src = read(SOLUTIONS);
    assert.match(src, /^import "server-only";/m);
    assert.doesNotMatch(src, /["']use server["']/);
  });

  test("a question on the student's live mock gives away no mark and no solution", () => {
    const src = stripComments(read(SOLUTIONS));
    const solutions = src.slice(src.indexOf("export async function getSolutions("));
    assert.match(solutions, /questionsOnMocks\(supabase, liveMocks, questionIds\)/);
    assert.match(solutions, /!locked\.has\(row\.question_id\)/);
    const chapters = src.slice(src.indexOf("export async function getChapters("), src.indexOf("export async function getSolutions("));
    assert.match(chapters, /correct\.has\(q\.question_id\) && !locked\.has\(q\.question_id\)/);
  });
});

describe("the list of course students is staff's alone", () => {
  const actions = stripComments(read("src/lib/course-students.ts"));

  test("every action checks the role before it touches the list", () => {
    const names = [...actions.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
    assert.deepEqual(names.sort(), ["addCourseStudents", "countCourseStudents", "listCourseStudents", "removeCourseStudent"]);
    for (const name of names) {
      const from = actions.indexOf(`export async function ${name}(`);
      const next = actions.indexOf("\nexport async function ", from + 1);
      const body = actions.slice(from, next === -1 ? undefined : next);
      const guard = body.indexOf("await requireStaffAdmin()");
      const read_ = body.indexOf("createServerSupabaseClient()");
      assert.ok(guard !== -1 && read_ > guard, `${name} reaches the database before checking who is asking`);
    }
  });

  test("the page turns students away before it reads", () => {
    const page = stripComments(read("src/app/app/admin/students/page.tsx"));
    const guard = page.indexOf("if (!isStaffRole(profile.role)) notFound();");
    assert.ok(guard !== -1 && page.indexOf("listCourseStudents(") > guard);
  });
});

describe("the tables are closed to the browser", () => {
  const sql = read("supabase/migrations/20261222120000_the_sat_top_books.sql").replace(/--.*$/gm, "");

  test("row level security is on, nothing is granted and there is no policy", () => {
    const tables = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
    assert.deepEqual(tables, ["books", "book_chapters", "book_questions", "course_students"]);
    for (const table of tables) {
      assert.match(sql, new RegExp(`alter table public\\.${table}\\s+enable row level security;`), table);
      assert.match(sql, new RegExp(`revoke all on table public\\.${table}\\s+from public, anon, authenticated;`), table);
    }
    assert.doesNotMatch(sql, /\bgrant\b|create policy/i);
  });

  test("a book is a draft until somebody says otherwise", () => {
    assert.match(sql, /status\s+text\s+not null default 'draft'/);
  });
});

// ---------------------------------------------------------------------------

describe("a book file is checked before a row of it is loaded", () => {
  const good = (): BookFile => ({
    books: [{ id: "english-1", title: "English", subject: "english", summary: "", status: "published", sort_order: 1 }],
    chapters: [
      {
        id: "english-1-words",
        book_id: "english-1",
        slug: "words",
        label: "Craft & Structure",
        title: "Words",
        subtitle: "So‘zlar",
        rules: [{ title: "Qoida", text: "Avval **o‘zingiz** toping." }],
        tip: "",
        sort_order: 1,
      },
    ],
    questions: [
      { chapter_id: "english-1-words", number: 1, question_id: "a", steps: ["**created**."] },
      { chapter_id: "english-1-words", number: 2, question_id: "b", steps: ["5 < 6, shuning uchun B."] },
    ],
  });

  test("a good file has nothing wrong with it", () => {
    assert.deepEqual(problemsIn(good()), []);
  });

  test("each way a file can be wrong is named", () => {
    const cases: [RegExp, (file: BookFile) => void][] = [
      [/question 2 is missing or is there twice/, (f) => void (f.questions[1].number = 3)],
      [/question 2 is missing or is there twice/, (f) => void (f.questions[1].number = 1)],
      [/prints bank question a twice/, (f) => void (f.questions[1].question_id = "a")],
      [/has no solution/, (f) => void (f.questions[0].steps = [])],
      [/a step of the solution is empty/, (f) => void (f.questions[0].steps = [" "])],
      [/has a \* with no partner/, (f) => void (f.questions[0].steps = ["**created."])],
      [/has an HTML tag in it/, (f) => void (f.chapters[0].rules[0].text = "<b>Avval</b> toping")],
      [/belongs to no chapter/, (f) => void (f.questions[0].chapter_id = "other")],
      [/belongs to no book/, (f) => void (f.chapters[0].book_id = "other")],
      [/not a plain address/, (f) => void (f.chapters[0].slug = "Words in Context")],
    ];
    for (const [says, spoil] of cases) {
      const file = good();
      spoil(file);
      assert.match(problemsIn(file).join("\n"), says);
    }
  });
});
