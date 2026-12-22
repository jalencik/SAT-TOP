import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import Module from "node:module";

// THE /app FRAME EVERY SIGNED-IN SCREEN SITS IN.
//
// src/app/app/layout.tsx wraps every page a student opens, and src/app/
// loading.tsx sits above it - so until that layout resolves, the student sees
// the generic loader instead of the sidebar, the bottom bar and the page's own
// skeleton. Whatever the layout waits on, every screen waits on. This file
// pins what the layout is allowed to wait on, what it ships to the browser,
// and what happens when a screen inside it fails.
//
//   1. The unread-message badge costs ONE database round trip, not two in a
//      row, and that one trip is still scoped to the signed-in student.
//   2. A returning student's 6-hourly Clerk refresh is AWAITED, inside the
//      request, before the profile is handed back - never pushed into after().
//      A deferral was tried and reverted: nothing could prove Netlify runs the
//      deferred work, a silent miss would freeze names, avatars and the
//      OWNER_EMAILS re-assertion, and a late write could undo an admin's edit.
//      The saving was one Clerk call per student per six hours. The profile
//      read stays filtered by the signed-in student's id, and the layout's own
//      comment must not tell the next reader the refresh is free.
//   3. Profile's "Member since" reads the account row it already has instead
//      of calling Clerk's Backend API on every visit, and prints the month in
//      Tashkent's calendar, not the UTC server's.
//   4. The /app ClerkProvider stays, because it is what keeps a three-hour
//      mock's session alive - and it keeps Clerk's UI, because the Clerk it
//      loads is the same one /sign-in and /sign-up are handed when a student
//      reaches them from /app without a page reload.
//   5. "Try again" on the error screens refetches. reset() alone re-renders
//      the same failed server payload, so the error simply comes back.
//
// HOW THIS FILE REACHES "use server" MODULES. profile.ts and support.ts pull
// in @clerk/nextjs/server and the service-role Supabase client, neither of
// which loads under --conditions=react-server. Same answer as
// tests/bug-report-attachment.test.ts: swap the imports that throw, run the
// real code. Every query, filter and branch exercised below is the real one.
//
// Pages and "use client" files cannot be imported at all under that
// condition, so those are checked as source text, comments stripped - the
// house pattern (tests/a11y.test.ts, tests/responsiveness.test.ts).

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: a file can arrive with \r\n. Normalised before anything
// is matched, or a pattern written with \n fails on code that never changed.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
// The files explain their own history in prose - including the very lines
// these checks forbid - so an absence assertion must not read the comments.
const stripComments = (src: string) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project-under-test.supabase.co";

const SIGNED_IN = "user_31Kq0signedin";
const HOUR = 60 * 60 * 1000;
const ACCOUNT_CREATED = "2026-03-14T09:30:00.000Z";

// ---------------------------------------------------------------------------
// Fakes: recorders, not a mock framework. Only what the real modules ask for.

type ProfileRow = {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  role: string;
  exam_date: string | null;
  target_score: number | null;
  figure_theme: string | null;
  updated_at: string;
  created_at: string;
};

let storedProfile: ProfileRow | null = null;
let profileReadError: { message: string } | null = null;
const profileSelects: string[] = [];
// Every .eq() on the profiles table, in order, so the read's user-id filter is
// checked rather than assumed (CLAUDE.md non-negotiable #3).
const profileFilters: [string, unknown][] = [];
const profileUpserts: Record<string, unknown>[] = [];

// Every NETWORK call to Clerk, by either route profile.ts could take to it -
// currentUser(), or a client built with clerkClient(). Building the client
// object is not one, so it is not recorded; fetching the user is.
const clerkFetches: string[] = [];
let clerkUser: {
  id: string;
  firstName: string | null;
  lastName: string | null;
  imageUrl: string;
  primaryEmailAddress: { emailAddress: string } | null;
} | null = null;
let clerkFails = false;

const fetchClerkUser = async (via: string) => {
  clerkFetches.push(via);
  if (clerkFails) throw new Error("Clerk Backend API unreachable");
  return clerkUser;
};

