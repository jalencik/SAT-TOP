import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as instrumentation from "@/instrumentation";
import {
  ERRORS_ON_PAGE,
  digestsWithoutWords,
  errorKind,
  groupErrors,
  sameWords,
  type ErrorKind,
} from "@/instrumentation";
import * as adminResult from "@/lib/admin-result";
import type { ClientErrorRow } from "@/lib/client-errors";
import { isLiveExamLock } from "@/lib/exam-containment";
import * as roles from "@/lib/roles";
import * as tashkent from "@/lib/tashkent-time";

// THE OWNER MET 51 ERRORS THAT WERE REALLY A HANDFUL.
//
// In production a student's browser is not told what a server error said, so its
// record says "Minified React error #441". The server's own record has the real
// words, and the two share a digest. The same fault also gets a new digest after
// every deploy, so it came back as many separate cards.
//
// The records below have the shape, the counts, the digests and the words of the
// real 51 (read on the live site), with invented people.

const LOCK = "This question is part of a mock exam you have in progress.";
const SLOW = '{"message":"Gateway Timeout"}';
const TRANSLATED =
  "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.";
const REFUSED = "Invalid Server Actions request.";
const HIDDEN =
  "Minified React error #441; visit https://react.dev/errors/441 for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
const PHONE =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const PRACTICE = "/app/question-bank/[section]/practice";

let made = 0;
function record(createdAt: string, page: string, rest: Partial<ClientErrorRow>): ClientErrorRow {
  return {
    id: `record-${++made}`,
    userId: null,
    path: page,
    message: "",
    digest: null,
    boundary: "root",
    userAgent: null,
    resolvedAt: null,
    createdAt,
    serverMessage: null,
    ...rest,
  };
}
// What recordServerError() writes, and what reportClientError() writes.
const onServer = (at: string, page: string, digest: string, serverMessage: string) =>
  record(at, page, { message: "Server render failed - see server_message", digest, serverMessage });
const onPhone = (at: string, page: string, message: string, rest: Partial<ClientErrorRow> = {}) =>
  record(at, page, { message, boundary: "app", userAgent: PHONE, ...rest });

const hoursAfter = (start: string, hours: number) =>
  new Date(Date.parse(start) + hours * 3_600_000).toISOString();

const REAL: ClientErrorRow[] = [
  // Practice refused a question that was on a mock still open: 24 on the server,
  // under three digests, and one of those times the phone reported it as well.
  onServer("2026-09-08T16:08:01Z", PRACTICE, "1626501941", LOCK),
  onPhone("2026-09-08T16:08:03Z", "/app/question-bank/math/practice", HIDDEN, {
    userId: "user_one",
    digest: "1626501941",
  }),
  onServer("2026-09-08T18:19:40Z", "/app/practice", "1203084837", LOCK),
  ...Array.from({ length: 22 }, (_, i) =>
    onServer(hoursAfter("2026-09-08T19:00:00Z", i * 47), PRACTICE, "383257865", LOCK)
  ),
  // The database did not answer in time.
  ...["2026-09-11T05:10:00Z", "2026-09-12T15:31:00Z", "2026-09-13T06:02:00Z", "2026-09-14T09:45:00Z"].map((at) =>
    onServer(at, PRACTICE, "1201229539@E394", SLOW)
  ),
  ...["2026-09-12T16:00:00Z", "2026-09-14T10:20:00Z"].map((at) =>
    onServer(at, "/app/mocks/[sessionId]", "1201229539@E394", SLOW)
  ),
  onServer("2026-09-13T07:00:00Z", "/app/community", "4262303692@E394", SLOW),
  onServer("2026-09-12T03:50:05Z", "/app", "4262303692@E394", SLOW),
  onPhone("2026-09-12T03:50:09Z", "/app", HIDDEN, { userId: "user_two", digest: "4262303692@E394" }),
  // The browser's translator: two people signing up, and three students.
  ...[
    onPhone("2026-09-10T08:00:00Z", "/sign-in/create/verify-email-address", TRANSLATED),
    onPhone("2026-09-10T08:04:00Z", "/sign-in/create/verify-email-address", TRANSLATED),
    onPhone("2026-09-10T12:00:00Z", "/app", TRANSLATED, { userId: "user_three" }),
    onPhone("2026-09-11T12:00:00Z", "/app/question-bank/math", TRANSLATED, { userId: "user_three" }),
    onPhone("2026-09-11T13:00:00Z", "/app/question-bank", TRANSLATED, { userId: "user_four" }),
    onPhone("2026-09-12T13:00:00Z", "/app/question-bank/math/practice", TRANSLATED, { userId: "user_five" }),
  ].map((r) => ({ ...r, boundary: "global" as const })),
  // Requests that did not come from the site's own pages.
  ...["2026-09-06T12:18:01Z", "2026-09-06T12:18:05Z", "2026-09-06T12:18:09Z"].map((at) =>
    onServer(at, "/app/past-papers/[sectionId]", "2176964682@E80", REFUSED)
  ),
  onServer("2026-09-07T10:00:00Z", "/app/mistakes", "2176964682@E80", REFUSED),
  // Left behind by our own testing.
  ...["2026-09-06T09:00:00Z", "2026-09-06T09:20:00Z"].map((at) =>
    onServer(at, "/", "2302261911", "The destination stream closed early.")
  ),
  ...["00", "10", "20", "30", "40"].map((minute) =>
    onServer(
      `2026-09-05T11:${minute}:00Z`,
      "/wm-preview",
      "3352727478",
      "No signed-in Clerk user - this route should be behind clerkMiddleware(). Check src/proxy.ts's matcher covers it."
    )
  ),
];

