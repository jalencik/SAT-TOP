import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE COMMUNITY ROOM'S LIVE-UPDATE PATH.
//
// Two things went wrong here on 2026-09-06 and this file pins both.
//
// 1. The room was readable without an account. Live chat was a Supabase
//    Realtime subscription, Realtime only forwards a row to a subscriber whose
//    role passes RLS, and so community_messages carried a select policy
//    granting `anon` with qual `true`. The anon key is a NEXT_PUBLIC_ value,
//    which Next inlines into the JavaScript every visitor downloads. Measured
//    on the live database that day: policy community_messages_select_all, cmd
//    SELECT, roles {anon,authenticated}, qual `true`, RLS enabled, table in the
//    supabase_realtime publication.
//
//    (What was NOT true, and was nearly reported as though it were: the key was
//    never actually set in Netlify. 626 KB of shipped chunks were downloaded
//    and searched - zero occurrences of "supabase", no JWT, no sb_publishable_
//    key, no project URL. So the room was never in fact readable from outside;
//    it was one environment variable away from it. The policy is dropped
//    anyway, because "the key happens to be unset" is not a security boundary.)
//
// 2. Removing the subscription silently removed live chat. The commit that
//    dropped the browser client left the effect that used it in place, so the
//    only caller of the pull was a channel that could no longer exist - while
//    the comments in both src/lib/supabase/browser.ts and
//    src/lib/community.ts described "polling is the live-update path from now
//    on", which nothing implemented. A student would have seen other people's
//    messages only after sending one of their own, or reloading.
//
// Source-text assertions, the house pattern (see tests/dashboard.test.ts):
// this is a client component and cannot be imported under --conditions=
// react-server, which strips React.createContext.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const chat = stripComments(read("src/components/community/CommunityChat.tsx"));
const community = stripComments(read("src/lib/community.ts"));
const browserClient = stripComments(read("src/lib/supabase/browser.ts"));