// after(): held here and never run. profile.ts must not hand it anything, so a
// test that finds work in here has caught the refresh being deferred again.
const handedToAfter: (() => unknown)[] = [];

type SupportCall = {
  table: string;
  select?: string;
  options?: { count?: string; head?: boolean };
  filters: [string, string, unknown][];
};
const supportCalls: SupportCall[] = [];
let unreadCount = 0;
let supportFailure: { message: string } | null = null;

function profilesTable() {
  let pendingUpsert: Record<string, unknown> | null = null;
  const b = {
    select(cols: string) {
      profileSelects.push(cols);
      return b;
    },
    eq(col: string, value: unknown) {
      profileFilters.push([col, value]);
      return b;
    },
    upsert(payload: Record<string, unknown>) {
      pendingUpsert = payload;
      profileUpserts.push(payload);
      return b;
    },
    async maybeSingle() {
      if (profileReadError) return { data: null, error: profileReadError };
      return { data: storedProfile, error: null };
    },
    async single() {
      if (pendingUpsert) {
        const base: ProfileRow = storedProfile ?? {
          id: SIGNED_IN,
          email: "",
          name: null,
          avatar_url: null,
          role: "student",
          exam_date: null,
          target_score: null,
          figure_theme: "dark",
          updated_at: new Date().toISOString(),
          created_at: ACCOUNT_CREATED,
        };
        storedProfile = { ...base, ...pendingUpsert } as ProfileRow;
      }
      return { data: storedProfile, error: null };
    },
  };
  return b;
}

function supportTable(table: string) {
  const call: SupportCall = { table, filters: [] };
  supportCalls.push(call);
  const b = {
    select(cols: string, options?: SupportCall["options"]) {
      call.select = cols;
      call.options = options;
      return b;
    },
    eq(col: string, value: unknown) {
      call.filters.push(["eq", col, value]);
      return b;
    },
    in(col: string, value: unknown) {
      call.filters.push(["in", col, value]);
      return b;
    },
    then(resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) {
      const answer =
        table === "support_threads"
          ? { data: [{ id: "thread-1" }, { id: "thread-2" }], error: null }
          : { data: null, count: unreadCount, error: supportFailure };
      return Promise.resolve(answer).then(resolve, reject);
    },
  };
  return b;
}

const fakeSupabase = {
  from(table: string) {
    if (table === "profiles") return profilesTable();
    if (table === "support_threads" || table === "support_messages") return supportTable(table);
    throw new Error(`the shell touched an unexpected table: ${table}`);
  },
};

type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const cjs = Module as unknown as { _load: Loader };
const realLoad = cjs._load;
cjs._load = function (this: unknown, request: string, ...rest: unknown[]) {
  if (request === "@clerk/nextjs/server") {
    return {
      __esModule: true,
      auth: async () => ({ userId: SIGNED_IN }),
      currentUser: () => fetchClerkUser("currentUser"),
      clerkClient: async () => ({
        users: { getUser: (id: string) => fetchClerkUser(`getUser:${id}`) },
      }),
    };
  }
  if (request === "next/server") {
    return {
      __esModule: true,
      after: (task: () => unknown) => {
        handedToAfter.push(task);
      },
    };
  }
  if (request === "next/cache") return { __esModule: true, revalidatePath: () => {} };
  if (request === "@/lib/supabase/server") {
    return { __esModule: true, createServerSupabaseClient: () => fakeSupabase };
  }
  if (request === "@/lib/email") {
    return { __esModule: true, sendEmail: async () => ({ sent: false, reason: "test" }) };
  }
  return realLoad.call(this, request, ...rest);
};

const loadProfile = () => import("../src/lib/profile");
const loadSupport = () => import("../src/lib/support");

const row = (overrides: Partial<ProfileRow> = {}): ProfileRow => ({
  id: SIGNED_IN,
  email: "aziza@example.com",
  name: "Aziza Karimova",
  avatar_url: null,
  role: "student",
  exam_date: null,
  target_score: 1400,
  figure_theme: "dark",
  updated_at: new Date().toISOString(),
  created_at: ACCOUNT_CREATED,
  ...overrides,
});

