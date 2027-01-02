import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// "IT IS KIND OF SLOW, IT'S NOT SMOOTH ENOUGH WHEN YOU'RE TAPPING THE BUTTONS."
//
// The owner's words, and an audit - checked by a second, adversarial reviewer -
// found that most of that feeling was not the server at all. It was the screen
// giving no sign that it had been touched:
//
//   1. Not one button or link in src/ had an active: style, against 319 hover:
//      styles - and Tailwind v4 wraps hover: in @media (hover: hover), so on a
//      phone none of those ever show either. Preflight also removes Chrome's
//      grey tap highlight. A tapped control looked dead until the server
//      answered.
//   2. The loading screen, LoadingMountain, was held at opacity 0 for 300ms by
//      .animate-loader-appear. Dynamic routes here measure 0.5-0.6s,
//      so a tab tap showed empty canvas, then the logo, then the page. Home
//      then faded its cards in over 0.45s with up to 260ms of stagger on top.
//   3. The tapped nav item did nothing while its route loaded, and Vocabulary
//      pointed at a page whose only job is to redirect - a second round trip
//      on every tap.
//   4. The mock review's Previous / Next had no loading boundary of its own.
//   5. Home made two database trips in a row where one wave would do.
//   6. A Community message waited for two full server renders before it
//      appeared.
//
// Source-text assertions, the house pattern: pages and client components cannot
// be imported under --conditions=react-server. Line endings are normalised on
// read (core.autocrlf=true on this repo).

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const count = (src: string, needle: string) => src.split(needle).length - 1;

