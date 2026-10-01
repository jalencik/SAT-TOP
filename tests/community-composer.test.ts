import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// TYPING IN COMMUNITY MUST NOT RE-RENDER THE ROOM.
//
// The composer's text was state on CommunityChat itself, so every letter a
// student typed re-rendered the whole room: up to a hundred message rows, each
// formatting its clock and comparing its day with the row above, each incoming
// row with its own Report control. On the cheap Android phones this product is
// built for, letters arrived in bursts.
//
// The fix gives the text to a component of its own, so a keystroke re-renders
// a textarea, a Send button and a counter, and nothing else. These tests pin
// that split by STRUCTURE - which top-level function owns the textarea's state,
// and which one draws the message list - not by any one name, so renaming the
// component does not fail them and merging the two back together does.
//
// Source-text assertions, the house pattern: CommunityChat is a client
// component and cannot be imported under --conditions=react-server. Line
// endings are normalised on read (core.autocrlf=true on this repo).
//
// The send itself (stand-in bubble before the server is asked, the composer
// emptied at the press, the words handed back on a refusal) is pinned in
// tests/responsiveness.test.ts and tests/community-read-receipts.test.ts and is
// not repeated here.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const chat = stripComments(read("src/components/community/CommunityChat.tsx"));

// Every top-level function in the file, from its declaration to the first
// closing brace in column 0 after it.
function topLevelFunctions(src: string): { name: string; body: string }[] {
  const out: { name: string; body: string }[] = [];
  for (const m of src.matchAll(/^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)) {
    const rest = src.slice(m.index);
    const end = rest.indexOf("\n}\n");
    out.push({ name: m[1], body: end === -1 ? rest : rest.slice(0, end) });
  }
  return out;
}

const functions = topLevelFunctions(chat);
const owning = (needle: RegExp) => functions.filter((f) => needle.test(f.body));

describe("a keystroke in the Community composer re-renders the composer, not the room", () => {
  const room = owning(/\.map\(\(m, i\) =>/);
  const composer = owning(/<textarea/);

  test("exactly one function draws the message list, and exactly one draws the textarea", () => {
    assert.equal(room.length, 1, `expected one message-list renderer, found ${room.map((f) => f.name)}`);
    assert.equal(composer.length, 1, `expected one textarea renderer, found ${composer.map((f) => f.name)}`);
  });

  test("they are different components", () => {
    // The whole fix. In one component, the textarea's onChange state change
    // re-renders the hundred rows beside it on every letter.
    assert.notEqual(room[0].name, composer[0].name, "the composer is back inside the room");
  });

  test("the textarea's value is state of the composer, and the room holds no copy of it", () => {
    const value = /<textarea[\s\S]*?\bvalue=\{(\w+)\}/.exec(composer[0].body);
    assert.ok(value, "the textarea is no longer a controlled input - the counter and Send gate read its state");
    const declares = new RegExp(`const \\[${value[1]},\\s*(\\w+)\\]\\s*=\\s*useState`);
    const setter = declares.exec(composer[0].body);
    assert.ok(setter, `${value[1]} is not useState in the composer`);
    // assert.ok rather than doesNotMatch: a failure here would otherwise print
    // the whole 600-line component as the "actual" value.
    assert.ok(!declares.test(room[0].body), "the room declares the composer text again");
    assert.ok(
      !new RegExp(`\\b${setter[1]}\\(`).test(room[0].body),
      "the room writes the composer text, which re-renders the room on every letter"
    );
  });

  test("the room renders the composer", () => {
    assert.ok(new RegExp(`<${composer[0].name}\\b`).test(room[0].body), `the room never renders <${composer[0].name}>`);
  });

  test("the composer still holds a draft through a block", () => {
    // A send refused as "blocked" hands the words back (restoreDraft) and swaps
    // the form for the explanation. If the explanation replaced the COMPONENT,
    // the draft would unmount with it; the composer decides between the two
    // itself so the text survives a block lifted while the page is open.
    const body = composer[0].body;
    const state = body.search(/useState\(""\)/);
    const branch = body.search(/isBlocked \?/);
    assert.ok(state !== -1 && branch !== -1 && state < branch, "the blocked explanation unmounts the draft");
    assert.ok(
      !new RegExp(`(\\?|&&)\\s*\\(?\\s*<${composer[0].name}\\b`).test(room[0].body),
      "the room mounts the composer conditionally"
    );
  });

  test("growing the composer still keeps the newest message in sight", () => {
    // The autosize moved with the textarea. It must still pull the list down
    // when the student is at the bottom, or a reply that grows to a second
    // line slides the message it answers out of view. The room owns the list,
    // so the pin is a room callback the composer calls after it resizes.
    // The rule, not the spelling: a callback with NO dependencies (so the
    // composer's effect is not re-run by it), that only moves the list when
    // the reader is parked at the end, and that moves it to the end. Each
    // candidate body stops at its own `}, [...]);`, so one callback can never
    // borrow the lines of the next.
    const candidates = [
      ...room[0].body.matchAll(/const (\w+) = useCallback\(\(\) => \{((?:(?!\n {2}\}, \[)[\s\S])*)\n {2}\}, \[\]\);/g),
    ];
    const pin = candidates.find(
      ([, , fn]) =>
        /atBottomRef\.current/.test(fn) && /listRef\.current/.test(fn) && /scrollTop =|scrollTo\(/.test(fn)
    );
    assert.ok(pin, "the room no longer has a stable callback that pins the list to its newest message");
    const handedAs = new RegExp(`(\\w+)=\\{${pin[1]}\\}`).exec(room[0].body);
    assert.ok(handedAs, `the room never hands ${pin[1]} to the composer`);
    const body = composer[0].body;
    const resize = body.indexOf("el.style.height = `");
    assert.notEqual(resize, -1, "the composer no longer sizes itself to what is typed");
    const effectEnd = body.indexOf("}, [", resize);
    assert.match(
      body.slice(resize, effectEnd),
      new RegExp(`\\b${handedAs[1]}\\(\\)`),
      "the composer resizes without asking the room to keep the newest message in view"
    );
  });
});

describe("no date formatter is built while rendering a row", () => {
  test("every Intl.DateTimeFormat in the room is a module-level constant", () => {
    // formatDay built one per day separator per render - two variants, with
    // and without the year. Built once at module scope they cost nothing per
    // row; the shared helpers in src/lib/tashkent-time.ts cache theirs too
    // (tests/community-tashkent-time.test.ts).
    // Column 0 is what "module level" looks like in this file; anything
    // indented is inside a function and runs again on every render.
    const lines = chat.split("\n").filter((l) => l.includes("new Intl.DateTimeFormat("));
    for (const line of lines) {
      assert.match(line, /^const \w+ = new Intl\.DateTimeFormat\(/, `built inside a function: ${line.trim()}`);
    }
  });

  test("the day separators still print in Tashkent", () => {
    // Moving the formatters must not drop the zone - the server renders this
    // room in UTC and a separator that disagrees with the phone's is a
    // structural hydration mismatch.
    const ctor = [...chat.matchAll(/new Intl\.DateTimeFormat\(([\s\S]*?)\}\)/g)];
    assert.ok(ctor.length >= 1, "formatDay no longer builds its own formatter");
    for (const [, args] of ctor) assert.match(args, /timeZone: TASHKENT/);
  });
});
