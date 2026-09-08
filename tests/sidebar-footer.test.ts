import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE SIDEBAR'S PROFILE FOOTER: avatar, name, role, and the two controls that
// sit beside them. Source-text checks, comments stripped, for the reason
// tests/a11y.test.ts gives at the top of itself: under the react-server
// condition this runner imposes, React has no createContext, so a client
// component like Sidebar.tsx cannot be imported here and read back.
//
// What these guard is a layout arithmetic problem that no type checker and no
// build can see. The rail is 80px wide when collapsed (w-20) with 56px of
// content between its px-3 sides. A 44px control plus a 4px gap plus another
// 44px control is 92px - it does not fit on one row there. Expanded the rail
// is 256px, 232px of content, and every pixel the controls take on the
// profile's row is a pixel taken off the student's own name.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const SRC = stripComments(read("src/components/app/Sidebar.tsx"));

// The footer is the last block inside <nav>, from its own border-t down to
// the social modal. Sliced rather than searched whole-file so "a settings
// link exists in the sidebar" - which the nav row already satisfies - can
// never be mistaken for "a settings control exists in the footer".
const FOOTER = (() => {
  const marker = SRC.indexOf("border-t border-divider");
  assert.ok(marker > 0, "the footer's border-t is gone; this slice is stale");
  const start = SRC.lastIndexOf("<div", marker);
  const end = SRC.indexOf("<SocialModal", start);
  assert.ok(end > start, "the footer no longer ends at <SocialModal>; this slice is stale");
  return SRC.slice(start, end);
})();

// The opening tag of the footer's settings control, whatever element it is.
function gearTag(): string {
  const at = FOOTER.indexOf('href="/app/settings"');
  assert.ok(at > 0, "the profile footer has no settings control at all");
  return FOOTER.slice(FOOTER.lastIndexOf("<", at), FOOTER.indexOf(">", at) + 1);
}

describe("the profile footer carries a settings gear beside the collapse control", () => {
  test("the gear is a link to /app/settings with a real accessible name", () => {
    // The glyph itself is aria-hidden by icons.tsx's default contract, so the
    // name has to live on the link. Without it a screen reader reads the
    // whole control as "link" - the two footer controls become "link" and
    // "Collapse sidebar", and only one of them says where it goes.
    const gear = gearTag();
    assert.match(gear, /aria-label="Settings"/);
    assert.match(gear, /title="Settings"/);
  });

  test("it meets the 44x44 minimum CLAUDE.md sets for anything tappable", () => {
    const gear = gearTag();
    assert.match(gear, /min-h-11/);
    assert.match(gear, /min-w-11/);
  });

  test("it sits in the same row as the collapse control, which is what was asked for", () => {
    const from = FOOTER.indexOf('href="/app/settings"');
    assert.ok(from > 0, "the profile footer has no settings control at all");
    const to = FOOTER.indexOf("Expand sidebar");
    assert.ok(to > from, "the collapse control no longer follows the gear");
    assert.doesNotMatch(
      FOOTER.slice(from, to),
      /<\/div>/,
      "a wrapper closes between the gear and the collapse control, so they are not side by side",
    );
  });

  test("collapsing the rail stacks the two controls instead of hiding one", () => {
    // 44 + 4 + 44 = 92px of controls in 56px of rail. Stacking them is what
    // keeps the gear from having to disappear at 80px - and a gear that
    // disappears is the exact bug the nav row was created to end.
    const strip = FOOTER.match(/className=\{collapsed \? "([^"]+)" : "([^"]+)"\}/);
    assert.ok(strip, "the control row does not pick between two complete class strings");
    assert.match(strip[1], /flex-col/, "collapsed, the gear and the chevron must stack vertically");
    assert.doesNotMatch(strip[2], /flex-col/, "expanded, they belong on one row");
    assert.doesNotMatch(
      FOOTER,
      /\{!collapsed &&[\s\S]{0,240}?\/app\/settings/,
      "the gear is behind a collapsed check again, so it vanishes on an 80px rail",
    );
  });

  test("the profile link keeps its own full-width row, so the name is not squeezed", () => {
    // Before: the profile link and the chevron shared one row, which left the
    // name 120px expanded and about 16px collapsed - the avatar overflowed
    // its own link. Adding a third control to that row would have cut the
    // name to 72px. On its own row it gets all 232px minus the avatar: 168px.
    assert.match(FOOTER.slice(0, FOOTER.indexOf(">")), /flex-col/, "the footer is still one flex row");
    const profile = FOOTER.slice(FOOTER.indexOf('href="/app/profile"'));
    assert.match(profile.slice(0, profile.indexOf("</Link>")), /w-full/);
  });
});

describe("only one Settings entry claims the current page", () => {
  test("the nav row is still the canonical door and still supplies aria-current", () => {
    assert.match(
      SRC,
      /\{ label: "Settings", href: "\/app\/settings", icon: SettingsIcon \}/,
      "Settings must stay a NavItem - it is the entry that survives a collapsed rail",
    );
  });

  test("the footer gear is a shortcut, not a second current-page marker", () => {
    // Two links to /app/settings can both render; only one may announce
    // itself as the page you are on. The nav row is that one - it is the
    // labelled entry in the list. A screen reader hearing "current page"
    // twice for one destination cannot tell which list it is in.
    const gear = gearTag();
    assert.doesNotMatch(gear, /aria-current/);
    assert.doesNotMatch(gear, /pathname === "\/app\/settings"/, "the gear computes an active state of its own");
    assert.equal(
      FOOTER.match(/aria-current/g)?.length,
      1,
      "the footer should mark exactly one current page: the profile link",
    );
  });
});