describe("51 records, and what they really were", () => {
  const causes = groupErrors(REAL);

  test("one entry per cause, the one seen last first", () => {
    assert.equal(REAL.length, 51);
    assert.deepEqual(
      causes.map((c) => [c.kind, c.records.length]),
      [
        ["locked", 25],
        ["database", 9],
        ["translator", 6],
        ["refused", 4],
        ["offline", 2],
        ["other", 5],
      ]
    );
  });

  test("how often it happened, and to how many people", () => {
    assert.deepEqual(
      causes.map((c) => [c.kind, c.times, c.people, c.onServer, c.signedOut]),
      [
        // 25 records of 24 failures: the student's phone and the server both
        // wrote down the one at 16:08.
        ["locked", 24, 1, 23, 0],
        ["database", 8, 1, 7, 0],
        ["translator", 6, 3, 0, 2],
        ["refused", 4, 0, 4, 0],
        ["offline", 2, 0, 2, 0],
        ["other", 5, 0, 5, 0],
      ]
    );
  });

  test("a digest finds the server's real words for the phone that was not told", () => {
    const [locked, database] = causes;
    assert.deepEqual(locked.serverSaid, [LOCK]);
    assert.deepEqual(database.serverSaid, [SLOW]);
    assert.deepEqual(database.phoneSaid, [HIDDEN]);
  });

  test("the order the records arrive in changes nothing", () => {
    const summary = (rows: ClientErrorRow[]) => groupErrors(rows).map((c) => [c.key, c.times, c.records[0].id]);
    assert.deepEqual(summary([...REAL].reverse()), summary(REAL));
  });
});