const staleBy = (ms: number) => new Date(Date.now() - ms).toISOString();

beforeEach(() => {
  storedProfile = null;
  profileReadError = null;
  profileSelects.length = 0;
  profileFilters.length = 0;
  profileUpserts.length = 0;
  clerkFetches.length = 0;
  clerkFails = false;
  clerkUser = {
    id: SIGNED_IN,
    firstName: "Aziza",
    lastName: "Rahimova",
    imageUrl: "https://img.clerk.com/aziza.png",
    primaryEmailAddress: { emailAddress: "aziza@example.com" },
  };
  handedToAfter.length = 0;
  supportCalls.length = 0;
  unreadCount = 0;
  supportFailure = null;
  delete process.env.OWNER_EMAILS;
  delete process.env.ADMIN_EMAILS;
});

// ---------------------------------------------------------------------------
// 1. The unread badge

describe("the unread-message badge costs one round trip, scoped to the student", () => {
  test("it is a single query, not a thread lookup followed by a message count", async () => {
    // Two reads in a row is two round trips on Uzbek mobile data before the
    // nav can paint. The count can follow the thread_id foreign key instead.
    unreadCount = 2;
    const { countUnreadForUser } = await loadSupport();
    assert.equal(await countUnreadForUser(), 2);
    assert.equal(supportCalls.length, 1, "the badge made more than one database call");
    assert.equal(supportCalls[0].table, "support_messages");
  });

  test("the one query only counts the signed-in student's own threads", async () => {
    // CLAUDE.md non-negotiable #3. Without !inner, an embedded filter narrows
    // the embedded rows but not the messages - the count would be every
    // student's unread messages added together.
    const { countUnreadForUser } = await loadSupport();
    await countUnreadForUser();
    const [call] = supportCalls;
    assert.match(call.select ?? "", /support_threads!inner\(/, "the thread join is not an inner join");
    assert.deepEqual(
      call.filters.find(([, col]) => col === "support_threads.user_id"),
      ["eq", "support_threads.user_id", SIGNED_IN],
      "the count is not filtered by the signed-in student's id"
    );
  });

  test("it counts only staff messages the student has not read, without fetching rows", async () => {
    const { countUnreadForUser } = await loadSupport();
    await countUnreadForUser();
    const [call] = supportCalls;
    assert.deepEqual(call.options, { count: "exact", head: true });
    assert.ok(call.filters.some(([op, col, v]) => op === "eq" && col === "from_admin" && v === true));
    assert.ok(call.filters.some(([op, col, v]) => op === "eq" && col === "read_by_user" && v === false));
  });

  test("a failed count is still loud, not a silent zero", async () => {
    supportFailure = { message: "connection reset" };
    const { countUnreadForUser } = await loadSupport();
    await assert.rejects(countUnreadForUser());
  });
});

// ---------------------------------------------------------------------------
// 2. The 6-hourly Clerk refresh
//
// A stale row is refreshed from Clerk INSIDE the request, and the profile the
// shell gets back is the refreshed one. That costs a returning student one
// Clerk round trip on their first load of each six-hour window, and it is the
// trade the owner keeps: a refresh that runs where it can be seen, against a
// refresh that might silently never run.

describe("a returning student's Clerk refresh is finished before the profile is handed back", () => {
  test("profile.ts hands nothing to after() and defers nothing past the response", () => {
    // The source-level half of the rule. The behavioural half is below: the
    // after() fake records anything it is given, and every test checks it
    // stayed empty.
    const src = stripComments(read("src/lib/profile.ts"));
    assert.doesNotMatch(src, /\b(?:unstable_)?after\s*\(/, "profile.ts calls after() again");
    assert.doesNotMatch(
      src,
      /import\s*\{[^}]*\b(?:unstable_)?after\b[^}]*\}\s*from\s*["']next\/server["']/,
      "profile.ts imports after() again"
    );
    assert.doesNotMatch(src, /\bwaitUntil\b/, "profile.ts pushes work past the response another way");
  });

  test("the Clerk call is awaited where the refresh happens", () => {
    // HEAD's shape, restored: currentUser() is awaited inline, inside its
    // try/catch, and the upsert that follows writes from what it returned.
    const src = stripComments(read("src/lib/profile.ts"));
    assert.match(src, /user\s*=\s*await currentUser\(\)/, "the Clerk call is no longer awaited inline");
  });

  test("the /app layout's comment does not tell the next reader the refresh is free", () => {
    // The comment above the layout's Promise.all is where anyone looks to see
    // what every /app first paint waits on. It once said the 6-hourly Clerk
    // refresh ran after the response. With the refresh awaited inside the
    // request, that sentence would lead the next change the wrong way, or make
    // it look as if after() were still in use. The comment IS the thing under
    // test, so this reads the comment prose, not stripped code. A sentence that
    // says the refresh does NOT run after the response is allowed.
    const prose = read("src/app/app/layout.tsx")
      .split("\n")
      .map((line) => line.match(/^\s*\/\/\s?(.*)$/)?.[1])
      .filter((line): line is string => line !== undefined)
      .join(" ");
    assert.doesNotMatch(
      prose,
      /\b(?:refresh|Clerk)\b[^.]*?(?<!\b(?:not|never|nor) )\b(?:after|behind) the response\b/i,
      "src/app/app/layout.tsx still says the Clerk refresh runs after the response; profile.ts awaits it inside the request"
    );
  });

  test("a fresh row costs no Clerk call and writes nothing", async () => {
    storedProfile = row();
    const { syncCurrentProfile } = await loadProfile();
    const profile = await syncCurrentProfile();
    assert.equal(profile.name, "Aziza Karimova");
    assert.deepEqual(clerkFetches, []);
    assert.equal(profileUpserts.length, 0);
    assert.equal(handedToAfter.length, 0);
  });

  test("the profile read is filtered by the signed-in student's id, on both paths", async () => {
    // CLAUDE.md non-negotiable #3. Without the filter, maybeSingle() over the
    // whole table fails the moment there are two students - or, with one row,
    // hands every student that one student's account.
    const { syncCurrentProfile } = await loadProfile();

    storedProfile = row();
    await syncCurrentProfile();
    assert.deepEqual(profileFilters, [["id", SIGNED_IN]], "the profile read is not scoped to the signed-in student");

    profileFilters.length = 0;
    storedProfile = row({ updated_at: staleBy(7 * HOUR) });
    await syncCurrentProfile();
    assert.deepEqual(profileFilters, [["id", SIGNED_IN]], "the refresh path's read is not scoped to the signed-in student");
    assert.equal(profileUpserts[0].id, SIGNED_IN, "the refresh writes a row that is not the signed-in student's");
  });

  test("a stale row is refreshed from Clerk before syncCurrentProfile returns", async () => {
    storedProfile = row({ updated_at: staleBy(7 * HOUR) });
    const { syncCurrentProfile } = await loadProfile();
    const profile = await syncCurrentProfile();

    // By the time the shell has its profile, Clerk has been asked, the row
    // has been written, and what came back is the refreshed copy.
    assert.equal(handedToAfter.length, 0, "the refresh was handed to after() again");
    assert.deepEqual(clerkFetches, ["currentUser"], "Clerk was not asked inside the request");
    assert.equal(profileUpserts.length, 1, "the refreshed row was not written inside the request");
    assert.equal(profileUpserts[0].id, SIGNED_IN);
    assert.equal(profileUpserts[0].name, "Aziza Rahimova");
    assert.ok(Date.parse(String(profileUpserts[0].updated_at)) > Date.now() - HOUR, "updated_at did not move");
    assert.equal(profile.name, "Aziza Rahimova", "the shell got the stale copy, not the refreshed one");
    assert.equal(profile.avatarUrl, "https://img.clerk.com/aziza.png");
  });

  test("the refresh keeps a role somebody assigned", async () => {
    storedProfile = row({ updated_at: staleBy(7 * HOUR), role: "math_mentor" });
    const { syncCurrentProfile } = await loadProfile();
    const profile = await syncCurrentProfile();
    assert.equal(profileUpserts[0].role, "math_mentor");
    assert.equal(profile.role, "math_mentor");
  });

  test("the refresh re-asserts OWNER_EMAILS on this request, not a later one", async () => {
    // The one role the owner must never be able to lock themselves out of.
    process.env.OWNER_EMAILS = "aziza@example.com";
    storedProfile = row({ updated_at: staleBy(7 * HOUR), role: "student" });
    const { syncCurrentProfile } = await loadProfile();
    const profile = await syncCurrentProfile();
    assert.equal(profileUpserts[0].role, "developer");
    assert.equal(profile.role, "developer", "the developer role landed a request late");
  });

  test("a Clerk failure serves the stored row and writes nothing", async () => {
    // A stale mirror is still a correct identity. A Clerk blip must not
    // white-screen the shell, and must not write a half-known row.
    storedProfile = row({ updated_at: staleBy(7 * HOUR) });
    clerkFails = true;
    const { syncCurrentProfile } = await loadProfile();
    const profile = await syncCurrentProfile();
    assert.equal(profile.name, "Aziza Karimova");
    assert.equal(profileUpserts.length, 0, "a failed Clerk call must not write anything");
    assert.equal(handedToAfter.length, 0);
  });

  test("a failed profile read is loud, and nothing is asked of Clerk or written", async () => {
    // A swallowed read error would make `stored` look like "no row", and the
    // upsert would then hand an owner or a mentor the first-time role.
    profileReadError = { message: "connection reset" };
    const { syncCurrentProfile } = await loadProfile();
    await assert.rejects(syncCurrentProfile());
    assert.deepEqual(clerkFetches, []);
    assert.equal(profileUpserts.length, 0);
  });

  test("a first sign-in gets its row and its role before the page renders", async () => {
    process.env.ADMIN_EMAILS = "aziza@example.com";
    storedProfile = null;
    const { syncCurrentProfile } = await loadProfile();
    const profile = await syncCurrentProfile();
    assert.equal(clerkFetches.length, 1);
    assert.equal(handedToAfter.length, 0);
    assert.equal(profileUpserts.length, 1);
    assert.equal(profile.role, "owner");
  });

  test("a placeholder row is completed inside the request too", async () => {
    storedProfile = row({ email: "", name: null, updated_at: "1970-01-01T00:00:00.000Z" });
    const { syncCurrentProfile } = await loadProfile();
    const profile = await syncCurrentProfile();
    assert.equal(clerkFetches.length, 1);
    assert.equal(handedToAfter.length, 0);
    assert.equal(profile.email, "aziza@example.com");
  });
});

// ---------------------------------------------------------------------------
// 3. "Member since"

describe("Profile's 'Member since' comes from the account row, not from Clerk", () => {
  test("the profile carries the row's created_at on every path", async () => {
    const { syncCurrentProfile } = await loadProfile();

    storedProfile = row();
    assert.equal((await syncCurrentProfile()).createdAt, ACCOUNT_CREATED, "fresh row");

    storedProfile = row({ updated_at: staleBy(7 * HOUR) });
    assert.equal((await syncCurrentProfile()).createdAt, ACCOUNT_CREATED, "stale row, refreshed");

    clerkFails = true;
    storedProfile = row({ updated_at: staleBy(7 * HOUR) });
    assert.equal((await syncCurrentProfile()).createdAt, ACCOUNT_CREATED, "stale row, Clerk down");

    storedProfile = null;
    assert.equal((await syncCurrentProfile()).createdAt, ACCOUNT_CREATED, "first sign-in, Clerk down");

    clerkFails = false;
    storedProfile = null;
    assert.equal((await syncCurrentProfile()).createdAt, ACCOUNT_CREATED, "first sign-in");

    for (const cols of profileSelects) assert.match(cols, /\bcreated_at\b/, `a profile select omits created_at: ${cols}`);
  });

  test("no write ever touches created_at, so 'Member since' keeps the first visit", async () => {
    // The upsert runs every six hours. If it wrote created_at, every student
    // would be a member since this morning.
    const { syncCurrentProfile } = await loadProfile();
    storedProfile = row({ updated_at: staleBy(7 * HOUR) });
    await syncCurrentProfile();
    storedProfile = null;
    await syncCurrentProfile();
    clerkFails = true;
    storedProfile = null;
    await syncCurrentProfile();
    assert.equal(profileUpserts.length, 3);
    for (const payload of profileUpserts) assert.ok(!("created_at" in payload), "an upsert writes created_at");
  });

  test("the Profile page makes no Clerk Backend API call of its own", () => {
    const page = stripComments(read("src/app/app/profile/page.tsx"));
    assert.doesNotMatch(page, /\bcurrentUser\b/, "Profile calls Clerk on every visit again");
    assert.doesNotMatch(page, /\bclerkClient\b/, "Profile builds a Clerk Backend client again");
    assert.doesNotMatch(page, /@clerk\/nextjs\/server/, "Profile imports Clerk's server SDK again");
    assert.equal(page.match(/\bsyncCurrentProfile\(\)/g)?.length, 1, "Profile no longer makes exactly one profile call");
    assert.match(page, /profile\.createdAt/, "'Member since' no longer reads the account row");
  });

  test("'Member since' is Tashkent's month, not the UTC server's", () => {
    // The page renders on a Netlify function, whose clock is UTC. With no
    // timeZone, a row first written between 00:00 and 05:00 Tashkent on the
    // 1st of a month printed the month before ("February 2026" for an account
    // made at 01:30 on 1 March). src/lib/tashkent-time.ts has the whole story;
    // TASHKENT is its one name for the zone.
    const page = stripComments(read("src/app/app/profile/page.tsx"));
    assert.match(
      page,
      /import\s*\{[^}]*\bTASHKENT\b[^}]*\}\s*from\s*["']@\/lib\/tashkent-time["']/,
      "Profile no longer takes the timezone from src/lib/tashkent-time.ts"
    );
    const options = page.match(/toLocaleDateString\(\s*"en-US",\s*(\{[^}]*\})\s*\)/)?.[1] ?? "";
    assert.ok(options, "the 'Member since' formatter is gone");
    assert.match(options, /\btimeZone:\s*TASHKENT\b/, "'Member since' is printed in the server's timezone again");
  });
});