// The body of one function, from its declaration to the first line that is a
// closing brace at the given indentation. Anchoring on indentation rather than
// on brace counting keeps this from being fooled by a `{` inside a string.
function fnBody(src: string, decl: string, indent = ""): string {
  const start = src.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is not in this file any more`);
  const rest = src.slice(start);
  const end = rest.indexOf(`\n${indent}}\n`);
  assert.notEqual(end, -1, `${decl} has no closing brace at the expected indentation`);
  return rest.slice(0, end);
}

// The declarations of every top-level rule whose selector list contains
// `needle`. Top level only: a rule nested in an at-rule is returned with the
// at-rule's prelude so a caller can tell the two apart.
function cssRules(css: string, needle: string): { prelude: string; selector: string; body: string }[] {
  const out: { prelude: string; selector: string; body: string }[] = [];
  const stack: string[] = [];
  let i = 0;
  let selStart = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === "{") {
      const selector = css.slice(selStart, i).trim();
      const close = matchBrace(css, i);
      const inner = css.slice(i + 1, close);
      if (selector.startsWith("@")) {
        stack.push(selector);
        // Recurse into the block's contents.
        for (const r of cssRules(inner, needle)) {
          out.push({ ...r, prelude: [selector, r.prelude].filter(Boolean).join(" ") });
        }
        stack.pop();
      } else if (selector.includes(needle)) {
        out.push({ prelude: "", selector, body: inner });
      }
      i = close + 1;
      selStart = i;
      continue;
    }
    if (ch === "}" || ch === ";") selStart = i + 1;
    i++;
  }
  return out;
}

function matchBrace(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error("unbalanced braces in globals.css");
}

const css = stripComments(read("src/app/globals.css"));

// ---------------------------------------------------------------------------
// 1 - a press is answered by the control, in the same frame
// ---------------------------------------------------------------------------

describe("every control visibly reacts to a press", () => {
  const pressed = cssRules(css, ":active").filter((r) => /\bbutton\b/.test(r.selector));

  test("there is one global pressed-state rule", () => {
    assert.ok(pressed.length >= 1, "no :active rule covers buttons - a tapped control still looks dead");
  });

  test("it covers every kind of control a student can press", () => {
    const selector = pressed.map((r) => r.selector).join(",");
    for (const kind of [/\bbutton\b/, /\ba\[href\]/, /\[role="?button"?\]/, /\bsummary\b/, /\blabel\[for\]/]) {
      assert.match(selector, kind, `the pressed state misses ${kind}`);
    }
  });

  test("it is unlayered, so a Tailwind utility cannot quietly outrank it", () => {
    for (const r of pressed) {
      assert.doesNotMatch(r.prelude, /@layer/, "the pressed rule sits inside a layer");
    }
  });

  test("a disabled control does not pretend to have been pressed", () => {
    const selector = pressed.map((r) => r.selector).join(",");
    assert.match(selector, /:not\(:disabled\)/);
    assert.match(selector, /:not\(\[aria-disabled="?true"?\]\)/);
  });

  test("the answer is a dip in opacity, and nothing that moves the layout", () => {
    const body = pressed.map((r) => r.body).join("\n");
    const value = /opacity:\s*([0-9.]+)/.exec(body);
    assert.ok(value, "the pressed rule does not change opacity");
    const n = Number(value[1]);
    assert.ok(n >= 0.6 && n <= 0.85, `opacity ${n} is either invisible or too drastic`);
    // Anything that changes a box's size or position would shift an answer
    // choice under the student's thumb mid-exam.
    assert.doesNotMatch(body, /\b(margin|padding|width|height|top|left|border-width|font-size)\s*:/);
  });

  test("the pressed rule never sets `transition`, which would erase transition-colors", () => {
    // Unlayered beats layered: a `transition` shorthand here would override
    // the transition-colors utility on the 300-odd controls that carry one.
    // Only the DURATION is touched while pressed, which leaves the property
    // list alone.
    for (const r of pressed) {
      assert.doesNotMatch(r.body, /(^|[^-])transition\s*:/, "the pressed rule sets the transition shorthand");
      assert.doesNotMatch(r.body, /transition-property\s*:/);
    }
  });

  test("any transform on press is gated behind prefers-reduced-motion: no-preference", () => {
    for (const r of cssRules(css, ":active")) {
      if (/transform\s*:/.test(r.body)) {
        assert.match(r.prelude, /prefers-reduced-motion:\s*no-preference/, "a press-transform ignores reduced motion");
      }
    }
  });

  test("a control inside a control is dimmed once, not twice", () => {
    // :active matches the pressed element's ancestors too, so a button inside
    // a label, or a link inside a summary, would otherwise be dimmed to
    // 0.72 x 0.72 = 0.52 - which reads as disabled, not as pressed.
    const nested = cssRules(css, ":active").filter((r) => count(r.selector, ":active") >= 2);
    assert.ok(nested.length >= 1, "no rule stops nested controls compounding the dip");
    assert.match(nested.map((r) => r.body).join(""), /opacity:\s*1\b/);
  });
});

// ---------------------------------------------------------------------------
// 2 - a tab tap never shows an empty screen
// ---------------------------------------------------------------------------

describe("the loading screen is on screen within a frame", () => {
  const loader = cssRules(css, ".animate-loader-appear").filter((r) => !r.prelude);

  test("no invisible hold before it appears", () => {
    assert.ok(loader.length >= 1, ".animate-loader-appear is gone - LoadingMountain still uses it");
    const body = loader.map((r) => r.body).join("\n");
    // The old rule was `opacity: 0; animation: loader-appear 200ms ease-out
    // 300ms forwards` - a third of a second of nothing on every tab tap.
    assert.doesNotMatch(body, /(^|\n)\s*opacity:\s*0\s*;/, "the loader starts invisible again");
    const anim = /animation:\s*([^;]+);/.exec(body);
    assert.ok(anim, "the loader has no animation declaration to read");
    const times = [...anim[1].matchAll(/(\d+(?:\.\d+)?)(ms|s)\b/g)].map(([, v, u]) => Number(v) * (u === "s" ? 1000 : 1));
    assert.ok(times.length >= 1, "the loader animation has no duration");
    assert.ok(times[0] <= 120, `the fade is ${times[0]}ms - the budget is ~120ms`);
    assert.ok(times.length < 2 || times[1] === 0, `the loader still waits ${times[1]}ms before it shows`);
  });

  test("LoadingMountain still wears the class the rule is written for", () => {
    assert.match(read("src/components/app/LoadingMountain.tsx"), /animate-loader-appear/);
  });

  test("Home's cards rise in well under a quarter of a second", () => {
    const rise = cssRules(css, ".animate-rise").filter((r) => !r.prelude && r.selector.trim() === ".animate-rise");
    assert.equal(rise.length, 1);
    const m = /animation:\s*rise\s+([0-9.]+)(ms|s)/.exec(rise[0].body);
    assert.ok(m, "cannot read .animate-rise's duration");
    const ms = Number(m[1]) * (m[2] === "s" ? 1000 : 1);
    assert.ok(ms <= 200, `.animate-rise is ${ms}ms - Home should be there at once`);
  });

  test("Home has no per-card stagger", () => {
    const home = stripComments(read("src/app/app/page.tsx"));
    assert.doesNotMatch(home, /animationDelay/, "a card on Home still waits its turn to appear");
  });
});