describe("no student chat reaches the browser through an anon key", () => {
  test("the chat subscribes to nothing", () => {
    assert.doesNotMatch(
      chat,
      /postgres_changes|\.channel\(|removeChannel/,
      "a Realtime subscription requires an anon-readable policy on community_messages"
    );
  });

  test("the chat does not build a browser Supabase client", () => {
    assert.doesNotMatch(chat, /createBrowserSupabaseClient|createBrowserClient/);
  });

  test("nothing anywhere builds one", () => {
    assert.doesNotMatch(
      browserClient,
      /createBrowserClient|createClient\(/,
      "src/lib/supabase/browser.ts is a documented stub - restoring a real client here re-opens the room"
    );
  });

  test("a migration drops the anon select policy", () => {
    const sql = read("supabase/migrations/20260906190000_community_messages_no_anon_read.sql");
    assert.match(sql, /drop policy if exists community_messages_select_all/i);
    // Realtime replays from the publication, so leaving the table in it would
    // keep shipping rows to any subscriber that RLS later let back in.
    assert.match(sql, /alter publication supabase_realtime drop table public\.community_messages/i);
  });
});

describe("the room is still live without it", () => {
  test("something actually drives the pull on a timer", () => {
    // The whole bug: pullNew existed, was correct, and had no caller.
    assert.match(chat, /setInterval\(/, "expected a poll");
    const interval = chat.match(/setInterval\(\s*\(\)\s*=>\s*\{[\s\S]*?\},\s*POLL_INTERVAL_MS\s*\)/);
    assert.ok(interval, "expected a poll on POLL_INTERVAL_MS");
    assert.match(
      interval[0],
      /pullRef\.current\(\)/,
      "the poll must call the incremental pull, not just the full refresh"
    );
    assert.match(
      interval[0],
      /refreshRef\.current\(\)/,
      "and must periodically take the full refresh - a `since` read can never return a row that was deleted after it was drawn"
    );
  });

  test("the poll stops while the tab is in the background", () => {
    // Students are on phones on mobile data; a forgotten tab must not spend it.
    assert.match(chat, /document\.visibilityState !== "visible"/);
    assert.match(chat, /addEventListener\("visibilitychange"/);
    assert.match(chat, /removeEventListener\("visibilitychange"/, "or it leaks a listener per mount");
  });

  // THE TEST THAT WOULD CATCH THE SILENT VERSION OF THIS BUG.
  //
  // pullNew is a useCallback keyed on `messages`. An interval effect that
  // depends on it is torn down and rebuilt every time a message arrives, so in
  // a busy room the timer is perpetually reset and effectively never fires.
  // The code would read as a working poll and do nothing.
  test("the interval is created once, not restarted by every new message", () => {
    const effect = chat.match(/let ticks = 0;[\s\S]*?\n  \}, \[([^\]]*)\]\);/);
    assert.ok(effect, "expected the poll to live in an effect with a dependency array");
    assert.equal(
      effect[1].trim(),
      "",
      "the poll effect must have an empty dependency array - it reads the callbacks through refs for exactly this reason"
    );
    assert.match(chat, /pullRef\.current = pullNew/, "and a separate effect must keep those refs current");
  });

  test("the pull is a server read that knows who is asking", () => {
    const fn = community.match(/export async function listMessagesSince[\s\S]*?\n\}/);
    assert.ok(fn);
    assert.match(fn[0], /getCurrentUserId\(\)/, "CLAUDE.md: every read of user data filters by the signed-in user");
    assert.match(fn[0], /createServerSupabaseClient\(\)/);
    // The cursor is browser-supplied and is concatenated into a filter.
    assert.match(fn[0], /Number\.isFinite\(Date\.parse\(afterIso\)\)/, "the cursor must be validated as a timestamp");
  });
});

describe("a student's email address never appears in the chat room", () => {
  // THE LEAK. Both student-facing name lookups used to read
  //     profile?.name || profile?.email || "SAT TOP user"
  // so a student with no name on their profile had their real email address
  // printed above their message, to every member of the single shared room -
  // ~300 students aged 13-18.
  //
  // The null-name path is ordinary. src/lib/profile.ts builds the name from
  // Clerk's firstName/lastName and stores null when both are absent, and
  // nothing requires either to be collected. Measured on the live database on
  // 2026-09-06: 9 of 24 profiles had no name (37.5%), and 0 of them had posted
  // yet - which is the only reason no address had been shown to anyone.

  const roomReads = () => {
    // hydrateMessages feeds BOTH listMessages and listMessagesSince, and
    // getReadReceiptDetail feeds the "Read by N" expansion. Every one of them
    // is shown to a student about ANOTHER student.
    const student = community.slice(0, community.indexOf("listBlockedUsers"));
    return student;
  };

  test("the student-facing paths do not fall back to an email address", () => {
    assert.doesNotMatch(
      roomReads(),
      /profile\?\.email/,
      "a name-less student must read as 'SAT TOP user', never as their email address"
    );
  });

  test("the email column is not even selected on those paths", () => {
    // Belt to the braces above: if the column never leaves the database on the
    // chat path, no later `||` can put it back on screen by accident.
    const selects = roomReads().match(/\.select\("id, name[^"]*"\)/g) ?? [];
    assert.ok(selects.length >= 2, "expected the room and read-receipt profile selects");
    for (const s of selects) {
      assert.doesNotMatch(s, /email/, `${s} must not ask for the email column`);
    }
  });

  test("staff keep the identifying read they need", () => {
    // listBlockedUsers is behind requireRole(STAFF_ROLES) and exists so staff
    // can tell two students apart. Removing it would be a different bug.
    const staff = community.slice(community.indexOf("listBlockedUsers"));
    assert.match(staff, /requireRole\(STAFF_ROLES\)/);
    assert.match(staff, /student\?\.email/);
  });
});
