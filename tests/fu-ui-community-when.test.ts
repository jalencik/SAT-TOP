import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { formatTashkentDateTime } from "@/lib/tashkent-time";

// THE "READ BY" LIST TELLS TIME THE WAY THE REST OF THE ROOM DOES.
//
// Every clock and day separator in Community is pinned to Tashkent and comes
// from a formatter built once (src/lib/tashkent-time.ts). The one exception was
// formatWhen, the time beside each name on a "Read by N" list: it called
// toLocaleString with options, which builds a fresh formatter on every call,
// and it used the phone's own timezone. So a student abroad could see a
// message posted at 14:32 "read at 10:35", earlier than it was sent, on the
// same screen.
//
// It now goes through the shared Tashkent helper. These tests pin that it
// does, and that the words it prints did not change: the same month, day,
// hour and minute layout as before, only in the room's timezone.
//
// Source text for the component (a client component cannot be imported under
// --conditions=react-server); the helper is a plain module and is run.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const chat = stripComments(read("src/components/community/CommunityChat.tsx"));

describe("Community's read-receipt time", () => {
  test("no date in the room is formatted with an unpinned toLocale* call", () => {
    // Each of these builds a formatter per call AND uses the device timezone
    // unless told otherwise - both of the things the room's helpers exist to
    // stop.
    // assert.ok rather than doesNotMatch: a failure would otherwise print the
    // whole 1,100-line component as the "actual" value.
    const call = /.*\.toLocale(?:String|DateString|TimeString)\(.*/.exec(chat);
    assert.ok(!call, `an unpinned formatter is back: ${call?.[0].trim()}`);
  });

  test("formatWhen is the shared Tashkent date-time helper", () => {
    assert.ok(
      /import \{[^}]*\bformatTashkentDateTime\b[^}]*\} from "@\/lib\/tashkent-time"/.test(chat),
      "CommunityChat does not import formatTashkentDateTime",
    );
    assert.ok(/const formatWhen = formatTashkentDateTime;/.test(chat), "formatWhen is not the shared helper");
    // An Uzbek reader gets the same moment through formatWhenUz (Uzbek month
    // names, 24-hour clock, still Tashkent); everyone else through formatWhen.
    assert.ok(
      /\{locale === "uz" \? formatWhenUz\(r\.readAt\) : formatWhen\(r\.readAt\)\}/.test(chat),
      "the Read by list no longer prints through formatWhen",
    );
  });

  test("it prints what the old formatWhen printed, in Tashkent", () => {
    // The old body, verbatim, with the one change this fix makes: the zone.
    const old = (iso: string) =>
      new Date(iso).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Tashkent",
      });
    // Tashkent midnight is 19:00 UTC, so the five hours either side of it are
    // where a pinned and an unpinned formatter would disagree.
    const instants = [
      "2026-09-06T18:59:59.999Z",
      "2026-09-06T19:00:00.000Z",
      "2026-09-06T23:59:00.000Z",
      "2026-09-07T09:32:00.000Z",
      "2026-12-31T19:00:00.000Z",
      "2028-02-28T19:00:00.000Z",
    ];
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += (7 * 60 + 13) * 60 * 1000) {
      instants.push(new Date(t).toISOString());
    }
    for (const iso of instants) assert.equal(formatTashkentDateTime(iso), old(iso), iso);
    // \s, not a space: newer ICU puts a narrow no-break space before "PM".
    assert.match(formatTashkentDateTime("2026-09-07T09:32:00.000Z"), /^Sep 7, 2:32\sPM$/);
  });
});