describe("what counts as the same fault", () => {
  const at = "2026-10-01T10:00:00Z";
  const entries = (...rows: ClientErrorRow[]) => groupErrors(rows).length;

  test("records with one digest are one entry, whatever page or screen they came from", () => {
    assert.equal(
      entries(
        onPhone(at, "/app", HIDDEN, { digest: "11" }),
        onPhone(at, "/app/saved", HIDDEN, { digest: "11", boundary: "root" }),
        onServer(at, "/app/mistakes", "11", "relation does not exist")
      ),
      1
    );
  });

  test("two digests nobody has the words for stay two entries", () => {
    assert.equal(
      entries(onPhone(at, "/app", HIDDEN, { digest: "11" }), onPhone(at, "/app", HIDDEN, { digest: "22" })),
      2
    );
  });

  test("without a digest, ids and numbers in the message do not make it a new fault", () => {
    const missing = (id: string, n: number) => onPhone(at, "/app", `Question ${id} has no choice ${n}`);
    assert.equal(
      entries(missing("0f3c2a91-7b1e-4c55-9a20-5d1e8f6b7c21", 3), missing("a81bc81b-dead-4e5d-abff-90865d1e13b1", 12)),
      1
    );
    // The number of a numbered React error is the whole message.
    assert.equal(
      entries(
        onPhone(at, "/app", "Minified React error #310; visit https://react.dev/errors/310"),
        onPhone(at, "/app", "Minified React error #185; visit https://react.dev/errors/185")
      ),
      2
    );
  });

  test("but how much of the screen was lost does", () => {
    const words = "Cannot read properties of undefined (reading 'id')";
    assert.equal(entries(onPhone(at, "/app", words), onPhone(at, "/app", words, { boundary: "global" })), 2);
  });

  test("a server record counts by itself unless a phone reported the same minute", () => {
    const times = (secondsLater: number) =>
      groupErrors([
        onServer(at, "/app", "11", SLOW),
        onPhone(hoursAfter(at, secondsLater / 3600), "/app", HIDDEN, { digest: "11", userId: "user_one" }),
      ])[0].times;
    assert.equal(times(4), 1);
    assert.equal(times(600), 2);
  });

  test("a visitor cannot pass for the server by copying its message", () => {
    const [cause] = groupErrors([onPhone(at, "/", "Server render failed - see server_message")]);
    assert.deepEqual([cause.onServer, cause.signedOut], [0, 1]);
  });
});

describe("the faults this project knows, by the words computers use for them", () => {
  // The lock's sentence is ours: reword it there and it must be reworded here.
  assert.ok(isLiveExamLock(new Error(LOCK)));

  const SAID: Record<Exclude<ErrorKind, "other">, string[]> = {
    locked: [LOCK],
    database: [
      SLOW,
      "[admin] could not count bug_reports (HTTP 504)",
      '{"code":"57014","details":null,"hint":null,"message":"canceling statement due to statement timeout"}',
      '{"message":"TypeError: fetch failed","details":"","hint":"","code":""}',
    ],
    translator: [
      TRANSLATED,
      "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
      "The object can not be found here.",
    ],
    refused: [REFUSED],
    "old-page": [
      "Failed to load chunk /_next/static/chunks/0a7c-1f2e.js from module 48123",
      "Loading chunk 29 failed.",
      "Failed to find Server Action. This request might be from an older or newer deployment.",
      'Server Action "40c1" was not found on the server.',
      "Failed to fetch dynamically imported module: https://satop.uz/_next/static/chunks/12.js",
    ],
    offline: [
      "Failed to fetch",
      "TypeError: Failed to fetch",
      "Load failed",
      "NetworkError when attempting to fetch resource.",
      "The destination stream closed early.",
    ],
  };
  for (const [kind, messages] of Object.entries(SAID)) {
    for (const message of messages) {
      test(`${kind}: ${message.slice(0, 60)}`, () => assert.equal(errorKind(message), kind));
    }
  }

  test("anything else is not guessed at", () => {
    for (const message of ["Cannot read properties of null", "The image load failed", "column q.stem does not exist"]) {
      assert.equal(errorKind(message), "other", message);
    }
  });

  test("taking the ids and numbers out keeps the words", () => {
    assert.equal(sameWords("Row 12 of  user_2abC4dEf is\nempty"), "Row # of # is empty");
  });
});

// ---------------------------------------------------------------------------
// The page and the server file, each run whole with its imports faked, as in
// tests/counts-and-buttons.test.ts: neither can be imported under the
// react-server condition this runner uses.

const ROOT = path.resolve(__dirname, "..");

type Props = Record<string, unknown>;
type Jsx = { type: unknown; props: Props };
type Drawn = { tag: string; props: Props; inside: Piece[] };
type Piece = Drawn | string;

const jsx = (type: unknown, props: Props): Jsx => ({ type, props });
const Fragment = Symbol("Fragment");

function appFile(file: string, fakes: Props): Props {
  const js = ts.transpileModule(readFileSync(path.join(ROOT, file), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: file,
  }).outputText;
  const imports: Props = { "react/jsx-runtime": { jsx, jsxs: jsx, Fragment }, "@/instrumentation": instrumentation, ...fakes };
  const exported: Props = {};
  vm.runInThisContext(`(function (exports, require) {\n${js}\n})`, { filename: file })(exported, (name: string) => {
    assert.ok(name in imports, `${file} imports ${name}, and this test has no stand-in for it`);
    return imports[name];
  });
  return exported;
}

