import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// THE FIVE THINGS A PHONE STUDENT CAN REACH IN ONE TAP.
//
// The bottom bar is the ONLY navigation below the `md` breakpoint - Sidebar's
// root is `hidden ... md:flex` - and CLAUDE.md says most of this audience is
// on a phone. So the four links plus the More button are the whole shape of
// the product for most of the people using it, and every one of the four is a
// decision about what the other students' one-tap reach is worth.
//
// The owner made that call on 2026-09-08: Saved is a personal bookmark list
// one student keeps for themselves, Community is the room where they talk to
// each other and to a mentor, and a room nobody can find is a room nobody
// posts in. Saved moved into the More sheet rather than out of the app - it
// has a real page, /app/saved, and the sidebar still lists it.
//
// This file pins the SHAPE, not the taste: five tabs, Community among them,
// Saved still reachable, nothing listed twice, and every target still big
// enough to hit. Any of those can be broken by a one-line edit that looks
// harmless in a diff.
//
// Source-text assertions, the house pattern (tests/copy.test.ts, tests/
// a11y.test.ts): this is a client component and cannot be imported under
// `node --conditions=react-server`, which strips React.createContext.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const BAR = "src/components/app/MobileBottomBar.tsx";
const src = stripComments(read(BAR));

// The two lists this component navigates from. Read out of the source rather
// than hand-copied, so the test cannot quietly describe a bar that no longer
// exists.
function navList(name: string): { label: string; href: string }[] {
  const start = src.indexOf(`const ${name} = [`);
  assert.ok(start > -1, `${BAR} no longer declares ${name}`);
  const end = src.indexOf("];", start);
  assert.ok(end > start, `${name} is not a closed array literal`);
  const body = src.slice(start, end);
  const items = [...body.matchAll(/\{\s*label:\s*"([^"]+)",\s*href:\s*"([^"]+)"/g)].map(
    ([, label, href]) => ({ label, href }),
  );
  // Guards the parser itself: if the `{ label, href }` shape ever changes,
  // every assertion below would pass on an empty list.
  assert.ok(items.length > 0, `parsed no entries out of ${name} - has its shape changed?`);
  return items;
}

const items = navList("ITEMS");
const more = navList("MORE_LINKS");
const hrefs = (list: { href: string }[]) => list.map((i) => i.href);

describe("the phone bar offers exactly five tabs", () => {
  test("four links and one More button, not three and not six", () => {
    assert.equal(items.length, 4, `ITEMS holds ${items.length} links: ${hrefs(items).join(", ")}`);
    // The fifth is the sheet trigger. It is identified by the pair of
    // attributes that make it announce itself as opening a dialog, which is
    // also the only <button> inside the <nav>.
    const triggers = [...src.matchAll(/aria-haspopup="dialog"/g)];
    assert.equal(triggers.length, 1, "the bar must have exactly one More button");
  });

  test("a fifth link would make every tab too narrow to read", () => {
    // 375px / 5 = 75px a tab; a sixth would be 62px, and "Question Bank"
    // already needs 74.6px of that at 11px Onest (measured from the shipped
    // subset, .next/static/media/8800dfc60902df36-s.p.*.woff2) to fit on two
    // lines. This is the arithmetic behind the count above, kept next to it.
    assert.ok(items.length + 1 <= 5);
  });
});

describe("Community is one of the five, not two taps deep", () => {
  test("it is a primary tab", () => {
    assert.ok(
      hrefs(items).includes("/app/community"),
      "the community room is back inside the More sheet, where nobody finds it",
    );
  });

  test("and the route it points at exists", () => {
    // Never link a phone's only navigation at a 404.
    readdirSync(path.join(ROOT, "src/app/app/community"));
  });

  test("the tab is announced as current, not only coloured", () => {
    // Colour is not a state a screen reader can hear, and this bar is the
    // only navigation a phone gets. "page" on the route the tab names, "true"
    // on a page inside its section - the tab stands for where the student
    // is, but it is not literally the page on screen.
    assert.match(src, /aria-current=\{here \? "page" : active \? "true" : undefined\}/);
  });
});

// A TAB STAYS LIT EVERYWHERE INSIDE ITS SECTION.
//
// The bar used to light a tab on exact equality only, so a student who tapped
// Question Bank and then Math watched the tab go grey at once, and the whole
// of a practice session and a mock review showed a bar where they were
// nowhere. The rule is now run, not matched: isTabCurrent is lifted out of the
// component and asked about every page route that actually exists under
// src/app/app, so a new child route is covered the day it is added.

// A module-scope helper lifted out of the .tsx and made callable (the same
// trick tests/paper-mode-phone.test.ts uses). It works while the helper keeps
// its type annotations in the signature and none in the body, and closes over
// nothing at module scope - both written down where it is defined.
function liftFunction(name: string): (...args: unknown[]) => unknown {
  // The file is checked out with CRLF on Windows; the end marker below is LF.
  const lf = src.replace(/\r\n/g, "\n");
  const start = lf.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} is gone or renamed; the behavioural tests below cannot run`);
  const end = lf.indexOf("\n}\n", start);
  assert.ok(end > start, `could not find the end of ${name}`);
  const declared = lf.slice(start, end + 2);
  const params = declared
    .slice(declared.indexOf("(") + 1, declared.indexOf(")"))
    .split(",")
    .map((p) => p.split(":")[0].trim());
  const body = declared.slice(declared.indexOf("{") + 1, declared.lastIndexOf("}"));
  return new Function(...params, body) as (...args: unknown[]) => unknown;
}

// Every page under src/app/app as the URL a student would see: route groups
// like (table) drop out of the path, and a [param] becomes a sample value.
function appRoutes(): string[] {
  const routes: string[] = [];
  const walk = (dir: string, url: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name === "page.tsx") routes.push(url || "/app");
      if (!entry.isDirectory()) continue;
      const seg = entry.name;
      const next = /^\(.*\)$/.test(seg) ? url : `${url}/${/^\[.*\]$/.test(seg) ? "sample-id" : seg}`;
      walk(path.join(dir, seg), next);
    }
  };
  walk(path.join(ROOT, "src/app/app"), "/app");
  return [...new Set(routes)];
}

describe("a tab stays lit everywhere inside its section", () => {
  const isTabCurrent = liftFunction("isTabCurrent") as (href: string, pathname: string) => boolean;
  const routes = appRoutes();
  const lit = (pathname: string) => items.filter((i) => isTabCurrent(i.href, pathname)).map((i) => i.href);

  test("the route walker found the real app, not an empty folder", () => {
    assert.ok(routes.includes("/app"), "Home is missing from the walk");
    assert.ok(routes.includes("/app/question-bank/sample-id/practice"), "the practice session is missing");
    assert.ok(routes.includes("/app/mocks/sample-id/review"), "the (table) group did not drop out of the path");
  });

  test("every page inside a tab's section lights that tab", () => {
    for (const item of items) {
      if (item.href === "/app") continue;
      const inside = routes.filter((r) => r === item.href || r.startsWith(`${item.href}/`));
      assert.ok(inside.length > 0, `no page found under ${item.href}`);
      for (const route of inside) {
        assert.deepEqual(lit(route), [item.href], `${route} should light ${item.label} and nothing else`);
      }
    }
  });

  test("Home lights on Home only, never on every page under /app", () => {
    assert.deepEqual(lit("/app"), ["/app"]);
    for (const route of routes.filter((r) => r !== "/app")) {
      assert.ok(!isTabCurrent("/app", route), `${route} lights Home`);
    }
  });

  test("no page lights two tabs at once", () => {
    for (const route of routes) {
      assert.ok(lit(route).length <= 1, `${route} lights ${lit(route).join(" and ")}`);
    }
  });

  test("a section is matched by whole path segments, not by a prefix of letters", () => {
    // A future /app/mocks-archive is not inside Mocks.
    assert.ok(!isTabCurrent("/app/mocks", "/app/mocks-archive"));
    assert.ok(!isTabCurrent("/app/community", "/app/communityx"));
  });

  test("the bar colours and announces through the section rule", () => {
    assert.match(src, /const active = isTabCurrent\(item\.href, pathname\)/);
  });

  test("the pending bar still shows when the tapped tab is the section you are in", () => {
    // PendingBar draws nothing when its isActive is true. Keyed on the
    // section rule, tapping Question Bank from a filter page or a practice
    // session - a real navigation, half a second or more on mobile data -
    // would show no sign of the tap. It stays on the exact route.
    assert.match(src, /const here = pathname === item\.href/);
    const map = src.slice(src.indexOf("{ITEMS.map("), src.indexOf("aria-haspopup"));
    assert.match(map, /<PendingBar isActive=\{here\}/);
    assert.doesNotMatch(map, /<PendingBar isActive=\{active\}/);
  });
});

describe("Saved moved into the More sheet rather than out of the app", () => {
  test("the sheet lists it", () => {
    assert.ok(
      hrefs(more).includes("/app/saved"),
      "/app/saved has a page and a sidebar entry, so dropping it from the phone strands the feature",
    );
  });

  test("the route it points at exists", () => {
    readdirSync(path.join(ROOT, "src/app/app/saved"));
  });
});

describe("no destination appears twice", () => {
  test("nothing is both a tab and a sheet row", () => {
    const both = hrefs(items).filter((h) => hrefs(more).includes(h));
    assert.deepEqual(both, [], "a route in both lists reads as two different places");
  });

  test("and neither list repeats itself", () => {
    for (const [name, list] of [["ITEMS", items], ["MORE_LINKS", more]] as const) {
      const seen = hrefs(list);
      assert.deepEqual(
        seen.filter((h, i) => seen.indexOf(h) !== i),
        [],
        `${name} lists the same route twice`,
      );
    }
  });
});

describe("every target is still big enough for a thumb", () => {
  // CLAUDE.md non-negotiable #6: 44x44 CSS px minimum.
  test("each of the five tabs is 56px tall and never under 44px wide", () => {
    // min-h-14 = 3.5rem = 56px, on the four links and on the More button.
    const tall = [...src.matchAll(/min-h-14/g)];
    assert.equal(tall.length, 2, "the tab height class is set in two places: the link, and More");
    // Width is the other half. A tab is as wide as its word plus its share of
    // what is left, and at 320px, the narrowest phone this product supports,
    // that left "More" with 42px. So the width is said out loud, on both.
    assert.equal([...src.matchAll(/flex min-h-14 min-w-11 flex-1/g)].length, 2, "a short word makes a tab too narrow");
  });

  test("the sheet's rows and its close button clear 44 too", () => {
    assert.match(src, /min-h-12 /, "sheet rows are 48px");
    assert.match(src, /min-h-11 min-w-11/, "the close button is 44x44");
  });

  test("every tab reserves the same two-line label box", () => {
    // "Question Bank" is the one label that needs two lines at 11px. If only
    // that tab reserved the second line, its icon would sit ~7px above the
    // four beside it. The box is identical on all five, so the icons share a
    // baseline; "Community" measures 58.2px and fits one line even at 320px,
    // where a tab's content box is 60px.
    const boxes = [...src.matchAll(/h-\[26px\] w-full items-start justify-center text-center leading-\[13px\]/g)];
    assert.equal(boxes.length, 2, "the reserved label box must be identical on the links and on More");
  });
});

describe("the More sheet lights its row everywhere inside that row's section", () => {
  // The desktop Sidebar moved to the section rule on 2026-10-01; the More
  // sheet still matched exactly, so on /app/messages/<id> nothing in the sheet
  // said where the student was. Same rule, same answers, run rather than read.
  const isCurrent = liftFunction("isCurrent") as (href: string, pathname: string) => boolean;

  test("a conversation keeps Messages lit", () => {
    assert.ok(isCurrent("/app/messages", "/app/messages"));
    assert.ok(isCurrent("/app/messages", "/app/messages/abc"));
  });

  test("Vocabulary's row still covers all four tabs", () => {
    for (const tab of ["bank", "flashcards", "activate", "my-words"]) {
      assert.ok(isCurrent("/app/vocabulary/bank", `/app/vocabulary/${tab}`), tab);
    }
  });

  test("a look-alike path or an admin page does not light a row", () => {
    assert.ok(!isCurrent("/app/messages", "/app/messages-archive"));
    assert.ok(!isCurrent("/app/performance", "/app/admin/performance"));
    assert.ok(!isCurrent("/app/saved", "/app"));
  });

  test("the sheet and the sidebar answer every row the same way", () => {
    const sidebar = stripComments(read("src/components/app/Sidebar.tsx"));
    const body = (s: string) => s.slice(s.indexOf("function isCurrent("), s.indexOf("\n}", s.indexOf("function isCurrent(")));
    assert.equal(body(src), body(sidebar));
  });
});