// ---------------------------------------------------------------------------
// 4. Clerk's UI bundle

describe("the /app ClerkProvider keeps the session and Clerk's UI", () => {
  const layout = stripComments(read("src/app/app/layout.tsx"));
  const providerTag = layout.match(/<ClerkProvider\b[^>]*>/)?.[0] ?? "";

  test("the provider is still in the /app layout, around the whole shell", () => {
    // It keeps a three-hour mock's session token fresh. Moving it down to the
    // two Sign out screens is a separate, unverified decision
    // (memory: sat-top-clerk-bundle-decision).
    assert.ok(providerTag, "the /app layout no longer mounts ClerkProvider");
    const open = layout.indexOf("<ClerkProvider");
    const shell = layout.indexOf("<AppShellClient");
    const close = layout.indexOf("</ClerkProvider>");
    assert.ok(open !== -1 && open < shell && shell < close, "the shell is no longer inside the provider");
  });

  test("no provider anywhere switches Clerk's UI off, because they all share one Clerk", () => {
    // clerk-js is a window global, loaded once per tab by whichever provider
    // the student meets first. A later provider finds it already loaded and
    // skips load() (@clerk/react IsomorphicClerk.getEntryChunks), and load()
    // is the only place the UI is attached. So prefetchUI={false} on /app
    // broke <SignIn> and <SignUp> for anyone who reached them from /app
    // without a reload: Sign out, then "Log in" (all next/link), or a session
    // that expired mid-session and was soft-redirected to /sign-in. Clerk
    // throws "Clerk was not loaded with Ui components" and the form never
    // appears, on a shared family phone of all places.
    const walk = (dir: string, out: string[] = []): string[] => {
      const abs = path.join(ROOT, dir);
      if (!existsSync(abs)) return out;
      for (const entry of readdirSync(abs)) {
        const p = `${dir}/${entry}`;
        if (statSync(path.join(ROOT, p)).isDirectory()) walk(p, out);
        else if (/\.tsx?$/.test(entry)) out.push(p);
      }
      return out;
    };
    const offenders = walk("src").filter((file) =>
      /prefetchUI\s*(?:=\s*\{\s*false\s*\}|:\s*false\b)/.test(stripComments(read(file)))
    );
    assert.deepEqual(offenders, [], "a ClerkProvider turns off the UI that /sign-in and /sign-up are handed");
    assert.doesNotMatch(providerTag, /prefetchUI/, "the /app provider carries prefetchUI again");
  });

  test("nor does the environment, which Clerk reads as the same switch", () => {
    // @clerk/nextjs mergeNextClerkPropsWithEnv: NEXT_PUBLIC_CLERK_PREFETCH_UI
    // ="false" does exactly what the prop does, for every provider at once.
    for (const file of ["netlify.toml", ".env.example"]) {
      if (!existsSync(path.join(ROOT, file))) continue;
      const settings = read(file)
        .split("\n")
        .filter((line) => !/^\s*#/.test(line))
        .join("\n");
      assert.doesNotMatch(settings, /NEXT_PUBLIC_CLERK_PREFETCH_UI\s*=\s*["']?false/i, `${file} switches Clerk's UI off`);
    }
  });
});

// ---------------------------------------------------------------------------
// 5. "Try again"

describe("'Try again' on the error screens actually tries again", () => {
  // The first two wear a look they share, 48px high: tests/practice-page.test.ts.
  // The last one has no Tailwind and brings its own, which that file checks too.
  for (const [file, boundary, look] of [
    ["src/app/app/error.tsx", "app", "className={WAY_ON}"],
    ["src/app/error.tsx", "root", "className={WAY_ON}"],
    ["src/app/global-error.tsx", "global", 'className="ge-btn ge-primary"'],
  ] as const) {
    const code = stripComments(read(file));
    const button = code.match(/<button[\s\S]*?<\/button>/)?.[0] ?? "";

    test(`${file}: the button does not hand the boundary's bare reset to onClick`, () => {
      // reset() only clears the boundary's state and re-renders the cached
      // server payload - which still holds the error that was thrown.
      assert.ok(button, "the Try again button is gone");
      assert.doesNotMatch(button, /onClick=\{reset\}/);
    });

    test(`${file}: it refetches the server payload before re-rendering`, () => {
      // Either Next 16.3's retry() or the router.refresh() + reset() it wraps.
      assert.ok(
        /\bretry\(\)/.test(code) || (/router\.refresh\(\)/.test(code) && /\breset\(\)/.test(code)),
        "nothing re-fetches the page; the same error comes straight back"
      );
    });

    test(`${file}: the press is answered while the refetch is in flight`, () => {
      // On slow mobile data a refetch takes a visible moment. A button that
      // looks unchanged gets pressed again and again.
      assert.match(code, /useTransition\(\)/);
      const disabled = button.match(/disabled=\{(\w+)\}/)?.[1];
      assert.ok(disabled, "the button is not disabled while it retries");
      assert.match(button, new RegExp(`aria-busy=\\{${disabled}\\}`), "aria-busy does not follow the same flag");
      assert.ok(button.includes(look), "the button lost its 44px touch target");
    });

    test(`${file}: the failure is still reported to the owner`, () => {
      assert.match(code, /reportClientError\(\{[\s\S]*?boundary: "([a-z]+)"/);
      assert.equal(code.match(/boundary: "([a-z]+)"/)?.[1], boundary);
    });
  }
});