async function draw(node: unknown): Promise<Piece[]> {
  const it = await node;
  if (it === null || it === undefined || typeof it === "boolean") return [];
  if (typeof it === "string" || typeof it === "number") return [String(it)];
  if (Array.isArray(it)) return (await Promise.all(it.map(draw))).flat();
  const { type, props } = it as Jsx;
  if (typeof type === "function") return draw(type(props));
  if (type === Fragment) return draw(props.children);
  return [{ tag: String(type), props, inside: await draw(props.children) }];
}

const text = (pieces: Piece[]): string => pieces.map((p) => (typeof p === "string" ? p : text(p.inside))).join("");
const tags = (pieces: Piece[], tag: string): Drawn[] =>
  pieces.flatMap((p) => (typeof p === "string" ? [] : [...(p.tag === tag ? [p] : []), ...tags(p.inside, tag)]));
const without = (pieces: Piece[], tag: string): Piece[] =>
  pieces
    .filter((p) => typeof p === "string" || p.tag !== tag)
    .map((p) => (typeof p === "string" ? p : { ...p, inside: without(p.inside, tag) }));

describe("the Errors page, drawn", () => {
  const nothing = () => null;

  async function open(records: ClientErrorRow[], { role = "owner", all = undefined as string | undefined } = {}) {
    const reads: unknown[] = [];
    const { default: Page } = appFile("src/app/app/admin/errors/page.tsx", {
      "next/navigation": {
        notFound: () => {
          throw new Error("not found");
        },
      },
      "@/lib/client-errors": {
        listClientErrors: async (options: unknown) => {
          reads.push(options);
          return records;
        },
      },
      "@/lib/profile": { syncCurrentProfile: async () => ({ role }) },
      "@/lib/roles": roles,
      "@/lib/tashkent-time": tashkent,
      "@/components/admin/ResolveErrorButton": {
        ResolveErrorButton: ({ id }: { id: string }) => jsx("button", { id, children: "Mark resolved" }),
      },
      "@/components/app/BackLink": { BackLink: nothing },
      "@/components/app/icons": { CheckIcon: nothing },
      "@/components/practice/exam-icons": { ChevronDownIcon: nothing },
    });
    const screen = () => draw(jsx(Page, { searchParams: Promise.resolve({ all }) }));
    return { reads, screen };
  }
  const entriesOf = async (records: ClientErrorRow[], options = {}) =>
    tags(await (await open(records, options)).screen(), "li");
  const title = (entry: Drawn) => text(tags([entry], "h2"));

  test("six entries for the 51 records, each with what happened in plain words", async () => {
    const screen = await (await open(REAL)).screen();
    assert.match(text(screen), /51 records, 6 causes\./);
    assert.deepEqual(tags(screen, "li").map(title), [
      "A question kept closed by a mock exam",
      "The database was too slow",
      "The browser's translator broke the page",
      "A request from a strange address was refused",
      "The internet connection dropped",
      "Something broke on /wm-preview",
    ]);
  });

  test("how often, to whom, when and where", async () => {
    const [locked, database, translator, refused] = (await entriesOf(REAL)).map((entry) => text([entry]));
    assert.match(locked, /Happened 24 times, to at least 1 person\./);
    assert.match(locked, /Last seen Oct 20, 3:00 AM on Question Bank\. Also seen on the practice screen\./);
    assert.match(locked, /Caught on the server 23 of those times: it sees that a page failed, but not who was there\./);
    assert.match(database, /Also seen on Question Bank, Community, and Home\./);
    assert.match(translator, /Happened 6 times, to at least 3 people\./);
    assert.doesNotMatch(translator, /Caught on the server/, "a phone sent these");
    assert.match(refused, /Happened 4 times\./);
    assert.match(refused, /Caught on the server: it sees/);
  });

  test("the computer's words are all there, and only behind a closed toggle", async () => {
    const entries = await entriesOf(REAL);
    for (const entry of entries) {
      const [toggle, ...others] = tags([entry], "details");
      assert.equal(others.length, 0);
      assert.ok(!("open" in toggle.props), "closed until it is pressed");
      assert.match(text([toggle]), /You are not meant to understand this\./);
      assert.doesNotMatch(
        text(without([entry], "details")),
        /Gateway|removeChild|React|Mozilla|\/app|digest|\d{6}/,
        title(entry)
      );
    }
    const [, database, translator] = entries.map((entry) => text(tags([entry], "details")));
    for (const part of [SLOW, HIDDEN, "1201229539@E394, 4262303692@E394", "/app/mocks/[sessionId]", PHONE]) {
      assert.ok(database.includes(part), `${part} is what whoever fixes it needs`);
    }
    assert.ok(translator.includes(TRANSLATED));
  });

  test("one button per entry, for every record in it", async () => {
    const pressed = (await entriesOf(REAL)).map((entry) => {
      const buttons = tags([entry], "button");
      assert.equal(buttons.length, 1, title(entry));
      return String(buttons[0].props.id).split(",");
    });
    assert.deepEqual(
      pressed.map((ids) => ids.length),
      [25, 9, 6, 4, 2, 5]
    );
    assert.deepEqual(pressed.flat().sort(), REAL.map((r) => r.id).sort());
  });

  test("with the resolved ones shown, the button takes only what is still open", async () => {
    const [oldest, ...rest] = groupErrors(REAL)[0].records.toReversed();
    const mixed = await entriesOf([{ ...oldest, resolvedAt: "2026-10-21T00:00:00Z" }, ...rest], { all: "1" });
    assert.deepEqual(String(tags(mixed, "button")[0].props.id).split(",").sort(), rest.map((r) => r.id).sort());
    const [done] = await entriesOf([{ ...oldest, resolvedAt: "2026-10-21T00:00:00Z" }], { all: "1" });
    assert.equal(tags([done], "button").length, 0);
    assert.match(text([done]), /Resolved$/);
  });

  test("a fault it does not know is said to be unknown, on a page he can recognize", async () => {
    const at = "2026-12-16T10:15:00Z";
    const [entry] = await entriesOf([onPhone(at, "/app/performance", HIDDEN, { digest: "99", userId: "user_one" })]);
    assert.equal(title(entry), "Something broke on Performance");
    assert.match(text([entry]), /The site does not know what caused this/);
    assert.match(text([entry]), /Happened once, to 1 person\.Last seen Dec 16, 3:15 PM on Performance\./);
  });

  test("words that nobody signed for are marked as such", async () => {
    const at = "2026-12-16T10:15:00Z";
    const warning = /Nobody was signed in when this was sent/;
    const [stranger] = await entriesOf([onPhone(at, "/", "Buy now")]);
    assert.match(text([stranger]), /Happened once, with nobody signed in\./);
    assert.match(text([stranger]), warning);
    const [student] = await entriesOf([onPhone(at, "/", "Buy now", { userId: "user_one" })]);
    assert.doesNotMatch(text([student]), warning);
  });

  test("nobody is named", async () => {
    assert.doesNotMatch(text(await (await open(REAL)).screen()), /user_/);
  });

  test("a student who types the address costs no read", async () => {
    const { reads, screen } = await open(REAL, { role: "student" });
    await assert.rejects(screen(), /not found/);
    assert.deepEqual(reads, []);
  });

  test("with nothing on the list it says so", async () => {
    assert.match(text(await (await open([])).screen()), /Nothing broken right now/);
    assert.match(text(await (await open([], { all: "1" })).screen()), /Nothing recorded yet/);
  });
});