// ---------------------------------------------------------------------------
// 3 - the tapped nav item answers, and Vocabulary is one trip, not two
// ---------------------------------------------------------------------------

describe("the tapped nav item says it was tapped", () => {
  for (const file of ["src/components/app/Sidebar.tsx", "src/components/app/MobileBottomBar.tsx"]) {
    const src = stripComments(read(file));

    test(`${file} reads each link's pending state`, () => {
      assert.match(src, /import Link, \{ useLinkStatus \} from "next\/link"/);
      assert.match(src, /const \{ pending \} = useLinkStatus\(\)/);
    });

    test(`${file} calls the hook in a component rendered INSIDE a <Link>`, () => {
      // useLinkStatus reads context the Link provides to its own children. A
      // call in the component that renders the <Link> reads nothing and is
      // always false - which would pass every other assertion here.
      const hookAt = src.indexOf("useLinkStatus()");
      assert.notEqual(hookAt, -1, "useLinkStatus is never called");
      const names = [...src.slice(0, hookAt).matchAll(/function\s+([A-Z]\w*)\s*\(/g)].map((m) => m[1]);
      assert.ok(names.length > 0, "useLinkStatus is not called inside a named component");
      const name = names[names.length - 1];
      const usage = new RegExp(`<Link[^>]*>[\\s\\S]*?<${name}\\b[\\s\\S]*?<\\/Link>`);
      assert.match(src, usage, `<${name}> is not rendered as a child of <Link>`);
      // And that component must not itself render a Link.
      const own = src.slice(src.lastIndexOf(`function ${name}(`, hookAt));
      const ownBody = own.slice(0, own.indexOf("\n}\n"));
      assert.doesNotMatch(ownBody, /<Link\b/, `${name} renders its own <Link>, so the hook reads the wrong one`);
    });

    test(`${file} links Vocabulary straight at the word bank`, () => {
      assert.doesNotMatch(src, /href:\s*"\/app\/vocabulary"/, "Vocabulary still points at a page that only redirects");
      assert.match(src, /href:\s*"\/app\/vocabulary\/bank"/);
    });

    test(`${file} lights Vocabulary on every vocabulary tab, not just the bank`, () => {
      assert.match(src, /startsWith\("\/app\/vocabulary\/"\)/);
    });
  }

  test("/app/vocabulary/bank is a real page, not another redirect", () => {
    const bank = "src/app/app/vocabulary/bank/page.tsx";
    assert.ok(existsSync(path.join(ROOT, bank)));
    assert.doesNotMatch(stripComments(read(bank)), /\bredirect\(/);
  });
});

// ---------------------------------------------------------------------------
// 4 - loading boundaries where there were none
// ---------------------------------------------------------------------------

describe("the mock review and admin answer a tap with their own shape", () => {
  const REVIEW = "src/app/app/mocks/[sessionId]/review/(table)/loading.tsx";
  const QUESTION = "src/app/app/mocks/[sessionId]/review/[n]/loading.tsx";
  const ADMIN = "src/app/app/admin/loading.tsx";
  // One reviewed question loads in the frame every question screen shares.
  const FRAME = "src/components/practice/QuestionLoading.tsx";
  const PAGE = "src/app/app/mocks/[sessionId]/review/[n]/page.tsx";

  for (const file of [REVIEW, FRAME, ADMIN]) {
    test(`${file} exists and says it is loading`, () => {
      assert.ok(existsSync(path.join(ROOT, file)), `${file} is missing`);
      const src = stripComments(read(file));
      assert.match(src, /export (default )?(async )?function/);
      assert.match(src, /role="status"|aria-busy/, "a skeleton with nothing for a screen reader to announce");
      assert.doesNotMatch(src, /"use client"/, "a loading boundary must paint before any JS has run");
    });
  }

  test("one reviewed question loads in the shared frame, and says so in words", () => {
    const src = stripComments(read(QUESTION));
    assert.match(src, /export default (async )?function/);
    assert.doesNotMatch(src, /"use client"/);
    // The words go in as `label`, in the student's language, and the frame says
    // them out loud.
    assert.match(src, /return <QuestionLoading label=\{t\("Loading [a-z ]+"\)\} \/>;/);
    assert.match(stripComments(read(FRAME)), /<p role="status"[^>]*>\s*\{label\}\s*<\/p>/);
  });

  for (const file of [REVIEW, QUESTION, FRAME]) {
    test(`${file} is a skeleton of the page, not the full-screen mountain`, () => {
      assert.doesNotMatch(stripComments(read(file)), /LoadingMountain/);
    });
  }

  test("no loading boundary sits directly above review/[n]", () => {
    // Next wraps each child segment in its PARENT's loading boundary. A
    // loading.tsx at review/ therefore covered every Previous/Next move between
    // questions, and flashed the Score details table skeleton - with no
    // Previous/Next bar - before the question skeleton, whenever the target had
    // not been prefetched. The table's skeleton lives in review/(table)/ so it
    // wraps the table alone.
    assert.ok(
      !existsSync(path.join(ROOT, "src/app/app/mocks/[sessionId]/review/loading.tsx")),
      "a loading.tsx at review/ would pre-empt the one-question skeleton",
    );
    assert.ok(existsSync(path.join(ROOT, "src/app/app/mocks/[sessionId]/review/(table)/page.tsx")));
  });

  test("the one-question skeleton keeps the Previous / Next bar where it will be", () => {
    // The whole point: a student stepping through mistakes taps Next, and the
    // bar under their thumb is still there while the next question loads. The
    // page and its skeleton both draw the shared <BottomBar>, as the last thing
    // in a column whose middle takes all the room there is.
    for (const file of [PAGE, FRAME]) {
      const src = stripComments(read(file));
      assert.match(src, /import \{[^}]*\bBottomBar\b[^}]*\} from "@\/components\/practice\/QuestionBar"/);
      assert.equal(count(src, "<BottomBar"), 1, `${file} does not end in the one shared bar`);
      const middle = src.search(/className="[^"]*\bmin-h-0\b[^"]*\bflex-1\b/);
      assert.ok(middle !== -1 && middle < src.indexOf("<BottomBar"), `${file}: nothing holds the bar at the bottom`);
    }
    const frame = stripComments(read(FRAME));
    assert.match(frame, /<\/BottomBar>\s*<\/div>\s*\);/, "something is drawn under the bar");
    // Two blocks, for the two buttons that will be there.
    const bar = frame.slice(frame.indexOf("<BottomBar>"), frame.indexOf("</BottomBar>"));
    assert.equal(count(bar, "<span"), 2);
    assert.doesNotMatch(bar, /<(button|a|Link)\b/, "a block that is not a button yet can be pressed");
  });

  test("the skeleton covers the screen as the question does, so the menu does not flash", () => {
    for (const file of [PAGE, FRAME]) {
      const box = stripComments(read(file)).match(/<div\b[^>]*\bdata-paper=[^>]*>/)?.[0] ?? "";
      for (const part of ["fixed", "inset-0", "z-50", "bg-canvas", "flex-col"]) {
        assert.match(box, new RegExp(`[\\s"]${part}[\\s"]`), `${file}: the outer box is not ${part}`);
      }
    }
  });

  test("the skeletons draw nothing a student could mistake for a result", () => {
    // CLAUDE.md: never hardcode student statistics. A placeholder number
    // would be exactly that.
    for (const file of [REVIEW, QUESTION, FRAME, ADMIN]) {
      const src = stripComments(read(file));
      const text = src.replace(/className="[^"]*"/g, "").replace(/<[^>]+>/g, " ");
      assert.doesNotMatch(text, /\b\d+\s*(\/|of|%|correct)/i, `${file} prints a number that looks like a score`);
    }
  });
});

