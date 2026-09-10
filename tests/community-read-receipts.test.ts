import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// COMMUNITY READ RECEIPTS - the guarantees, not the wiring.
//
// The room already had receipts before this file existed: a row per (message,
// reader) in community_message_reads, "Read by N" under the sender's own
// bubbles, names behind a tap. What it did NOT have is the two things that
// make a receipt honest rather than decorative, and this file pins both so
// they cannot quietly come back out again.
//
// 1. DELIVERED IS NOT SEEN. Marking used to run over every message the browser
//    had LOADED. Open Community on a phone and 100 messages you never scrolled
//    to were reported to their senders as read. "Read by 7" then means seven
//    people received it, which is not what any reader of that sentence thinks
//    it means - and the readers here are 13-18 and are being told whether
//    anybody looked at what they wrote.
//
// 2. THE WRITE HAD NO THROTTLE. markMessagesRead is a "use server" export,
//    which is to say a public HTTP endpoint whose id ships in the browser
//    bundle. It validated its ids carefully and then wrote as often as it was
//    asked to. Every other student-callable write in this codebase claims a
//    slot first (see submitBugReport in src/lib/bug-reports.ts and
//    reportMessage in src/lib/community.ts); this one did not.
//
// Source-text assertions, the house pattern - see the header of
// tests/community.test.ts. CommunityChat is a client component and cannot be
// imported under --conditions=react-server, and src/lib/community.ts is a
// "use server" module whose every export runs auth on call, so neither can be
// exercised directly here.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true on this repo, so the working tree carries CRLF while the
// blob in git does not. Every multi-line pattern below would match in CI and
// fail on the owner's own checkout without this.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

// Comments are stripped before anything is asserted ABSENT, so a sentence
// describing a mistake can never be mistaken for the mistake itself. The
// leading [^:] keeps this off the // in an https:// URL.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const community = stripComments(read("src/lib/community.ts"));
const chat = stripComments(read("src/components/community/CommunityChat.tsx"));

// One exported server action's source, on its own. Asserting against the whole
// 1,000-line file would let a guard belonging to some other function satisfy a
// test about this one - which is exactly how a missing check hides.
function serverAction(name: string): string {
  const start = community.indexOf(`export async function ${name}(`);
  assert.notEqual(start, -1, `${name} is not exported from src/lib/community.ts`);
  const end = community.indexOf("\nexport ", start + 1);
  return community.slice(start, end === -1 ? community.length : end);
}

const markMessagesRead = serverAction("markMessagesRead");
const getReadCounts = serverAction("getReadCounts");
const getReadReceiptDetail = serverAction("getReadReceiptDetail");

describe("a student's read state is only ever written by that student", () => {
  test("markMessagesRead takes message ids and nothing else", () => {
    // No user id parameter, so there is no argument a caller could pass to
    // write a receipt in somebody else's name.
    assert.match(
      markMessagesRead,
      /export async function markMessagesRead\(messageIds: string\[\]\): Promise<void>/
    );
  });

  test("the reader is taken from the session, never from the request", () => {
    assert.match(markMessagesRead, /const userId = await getCurrentUserId\(\)/);
  });

  test("the row written carries that signed-in id", () => {
    assert.match(markMessagesRead, /user_id: userId/);
  });

  test("a receipt is only ever written for somebody else's live message", () => {
    // Both guards matter for a different reason than forgery: the count is
    // displayed under the message's AUTHOR, so an unscoped write edits a
    // number on another student's screen.
    assert.match(markMessagesRead, /\.neq\("author_id", userId\)/);
    assert.match(markMessagesRead, /\.is\("deleted_at", null\)/);
  });
});