describe("reading and resolving, against a pretend database", () => {
  // Writes down each call and each query in order, and answers with the replies.
  function server(replies: unknown[], { staff = true, userId = "user_one" } = {}) {
    const did: string[] = [];
    const chain = (steps: string): unknown =>
      new Proxy(() => {}, {
        get: (_, name) => {
          if (name !== "then") return (...args: unknown[]) => chain(`${steps} ${String(name)}${JSON.stringify(args)}`);
          did.push(steps);
          const reply = Promise.resolve(replies.shift() ?? { data: [], count: 0, error: null });
          return reply.then.bind(reply);
        },
      });
    const actions = appFile("src/lib/client-errors.ts", {
      "@clerk/nextjs/server": { auth: async () => ({ userId }) },
      "next/headers": { headers: async () => new Headers({ "user-agent": PHONE }) },
      "@/lib/supabase/server": {
        createServerSupabaseClient: () => ({
          from: (table: string) => chain(table),
          rpc: async () => ({ data: true, error: null }),
        }),
      },
      "@/lib/require-admin": {
        requireStaffAdmin: async () => {
          did.push("staff check");
          if (!staff) throw new Error("Access denied");
        },
      },
      "@/lib/admin-result": adminResult,
    });
    return { did, actions: actions as Record<string, (input?: unknown) => Promise<unknown>> };
  }
  // A row the way the table has it.
  const stored = (r: ClientErrorRow) => ({
    id: r.id,
    user_id: r.userId,
    path: r.path,
    message: r.message,
    server_message: r.serverMessage,
    digest: r.digest,
    boundary: r.boundary,
    user_agent: r.userAgent,
    resolved_at: r.resolvedAt,
    created_at: r.createdAt,
  });
  const hidden = onPhone("2026-10-01T10:00:00Z", "/app", HIDDEN, { digest: "77", userId: "user_one" });

  test("one press resolves every record of an entry in one statement, after the staff check", async () => {
    const { did, actions } = server([{ error: null }]);
    assert.deepEqual(await actions.resolveClientError("a,b,c"), { ok: true });
    assert.equal(did.length, 2);
    assert.equal(did[0], "staff check");
    assert.match(did[1], /^client_errors update\[\{"resolved_at":"[^"]+"\}\] in\["id",\["a","b","c"\]\]$/);
  });

  test("somebody who is not staff changes nothing", async (t) => {
    t.mock.method(console, "error", () => {});
    const { did, actions } = server([], { staff: false });
    assert.equal(((await actions.resolveClientError("a")) as { ok: boolean }).ok, false);
    await assert.rejects(actions.listClientErrors(), /Access denied/);
    assert.deepEqual(did, ["staff check", "staff check"]);
  });

  test("the list is one read of a limited number of records", async () => {
    const { did, actions } = server([{ data: REAL.map(stored), error: null }]);
    assert.deepEqual(await actions.listClientErrors(), REAL);
    assert.equal(did.length, 2, "every digest had its words, so nothing more was asked");
    assert.match(did[1], new RegExp(`limit\\[${ERRORS_ON_PAGE}\\] is\\["resolved_at",null\\]$`));
  });

  test("words on a record that is not in the list are looked up once, by digest", async () => {
    const { did, actions } = server([
      { data: [stored(hidden)], error: null },
      { data: [{ digest: "77", server_message: SLOW }], error: null },
    ]);
    const [row] = (await actions.listClientErrors()) as ClientErrorRow[];
    assert.equal(row.serverMessage, SLOW);
    assert.equal(did.length, 3);
    assert.match(did[2], /in\["digest",\["77"\]\].*limit\[/);
  });

  test("and if that look fails, the list still opens", async (t) => {
    const logged = t.mock.method(console, "error", () => {});
    const { actions } = server([
      { data: [stored(hidden)], error: null },
      { data: null, error: { message: "Gateway Timeout" } },
    ]);
    assert.deepEqual(await actions.listClientErrors(), [hidden]);
    assert.equal(logged.mock.callCount(), 1);
  });

  test("only a digest Next could have made goes into that query", () => {
    const sent = (digest: string) => onPhone("2026-10-01T10:00:00Z", "/app", HIDDEN, { digest });
    assert.deepEqual(digestsWithoutWords([sent("77"), sent("88@E394"), sent('9"),id.neq.(0'), sent("77")]), ["77", "88@E394"]);
    assert.deepEqual(digestsWithoutWords([sent("77"), onServer("2026-10-01T10:00:00Z", "/app", "77", SLOW)]), []);
  });

  test("the number React sends instead of the real words is not stored as if it were them", async () => {
    const insertOf = async (message: string) => {
      const { did, actions } = server([]);
      await actions.reportClientError({ path: "/app", message, digest: "77", boundary: "app" });
      return did.find((step) => step.includes("insert")) ?? "";
    };
    assert.match(await insertOf(HIDDEN), /"message":"Server render failed \(real message captured server-side\)"/);
    assert.match(await insertOf(TRANSLATED), /"message":"Failed to execute 'removeChild'/);
  });
});