// ---------------------------------------------------------------------------
// 5 - Home reads in one wave
// ---------------------------------------------------------------------------

describe("Home makes one parallel wave of reads", () => {
  const home = stripComments(read("src/app/app/page.tsx"));
  const page = fnBody(home, "export default async function AppHomePage(");

  test("the open-run lookup is not queued behind the dashboard stats", () => {
    assert.equal(count(page, "await "), 1, "Home awaits more than once - a read is waiting on another");
    const wave = page.slice(page.indexOf("await Promise.all("));
    const end = wave.indexOf("]);");
    assert.match(wave.slice(0, end), /getActiveSession\(/, "getActiveSession is outside the parallel wave");
  });

  test("it still offers the run for the section the student last answered in", () => {
    // The choice is made in src/lib/next-step.ts, shared with the 30-day climb.
    assert.match(page, /nextStep\(t, stats\.resumeSection/);
    assert.match(stripComments(read("src/lib/next-step.ts")), /resume \?\? "rw"/);
    assert.match(page, /getActiveSession\("rw"\)/);
    assert.match(page, /getActiveSession\("math"\)/);
  });
});

// ---------------------------------------------------------------------------
// 6 - Community: a sent message appears at once
// ---------------------------------------------------------------------------

describe("a Community message appears the moment it is sent", () => {
  const chat = stripComments(read("src/components/community/CommunityChat.tsx"));
  const send = fnBody(chat, "async function sendMessage(", "  ");

  test("the message is drawn before the server is asked", () => {
    const post = send.indexOf("await postMessage(");
    assert.notEqual(post, -1, "sendMessage no longer posts");
    assert.match(send.slice(0, post), /setOutgoing\(/, "nothing is drawn until the server answers");
    assert.match(send.slice(0, post), /setBody\(""\)/, "the composer still holds the text while it sends");
  });

  test("no second full render after the send", () => {
    // postMessage already calls revalidatePath("/app/community"), and a server
    // action that revalidates the page it was called from brings the new tree
    // back in its own response. router.refresh() on top of that was a second
    // full render of the /app layout and the room.
    assert.doesNotMatch(send, /router\.refresh\(/);
    assert.match(read("src/lib/community.ts"), /revalidatePath\("\/app\/community"\)/);
  });

  test("a failed send takes the message back and returns the text", () => {
    const fail = send.slice(send.indexOf("if (!result.ok)"));
    assert.match(fail, /setOutgoing\(null\)/);
    assert.match(send.slice(send.indexOf("catch")), /setOutgoing\(null\)/);
    assert.match(send, /restoreDraft\(/);
  });

  test("a pending message is never offered to moderation or receipts", () => {
    // Its id does not exist on the server. Delete on it would be a request
    // for a row that is not there.
    assert.match(chat, /const isOutgoing = /);
    assert.match(chat, /canModerate && !m\.deleted && !isOutgoing/);
  });

  test("Delete answers the press before it awaits", () => {
    const del = fnBody(chat, "async function handleDelete(", "  ");
    const at = del.indexOf("await deleteMessage(");
    assert.match(del.slice(0, at), /setDeleteActionId\(id\)/);
    assert.match(chat, /disabled=\{deleteActionId === m\.id\}/);
  });

  test("the Community page reads the profile in the same wave as the room", () => {
    const page = stripComments(read("src/app/app/community/page.tsx"));
    const fn = fnBody(page, "export default async function CommunityPage(");
    assert.equal(count(fn, "await "), 1, "the page still makes a trip before the parallel wave");
    assert.match(fn, /Promise\.all\(\[\s*syncCurrentProfile\(\)/);
  });
});