describe("the write is throttled", () => {
  test("markMessagesRead claims a rate-limit slot before it writes", () => {
    assert.match(
      markMessagesRead,
      /rpc\("claim_rate_limit_slot"/,
      "a student-callable write endpoint with no throttle - the class of defect the audit found"
    );
  });

  test("the slot is claimed for the signed-in student, under its own kind", () => {
    assert.match(markMessagesRead, /p_user_id: userId/);
    assert.match(markMessagesRead, /p_kind: "community_read_receipt"/);
  });

  test("the claim happens before the upsert, not after it", () => {
    const claim = markMessagesRead.indexOf('rpc("claim_rate_limit_slot"');
    const upsert = markMessagesRead.indexOf("community_message_reads");
    assert.notEqual(upsert, -1);
    assert.ok(claim < upsert, "a limit claimed after the write is not a limit");
  });
});

describe("a broken receipt never blocks sending or reading", () => {
  test("a refused slot returns quietly instead of throwing", () => {
    // Not a refusal a student should ever see: they did not ask for this, the
    // browser did. Throwing would surface a minified React error in the room
    // over a number nobody needs.
    assert.match(markMessagesRead, /if \(claimed !== true\) return;/);
  });

  test("a claim that cannot be read loses the receipt, not the room", () => {
    assert.doesNotMatch(
      markMessagesRead,
      /if \(claimError\) throw/,
      "an unreadable throttle must degrade to no receipt, never to a broken room"
    );
  });

  test("the chat never awaits the receipt write on the send path", () => {
    const send = chat.slice(chat.indexOf("async function sendMessage("));
    const sendBody = send.slice(0, send.indexOf("\n  }"));
    assert.doesNotMatch(sendBody, /markMessagesRead/);
  });

  test("the chat swallows a failed receipt write", () => {
    assert.match(chat, /markMessagesRead\([\s\S]{0,80}?\)[\s\S]{0,40}?\.catch\(/);
  });

  test("a failed count lookup renders the room without counts", () => {
    assert.match(community, /readCountsFor\(supabase, myIds\)\.catch\(\(\) => \(\{\}\)\)/);
  });
});

describe("every read of receipt data is scoped to the signed-in user", () => {
  test("counts are returned only for the caller's own messages", () => {
    assert.match(getReadCounts, /const userId = await getCurrentUserId\(\)/);
    assert.match(getReadCounts, /\.eq\("author_id", userId\)/);
  });

  test("the name list is refused for a message the caller did not write", () => {
    assert.match(getReadReceiptDetail, /const userId = await getCurrentUserId\(\)/);
    assert.match(getReadReceiptDetail, /message\.author_id !== userId\) return \[\]/);
  });

  test("no reader's email address is ever selected on a receipt path", () => {
    // 37.5% of profiles carry no name. A `||` fallback to email here would
    // print a 14-year-old's address to whoever posted the message they read.
    assert.match(getReadReceiptDetail, /\.select\("id, name"\)/);
    assert.doesNotMatch(getReadReceiptDetail, /email/);
  });
});

describe("delivered is not seen", () => {
  test("the room observes the real message element", () => {
    assert.match(
      chat,
      /new IntersectionObserver\(/,
      "marking what was LOADED reports messages nobody scrolled to as read"
    );
  });

  test("each message row carries the id the observer reads back", () => {
    assert.match(chat, /data-message-id=\{m\.id\}/);
  });

  test("a message is marked only once it has actually intersected", () => {
    assert.match(chat, /entry\.isIntersecting/);
  });

  test("a background tab marks nothing", () => {
    // An observer fires on layout, not on attention: a tab restored in the
    // background lays its rows out and would report the lot as read with no
    // human present. Checked when the entry fires AND again when the batch is
    // flushed.
    const seen = chat.slice(chat.indexOf("const markSeen"), chat.indexOf("const flushSeen"));
    const flush = chat.slice(chat.indexOf("const flushSeen"));
    assert.match(seen, /document\.visibilityState !== "visible"/);
    assert.match(flush.slice(0, 600), /document\.visibilityState !== "visible"/);
  });

  test("nothing marks a message just because it was loaded", () => {
    assert.doesNotMatch(
      chat,
      /visible\.filter\(\(m\) => !m\.isMine && !m\.deleted && !markedRef\.current\.has\(m\.id\)\)/,
      "this is the loaded-equals-read pass that made Read by N mean Delivered to N"
    );
  });
});

describe("the receipt writes are batched, not one call per message", () => {
  test("the flush sends an array it accumulated, never a single id", () => {
    assert.match(chat, /markMessagesRead\(batch\)/);
  });

  test("the flush runs on a timer, so scrolling cannot become a request per row", () => {
    assert.match(chat, /SEEN_FLUSH_INTERVAL_MS/);
    assert.match(chat, /setInterval\(flushSeen, SEEN_FLUSH_INTERVAL_MS\)/);
  });
});

// ---------------------------------------------------------------------------
// THE WIPE
// ---------------------------------------------------------------------------
// Same feature, other end: the script that clears the room's history. It is a
// destructive script run by hand against production by somebody who cannot
// read code, so the safety properties are pinned here rather than trusted to
// whoever reads it next.

const wipe = stripComments(read("scripts/wipe-community-messages.ts").split("\r\n").join("\n"));

describe("the community wipe is safe by default", () => {
  test("it is a dry run unless --write is passed", () => {
    assert.match(wipe, /argv\.includes\("--write"\)/);
  });

  test("nothing is deleted on the dry-run path", () => {
    // Every delete in the file sits behind the same single flag.
    const deletes = wipe.match(/\.delete\(\)/g) ?? [];
    assert.ok(deletes.length > 0, "a wipe script with no delete in it");
    assert.match(wipe, /if \(!WRITE\)/);
  });

  test("it never touches the blocked-user list", () => {
    // A fresh room must not un-block someone a moderator blocked. The table is
    // read for the before/after report and never written.
    const blockDelete = /community_blocks[\s\S]{0,120}?\.delete\(\)/;
    assert.doesNotMatch(wipe, blockDelete);
  });

  test("it deletes the dependent rows itself rather than trusting the cascade", () => {
    // Both FKs onto community_messages are ON DELETE CASCADE, so deleting a
    // message silently takes its moderation reports with it. Doing it in the
    // open is what makes the before/after counts add up.
    assert.match(wipe, /community_message_reports/);
    assert.match(wipe, /community_message_reads/);
  });
});
