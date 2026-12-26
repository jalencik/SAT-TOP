import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as way from "../src/components/climb/way";
import * as roles from "../src/lib/roles";
import { makeT } from "../src/lib/i18n/translate";

// THREE WAITS THAT BOUGHT NOTHING.
//
//   1. Question Bank counted the whole bank twice on every visit (776 to
//      1,360 ms a count, measured 2026-09-10) to print the grey line under two
//      card titles - and printed "0 questions" when a count failed.
//   2. The admin home loaded every bug report, every support thread and every
//      mock, with everything attached to them, to print how many there are.
//   3. "Continue practice" looked dead until the next set arrived.
//
// A page and a client component cannot be imported under the react-server
// condition this runner uses. So each file is transpiled and run WHOLE, with
// its imports faked (as in tests/desmos-topbar-warm.test.ts), and what it draws
// is read back - the right number on the wrong tile fails here too.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: normalise line endings before any multi-line pattern.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

type Props = Record<string, unknown>;
type Jsx = { type: unknown; props: Props };
type Drawn = { tag: string; props: Props; inside: Piece[] };
type Piece = Drawn | string;

const jsx = (type: unknown, props: Props): Jsx => ({ type, props });
const Fragment = Symbol("Fragment");
const Suspense = Symbol("Suspense");
const Link = Symbol("Link");
const nothing = () => null;

// The link whose navigation is under way, and the link being drawn right now.
let tapped: string | null = null;
let enclosing: string | null = null;

// Next's hook answers for the <Link> it is called INSIDE, and is idle anywhere
// else. enclosing is that link: draw() runs each component strictly in order.
const useLinkStatus = () => ({ pending: enclosing !== null && enclosing === tapped });

const EVERY_FILE = {
  "react/jsx-runtime": { jsx, jsxs: jsx, Fragment },
  "next/link": { __esModule: true, default: Link, useLinkStatus },
  // The words are checked in English, the language a student starts in.
  "@/lib/i18n/server": { getT: async () => makeT("en"), getLocale: async () => "en" },
  "@/lib/i18n/client": { useT: () => makeT("en"), useLocale: () => "en" },
};

