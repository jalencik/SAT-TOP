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

  test("its active state can actually match", () => {
    // The bar highlights on exact equality - `pathname === item.href` - so a
    // tab only lights up on the route it names, never on a child of it.
    assert.match(src, /const active = pathname === item\.href/);
    // That is total for this tab only while /app/community has no child
    // segment. The day someone adds /app/community/[threadId], a student
    // reading a thread would see NO tab lit at all, and this test is the
    // warning: switch the comparison to a startsWith for this href, the way
    // Sidebar.tsx already does for /app/admin.
    const children = readdirSync(path.join(ROOT, "src/app/app/community"), {
      withFileTypes: true,
    }).filter((e) => e.isDirectory());
    assert.deepEqual(
      children.map((c) => c.name),
      [],
      "/app/community grew a child route; exact-equality highlighting no longer covers it",
    );
  });

  test("the tab is announced as current, not only coloured", () => {
    // Colour is not a state a screen reader can hear, and this bar is the
    // only navigation a phone gets.
    assert.match(src, /aria-current=\{active \? "page" : undefined\}/);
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
  test("each of the five tabs is 56px tall", () => {
    // min-h-14 = 3.5rem = 56px, on the four links and on the More button.
    const tall = [...src.matchAll(/min-h-14/g)];
    assert.equal(tall.length, 2, "the tab height class is set in two places: the link, and More");
    // Width is the other half: flex-1 across five tabs is 75px at 375px and
    // 64px at 320px, the narrowest phone this product supports. Both clear 44.
    assert.match(src, /flex min-h-14 flex-1/);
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
