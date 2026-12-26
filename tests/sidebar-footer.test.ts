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
// build can see. Collapsed, the rail is 80px with 56px of content between its
// px-3 sides; a 44px control, a 4px gap and another 44px control is 92px, so
// they stack there and always will. Expanded, every pixel those controls take
// on the profile's row is a pixel off the student's own name - which is
// exactly why the row below computes the name's width rather than trusting
// that it looks fine.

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
    assert.match(gear, /aria-label=\{t\("Settings"\)\}/);
    assert.match(gear, /title=\{t\("Settings"\)\}/);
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

  test("the name still fits beside them, which is what that row costs", () => {
    // The owner asked for both controls beside his name rather than stacked
    // under it. That is affordable only at a wider rail, and "affordable" is
    // a number, so here is the number.
    //
    // Measured in the browser with canvas measureText, in the real font:
    // "Jaloliddin Musaev" is 116px in Onest at 14px. The two controls are
    // 44px each and cannot shrink - CLAUDE.md non-negotiable 6.
    //
    // Read off the rail rather than hardcoded, so narrowing the rail or
    // adding a third control fails here instead of quietly clipping a name.
    const rail = Number(/collapsed \? "w-20" : "w-(\d+)"/.exec(SRC)?.[1]);
    assert.ok(Number.isFinite(rail), "cannot find the expanded rail width in Sidebar.tsx");
    const railPx = rail * 4; // Tailwind spacing: w-72 = 18rem = 288px

    const controls = (FOOTER.match(/min-w-11/g) ?? []).length;
    assert.equal(controls, 2, "the footer row no longer holds exactly two 44px controls");

    const nameWidth =
      railPx -
      24 - // the footer's px-3
      44 * controls -
      4 * controls - // the row's gap-1, once before each control
      8 - // the profile link's own px-1
      32 - // the avatar, w-8
      8; // the gap between avatar and name

    assert.ok(
      nameWidth >= 116,
      `the name gets ${nameWidth}px on a w-${rail} rail, and "Jaloliddin Musaev" needs 116px. ` +
        "Widen the rail, or take something off that row - do not let it clip."
    );
  });

  test("a name too long to fit is still readable somewhere", () => {
    // 120px is enough for the owner's name and not for every name -
    // "Abdurahmon Tursunov" is 148px. Truncation is the honest outcome; a
    // truncated name with nowhere to read it in full is not.
    const profile = FOOTER.slice(FOOTER.indexOf('href="/app/profile"'));
    const openTag = profile.slice(0, profile.indexOf(">"));
    assert.match(openTag, /title=/, "the full name must survive somewhere when the visible one is cut");
    assert.match(profile.slice(0, profile.indexOf("</Link>")), /truncate/, "it must clip with an ellipsis, not overflow the rail");
    assert.match(profile.slice(0, profile.indexOf("</Link>")), /min-w-0/, "without min-w-0 a flex child refuses to shrink and pushes the controls out");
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

// ---------------------------------------------------------------------------
// THE RAIL MUST NOT LEAK SCROLL HEIGHT INTO THE DOCUMENT.
//
// The app shell is pinned to exactly one viewport - `flex h-dvh
// overflow-hidden` - so the document should never scroll at all on a signed-in
// screen. It did. Measured on the owner's own machine, where Windows display
// scaling makes the viewport a fractional 757.333px:
//
//     window                 757px
//     rail                   757px   (80 header + 564 list + 113 footer)
//     the nav list           564px visible, 924px of content
//     document.scrollHeight  950px   <- 193px of nothing
//
// The list overflows by 360px and scrolls itself, which is correct, but 193px
// of that reached the ROOT scroller, so the whole site could be scrolled up
// off the screen leaving bare canvas underneath. Layout containment is what
// removed it; overflow:hidden on the nav, on body and on html each did not.
//
// This is the kind of class that looks like clutter to the next person reading
// the file, so the reason lives here as well as beside it.

describe("the sidebar does not make the document scrollable", () => {
  test("the nav list contains its own layout", () => {
    const scroller = SRC.match(/className="min-h-0 flex-1 overflow-y-auto[^"]*"/)?.[0];
    assert.ok(scroller, "the sidebar's scrolling nav list has moved or been renamed");
    assert.match(
      scroller,
      /\[contain:layout\]/,
      "without layout containment this list leaks scroll height into the document, " +
        "and the whole app can be scrolled up off the screen into empty canvas"
    );
  });

  test("containment is on the list, not on the nav", () => {
    // Layout containment makes an element the containing block for FIXED
    // descendants, and SocialModal - `fixed inset-0 z-50` - renders inside the
    // <nav>. Contained there it would be trapped inside a 288px rail instead
    // of covering the screen.
    const navTag = SRC.slice(SRC.indexOf("<nav"), SRC.indexOf(">", SRC.indexOf("<nav")) + 1);
    assert.doesNotMatch(
      navTag,
      /contain:layout/,
      "containing the whole nav traps the social modal inside the rail"
    );
    assert.match(SRC, /<SocialModal/, "the modal this guards is gone; re-check the note above");
  });
});