// One of the app's own files, ready to run as often as a test needs it: hand it
// stand-ins for its imports and it hands back what it exports.
function appFile(file: string): (fakes: Props) => Props {
  const js = ts.transpileModule(read(file), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const start = vm.runInThisContext(`(function (exports, require) {\n${js}\n})`, { filename: file }) as (
    exported: Props,
    load: (name: string) => unknown
  ) => void;
  return (fakes) => {
    const imports: Props = { ...EVERY_FILE, ...fakes };
    const exported: Props = {};
    start(exported, (name) => {
      assert.ok(name in imports, `${file} imports ${name}, and this test has no stand-in for it`);
      return imports[name];
    });
    return exported;
  };
}

// Runs what a component returns down to plain tags and text, server components
// (which are async) and client ones alike.
async function draw(node: unknown): Promise<Piece[]> {
  const it = await node;
  if (it === null || it === undefined || typeof it === "boolean") return [];
  if (typeof it === "string" || typeof it === "number") return [String(it)];
  if (Array.isArray(it)) {
    const pieces: Piece[] = [];
    for (const child of it) pieces.push(...(await draw(child)));
    return pieces;
  }
  const { type, props } = it as Jsx;
  if (typeof type === "function") return draw(type(props));
  if (type === Fragment || type === Suspense) return draw(props.children);
  const outer = enclosing;
  if (type === Link) enclosing = String(props.href);
  try {
    return [{ tag: type === Link ? "a" : String(type), props, inside: await draw(props.children) }];
  } finally {
    enclosing = outer;
  }
}

const text = (pieces: Piece[]): string => pieces.map((p) => (typeof p === "string" ? p : text(p.inside))).join("");
const tags = (pieces: Piece[]): Drawn[] =>
  pieces.flatMap((p) => (typeof p === "string" ? [] : [p, ...tags(p.inside)]));

function linkTo(screen: Piece[], href: string): Drawn {
  const found = tags(screen).filter((t) => t.tag === "a" && t.props.href === href);
  assert.equal(found.length, 1, `expected one link to ${href}, found ${found.length}`);
  return found[0];
}
// A link's lines, top to bottom. One box around all of them is not a line.
const lines = ({ inside }: Drawn): string[] => {
  const [only] = inside;
  const boxed = inside.length === 1 && typeof only !== "string" && only.inside.some((p) => typeof p !== "string");
  return boxed ? lines(only) : inside.map((piece) => text([piece]));
};

// ---------------------------------------------------------------------------

type Row = Record<string, string>;
type Query = { table: string; columns: string; options: unknown; where: Row };
type Reply = { error: { message: string } | null; count: number | null; status: number };

interface Builder extends PromiseLike<Reply> {
  eq(column: string, value: string): Builder;
}

// A database of plain rows, counted the way Postgres would. `broken` answers
// for the reads that fail. It can select and filter and nothing else, so a
// screen that goes back to paging through rows fails here.
function database(tables: Record<string, Row[]>, broken?: (query: Query) => Reply | null) {
  const asked: Query[] = [];
  const from = (table: string) => ({
    select(columns: string, options?: unknown) {
      const query: Query = { table, columns, options, where: {} };
      asked.push(query);
      const builder: Builder = {
        eq(column, value) {
          query.where[column] = value;
          return builder;
        },
        then(onFulfilled, onRejected) {
          const rows = tables[table].filter((row) => Object.entries(query.where).every(([k, v]) => row[k] === v));
          const honest = { error: null, count: rows.length, status: 200 };
          return Promise.resolve(broken?.(query) ?? honest).then(onFulfilled, onRejected);
        },
      };
      return builder;
    },
  });
  return { asked, "@/lib/supabase/server": { createServerSupabaseClient: () => ({ from }) } };
}
type Database = ReturnType<typeof database>;

// The two ways a count comes back without a number, as postgrest-js 2.112.1
// really reports them. A head request has no body, so a timeout is an error with
// no message - and a missing table is no error at all, only a null count.
const FAILURES: [string, Reply][] = [
  ["an error", { error: { message: "" }, count: null, status: 504 }],
  ["no error and no count", { error: null, count: null, status: 204 }],
];

// ---------------------------------------------------------------------------

describe("Question Bank counts the bank once an hour, not once a visit", () => {
  const page = appFile("src/app/app/question-bank/page.tsx");
  // The real tiles: the line under a section's name is what this is about, and
  // the brand's mountain in the title must not be able to pass for one.
  const tile = appFile("src/components/climb/SectionTile.tsx");
  const brand = appFile("src/components/climb/MountainTile.tsx");
  const icons = { MountainIcon: nothing, BookIcon: nothing };
  const rows = (section: string, n: number): Row[] => Array.from({ length: n }, () => ({ section }));
  const bank = { questions: [...rows("math", 1697), ...rows("rw", 1590)] };

  // One student opening the page. `kept` is what Next holds between visits: a
  // result is stored under its key, and a call that throws stores nothing (see
  // node_modules/next/dist/server/web/spec-extension/unstable-cache.js).
  async function visit(db: Database, kept: Map<string, unknown>) {
    const lookups: { count: () => Promise<unknown>; keys: string[]; options: unknown }[] = [];
    const unstable_cache = (count: () => Promise<unknown>, keys: string[], options: unknown) => async () => {
      lookups.push({ count, keys, options });
      const key = keys.join();
      if (!kept.has(key)) kept.set(key, await count());
      return kept.get(key);
    };
    // React's cache(): one call a request, shared by everything in it.
    const cache = (fn: () => unknown) => {
      let first: { value: unknown } | null = null;
      return () => (first ??= { value: fn() }).value;
    };
    const { default: Page } = page({
      ...db,
      react: { Suspense, cache },
      "next/cache": { unstable_cache },
      "@/components/climb/MountainTile": brand({ "@/components/app/icons": icons }),
      "@/components/climb/SectionTile": tile({ "@/components/app/icons": icons }),
      "@/components/app/TrademarkNotice": { TrademarkNotice: nothing },
    });
    const screen = await draw(jsx(Page, {}));
    // The second line of a card, under its title.
    const under = (section: string) =>
      tags(linkTo(screen, `/app/question-bank/${section}`).inside).filter((t) => t.tag === "span")[1];
    return { lookups, math: under("math"), rw: under("rw") };
  }

  test("two good counts give both numbers, looked up once and kept for an hour", async () => {
    const { lookups } = await visit(database(bank), new Map());
    assert.equal(lookups.length, 1, "either nothing is kept, or each card looks the counts up for itself");
    assert.deepEqual(lookups[0].keys, ["question-bank-section-counts"]);
    assert.deepEqual(lookups[0].options, { revalidate: 3600 });
    assert.deepEqual(await lookups[0].count(), { math: 1697, rw: 1590 });
  });

  test("the next student reads the same numbers and the bank is left alone", async () => {
    const kept = new Map<string, unknown>();
    const first = database(bank);
    const second = database(bank);
    for (const db of [first, second]) {
      const { math, rw } = await visit(db, kept);
      assert.deepEqual([text([math]), text([rw])], ["1,697 questions", "1,590 questions"]);
    }
    assert.equal(first.asked.length, 2);
    assert.equal(second.asked.length, 0, "the bank was counted again for the second student");
  });

  for (const [how, reply] of FAILURES) {
    for (const section of ["math", "rw"]) {
      test(`${how} on ${section}: no number is printed and nothing is kept`, async (t) => {
        const logged = t.mock.method(console, "error", nothing);
        const kept = new Map<string, unknown>();
        const db = database(bank, (query) => (query.where.section === section ? reply : null));
        const { lookups, math, rw } = await visit(db, kept);

        for (const line of [math, rw]) {
          assert.match(text([line]), /^\D+$/, `"${text([line])}" is not a line without a number`);
          assert.deepEqual(tags(line.inside), [], "words only: anything else can be taller than the number was");
        }
        assert.equal(kept.size, 0, "a failed count was kept, for every student for the next hour");
        await assert.rejects(lookups[0].count());
        assert.equal(logged.mock.callCount(), 1, "the failure belongs in the server log, once");

        const after = await visit(database(bank), kept);
        assert.deepEqual([text([after.math]), text([after.rw])], ["1,697 questions", "1,590 questions"]);
      });
    }
  }
});

// ---------------------------------------------------------------------------

describe("Admin home counts its tiles instead of loading what is behind them", () => {
  const page = appFile("src/app/app/admin/page.tsx");
  const having = (...statuses: string[]): Row[] => statuses.map((status) => ({ status }));
  const tables = {
    bug_reports: having("open", "resolved", "open", "resolved", "open"),
    support_threads: having("open", "closed", "open", "open", "closed", "open", "closed"),
    mocks: having("published", "draft", "published", "published"),
    past_papers: [{}, {}],
    past_paper_questions: [{}, {}, {}],
  };

  // Still what the screens behind the tiles call. Not this one.
  const loads = (list: string) => () => assert.fail(`the admin home calls ${list}() to print how many there are`);

  async function open(
    db: Database,
    { role = "owner", unread = 0, courseStudents = 0 as number | null } = {}
  ): Promise<Piece[]> {
    const { default: Page } = page({
      ...db,
      "next/navigation": {
        notFound: () => {
          throw new Error("not found");
        },
      },
      // A picture, with no words of its own.
      "@/components/app/icons": { ChevronRightIcon: () => null },
      "@/lib/roles": roles,
      "@/lib/profile": { syncCurrentProfile: async () => ({ role }) },
      "@/lib/admin": {
        getAccountsSummary: async () => ({ registered: 24, staff: 4, active: 11 }),
        listBugReports: loads("listBugReports"),
      },
      "@/lib/support": { countUnreadThreadsForStaff: async () => unread, listAllThreads: loads("listAllThreads") },
      "@/lib/mocks-admin": { listMocksAdmin: loads("listMocksAdmin") },
      "@/lib/courses": { getCourses: async () => [] },
      "@/lib/community": {
        getCommunityAdminSummary: async () => ({ openReports: 0, totalMessages: 0, blockedCount: 0 }),
      },
      "@/lib/client-errors": { countUnresolvedClientErrors: async () => 0 },
      "@/lib/lesson-signups-action": { countLessonSignups: async () => 0 },
      "@/lib/course-students": {
        countCourseStudents: async () => courseStudents,
        listCourseStudents: loads("listCourseStudents"),
      },
    });
    return draw(jsx(Page, {}));
  }
  const tile = (screen: Piece[], name: string) => lines(linkTo(screen, `/app/admin/${name}`));
  // "bug_reports status open": what one read counted.
  const named = (query: Query) => [query.table, ...Object.entries(query.where).flat()].join(" ");

  test("every tile prints the number its list used to give", async () => {
    const screen = await open(database(tables), { unread: 2 });
    assert.deepEqual(tile(screen, "messages"), ["Messages", "2", "waiting for your reply, out of 7"]);
    assert.deepEqual(tile(screen, "bug-reports"), ["Bug reports", "3", "still to fix, out of 5 reported"]);
    assert.deepEqual(tile(screen, "mocks"), ["Mocks", "4", "3 of them published"]);
  });

  test("Course students says how many can open the books, and when nobody can yet", async () => {
    const says = async (courseStudents: number | null) =>
      tile(await open(database(tables), { courseStudents }), "students");
    assert.deepEqual(await says(12), ["Course students", "12", "can open the SAT TOP books"]);
    assert.deepEqual(await says(0), ["Course students", "0", "nobody can open the books yet"]);
    // Before the books' tables exist there is no number to print, and a 0 would
    // send staff off to add people to a list that is not there.
    assert.deepEqual(await says(null), ["Course students", "—", "the books are not switched on yet"]);
  });

  test("an empty table is still a true zero", async () => {
    const empty = Object.fromEntries(Object.keys(tables).map((table) => [table, []]));
    const screen = await open(database(empty));
    assert.deepEqual(tile(screen, "messages"), ["Messages", "0", "nothing waiting · 0 conversations so far"]);
    assert.deepEqual(tile(screen, "bug-reports"), ["Bug reports", "0", "nothing to fix · 0 reported so far"]);
    assert.deepEqual(tile(screen, "mocks"), ["Mocks", "0", "none built yet"]);
  });

  test("Postgres counts the right rows of the right tables and sends none of them", async () => {
    const db = database(tables);
    await open(db);
    assert.deepEqual(db.asked.map(named).sort(), [
      "bug_reports",
      "bug_reports status open",
      "mocks",
      "mocks status published",
      "past_paper_questions",
      "past_papers",
      "support_threads",
    ]);
    for (const query of db.asked) {
      assert.deepEqual([query.columns, query.options], ["id", { count: "exact", head: true }], named(query));
    }
  });

  test("a student who types the address costs no read at all", async () => {
    const db = database(tables);
    await assert.rejects(open(db, { role: "student" }), /not found/);
    assert.deepEqual(db.asked, []);
  });

  // "0 to fix" because a read failed is the owner being told all is well. The
  // page stops instead, and the error says which count is missing.
  for (const [how, reply] of FAILURES) {
    for (const [count, name] of [
      ["bug_reports", "bug_reports"],
      ["bug_reports status open", "open bug_reports"],
      ["support_threads", "support_threads"],
      ["mocks", "mocks"],
      ["mocks status published", "published mocks"],
    ]) {
      test(`${how} instead of the number of ${name} stops the page`, async () => {
        const db = database(tables, (query) => (named(query) === count ? reply : null));
        await assert.rejects(open(db), new RegExp(`could not count ${name} \\(HTTP ${reply.status}\\)`));
      });
    }
  }
});

// ---------------------------------------------------------------------------

describe("Continue practice answers the tap", () => {
  const summary = appFile("src/components/practice/SessionSummary.tsx");
  // The header and the bars are the real ones, so a class or a link that comes
  // from them is checked too. Only the two pictures of the mountain are faked.
  const picture = { __esModule: true, default: { src: "/mountain.webp", width: 1, height: 1 } };
  const PARTS = {
    "@/components/climb/ResultHeader": appFile("src/components/climb/ResultHeader.tsx")({
      "@/components/climb/Mountain": appFile("src/components/climb/Mountain.tsx")({
        "./mountain-phone.webp": picture,
        "./mountain-wide.webp": picture,
        "./way": way,
      }),
    }),
    "@/components/practice/QuestionBar": appFile("src/components/practice/QuestionBar.tsx")({}),
    "@/components/app/icons": appFile("src/components/app/icons.tsx")({}),
  };
  const NEXT_SET = "/app/question-bank/math/practice?len=10&mode=without&s=2";
  const results = [true, true, false].map((correct, i) => ({
    questionId: `question-${i}`,
    skill: "Linear functions",
    correct,
    seconds: 40,
  }));

  async function endOfSet(tap: string | null, props: Props = {}): Promise<Piece[]> {
    const { SessionSummary } = summary(PARTS);
    tapped = tap;
    try {
      return await draw(
        jsx(SessionSummary, {
          results,
          totalQuestions: 3,
          returnHref: "/app/question-bank/math",
          onPracticeAgain: nothing,
          continueHref: NEXT_SET,
          remainingUnseen: 18,
          checkpointSaved: true,
          ...props,
        })
      );
    } finally {
      tapped = null;
    }
  }

  test("it says Starting… while the next set is on its way, and keeps its second line", async () => {
    const left = "15 you have not seen left";
    assert.deepEqual(lines(linkTo(await endOfSet(null), NEXT_SET)), ["Continue practice", left]);
    assert.deepEqual(lines(linkTo(await endOfSet(NEXT_SET), NEXT_SET)), ["Starting…", left]);
  });

  test("nothing but the word changes, so the button keeps its size", async () => {
    const shape = (link: Drawn) => tags([link]).map((t) => [t.tag, t.props.className]);
    const resting = linkTo(await endOfSet(null), NEXT_SET);
    assert.deepEqual(shape(linkTo(await endOfSet(NEXT_SET), NEXT_SET)), shape(resting));
    // Tailwind's 11 is 44px, the smallest a control may be here.
    const height = String(resting.props.className).match(/\bmin-h-(\d+)\b/);
    assert.ok(height && Number(height[1]) >= 11, "the button is under 44px tall");
  });

  test("a tap on another link is not this button's news", async () => {
    const [label] = lines(linkTo(await endOfSet("/app/mistakes"), NEXT_SET));
    assert.equal(label, "Continue practice");
  });

  // Why no other link here needs the word: a route with a loading.tsx of its
  // own shows it the moment the link is tapped. Continue cannot - only its
  // query changes, and Next keeps the screen it has.
  test("every other way on from here has a loading screen of its own", async () => {
    // The folder behind an address: the named one, else the [param] one.
    const folder = (href: string) =>
      href
        .split("?")[0]
        .split("/")
        .filter(Boolean)
        .reduce((dir, part) => {
          const inside = readdirSync(path.join(ROOT, dir));
          return `${dir}/${inside.includes(part) ? part : inside.find((name) => name.startsWith("["))}`;
        }, "src/app");

    const ways = new Set<string>();
    for (const returnHref of ["/app/question-bank/math", "/app/question-bank/rw", "/app/saved", "/app/mistakes"]) {
      for (const { tag, props } of tags(await endOfSet(null, { returnHref }))) {
        if (tag === "a" && props.href !== NEXT_SET) ways.add(String(props.href));
      }
    }
    for (const list of ["saved", "mistakes"]) {
      const all = read(`src/app/app/${list}/page.tsx`).match(/href="(\/app\/practice\?[^"]*)"/);
      assert.ok(all, `the Practice them all link has left ${list}`);
      ways.add(all[1]);
    }
    // At least the seven ways this was written against. The question chips
    // added on Dec 26 (audit F-052) bring more, all into /app/practice.
    assert.ok(ways.size >= 7, `only ${ways.size} ways on were found`);
    for (const href of ways) {
      assert.ok(existsSync(path.join(ROOT, folder(href), "loading.tsx")), `${href} has no loading.tsx`);
    }
  });
});
