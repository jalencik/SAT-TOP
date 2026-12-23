import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pollCursor } from "@/lib/community-constants";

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
const fnSince = () => community.match(/export async function listMessagesSince[\s\S]*?\n\}/)?.[0] ?? "";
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
    assert.match(fn[0], /pollCursor\(afterIso\)/, "the cursor must be validated as a timestamp");
  });

  // THE MESSAGE THAT WAS "NEW" ONCE A MINUTE (2026-12-23).
  // The database keeps microseconds, a JavaScript Date only milliseconds. The
  // cursor went through new Date(...).toISOString(), so .123456 became .123,
  // the newest message on screen was always later than its own cursor, and
  // every poll brought it back: the dot and "1 new message" came again after
  // each full refresh. The cursor goes to the query exactly as it was given.
  test("the newest message's own time is not later than the cursor made from it", () => {
    assert.equal(pollCursor("2026-12-23T09:00:00.123456+00:00"), "2026-12-23T09:00:00.123456+00:00");
    assert.equal(pollCursor("1970-01-01T00:00:00.000Z"), "1970-01-01T00:00:00.000Z");
    assert.doesNotMatch(fnSince(), /toISOString\(\)/);
  });

  test("anything but a plain timestamp is still refused", () => {
    for (const bad of ["", "yesterday", "2026-12-23T09:00:00Z,id.gt.0", "2026-12-23)", "Dec 23 2026"]) {
      assert.throws(() => pollCursor(bad), /Bad cursor/, bad);
    }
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

// ---------------------------------------------------------------------------
// THE MODERATION LOOP HAS TO CLOSE (2026-09-06).
//
// Reporting and the staff queue shipped, and then three gaps were found in the
// loop around them. All three have the same shape: the queue was correct, and
// nothing outside the queue knew about it.

describe("a report reaches a human without anyone going looking", () => {
  test("reporting notifies staff instead of waiting to be noticed", () => {
    // Bug reports and support messages both email staff the moment a student
    // writes in. A report of harassment did not, so it sat silent until
    // somebody happened to open an /app page and see the badge. In a room of
    // teenagers that is the difference between removed in ten minutes and
    // removed tomorrow, after everyone saw it.
    assert.match(community, /notifyStaffOfReport\(category\)/);
    assert.match(community, /function notifyStaffOfReport/);
  });

  test("it uses an inbox the owner has already configured", () => {
    // A new environment variable is a notification that silently never sends
    // until someone discovers it. Same chain support.ts already uses.
    assert.match(
      community,
      /process\.env\.SUPPORT_EMAIL\?\.trim\(\) \|\| process\.env\.BUG_REPORT_EMAIL\?\.trim\(\)/
    );
  });

  test("the email carries no message text, author or reporter", () => {
    const fn = community.slice(
      community.indexOf("function notifyStaffOfReport"),
      community.indexOf("export type ReportedMessage")
    );
    // The queue already shows all of that to staff who are signed in and
    // role-checked. Putting it in an email copies a student's words and a
    // reporter's identity into an inbox, a mail server and a lock screen -
    // none of which this app controls. Category and a link do the whole job.
    assert.doesNotMatch(fn, /\bbody\b/);
    assert.doesNotMatch(fn, /reporter/i);
    assert.match(fn, /reportCategoryLabel\(category\)/);
    assert.match(fn, /\/app\/admin\/community/);
  });

  test("a missing inbox is loud in the logs and never loses the report", () => {
    const fn = community.slice(
      community.indexOf("function notifyStaffOfReport"),
      community.indexOf("export type ReportedMessage")
    );
    assert.match(fn, /console\.warn/);
    // Fire-and-forget must still handle its own rejection, or a slow Resend
    // becomes an unhandled rejection instead of a logged one.
    assert.match(fn, /\.catch\(/);
  });
});

describe("the pending count cannot lie", () => {
  test("the ordinary Delete button closes the reports it answers", () => {
    // This is the fast, obvious control on every message in the room - the one
    // a moderator hits the moment they scroll past something bad.
    // deleteReportedMessage() in the queue already resolved reports; this one
    // did not, so a message deleted the natural way left its report at status
    // open forever. The badge kept counting it and the queue kept showing
    // "Open - message deleted". Staff learn the badge lies and stop looking.
    const fn = community.slice(
      community.indexOf("export async function deleteMessage"),
      community.indexOf("export async function markMessagesRead") === -1
        ? community.indexOf("export async function deleteMessage") + 2000
        : community.indexOf("export async function markMessagesRead")
    );
    assert.match(fn, /resolveReportsFor\(supabase, messageId, "action_taken", userId\)/);
  });

  test("the admin home can actually say something is waiting", () => {
    // getCommunityAdminSummary was written before reporting existed and
    // returned a message total and a blocked count - neither of which ever
    // asks for attention - so Community was the one card on that page that
    // could not light up, while Messages and Bug reports beside it both could.
    assert.match(community, /openReports: number;/);
    assert.match(community, /\.eq\("status", "open"\)/);

    const adminPage = stripComments(read("src/app/app/admin/page.tsx"));
    const card = adminPage.slice(adminPage.indexOf('href="/app/admin/community"'));
    assert.match(card.slice(0, 600), /highlight=\{community\.openReports > 0\}/);
    assert.match(card.slice(0, 600), /value=\{community\.openReports\}/);
  });
});

// TWO WAYS THE MODERATION QUEUE LIED TO THE OWNER, found by the launch audit
// on 2026-09-07. He cannot read code, so the admin screens are the only place
// he can see what is happening - and both of these made them wrong.
describe("blocking an author also removes what they wrote", () => {
  const lib = read("src/lib/community.ts");

  test("Block deletes the reported message, not just the account", () => {
    // A moderator meets a harassing message and presses the strongest-looking
    // control. The card turns green, says "Action taken", the badge clears -
    // and the message is still sitting in the room for every student to read.
    // Blocking stops the author posting AGAIN; it never touched the post that
    // was reported.
    const fn = lib.slice(lib.indexOf("export async function blockReportedAuthor"));
    const body = fn.slice(0, fn.indexOf("\n}"));
    assert.match(
      body,
      /await deleteMessage\(messageId\)/,
      "Block resolves the report while leaving the message visible",
    );
    // Order matters: the message must be gone before the report is closed,
    // so a failure leaves the report open rather than closed-and-undone.
    assert.ok(
      body.indexOf("deleteMessage(messageId)") < body.indexOf("resolveReportsFor"),
      "delete the message before closing the report",
    );
  });
});

describe("the owner's backlog number matches the queue", () => {
  const lib = read("src/lib/community.ts");

  test("the admin card counts distinct messages, like the badge and the queue", () => {
    // Three students reporting one slur is ONE thing to moderate. The badge
    // and the queue both count distinct messages, via the
    // community_open_report_message_count RPC. The admin dashboard counted
    // report ROWS instead, so it read 3 where the queue showed 1 - and the
    // owner cannot tell which number to believe.
    // Slice to the next top-level export: this function opens with an inline
    // return type, so the first "\n}" is that object's brace, not the body's.
    const fn = lib.slice(lib.indexOf("getCommunityAdminSummary"));
    const nextExport = fn.indexOf("\nexport ");
    const body = nextExport === -1 ? fn : fn.slice(0, nextExport);
    assert.doesNotMatch(
      body,
      /from\("community_message_reports"\)\s*\.select\("message_id", \{ count: "exact", head: true \}\)/,
      "the dashboard still counts report rows rather than distinct messages",
    );
    assert.match(
      body,
      /community_open_report_message_count/,
      "it must use the same RPC the badge and queue use",
    );
  });
});
