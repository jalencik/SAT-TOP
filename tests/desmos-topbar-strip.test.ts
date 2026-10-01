import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE CALCULATOR BUTTON SLID OVER THE TIMER ON A 360px PHONE.
//
// ExamTopBar's strip is three regions: a left group, the clock, a right group.
// Both side groups were `flex-1 min-w-0`, so each got exactly half of the room
// the clock left over - and `min-w-0` let the right group be narrower than the
// tools inside it. On Math the right group holds Calculator + Reference + More,
// three 44px boxes and two 4px gaps = 140px. Half the leftover is 133px at
// 375, 125px at 360 and 105px at 320, so the tools overflowed their box and,
// being `justify-end`, spilled LEFT - onto the clock. At 360 the Calculator's
// border ran through "Hide", and because it comes later in the DOM a tap meant
// to hide the clock opened the calculator instead.
//
// The rules these tests pin:
//   1. the tools group can never be narrower than its tools;
//   2. the left group, which now absorbs the shortfall, drops its decorative
//      mark instead of sliding it under the clock;
//   3. every control on the strip stays at least 44x44 (CLAUDE.md #6).
//
// Source-text assertions, the house pattern: client components cannot be
// imported under --conditions=react-server. Line endings are normalised on
// read (core.autocrlf=true on this repo).

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

const stripComments = (src: string) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const bar = stripComments(read("src/components/practice/ExamTopBar.tsx"));

// The class list of the nearest `<div className="...">` that opens before
// `marker`. The strip's groups are plain divs with static class strings.
function divClassesBefore(src: string, marker: string): string[] {
  const at = src.indexOf(marker);
  assert.notEqual(at, -1, `${marker} is not in ExamTopBar any more - re-point this test`);
  const before = src.slice(0, at);
  const opens = [...before.matchAll(/<div className="([^"]*)"/g)];
  assert.ok(opens.length > 0, `no <div className> before ${marker}`);
  return opens[opens.length - 1][1].split(/\s+/).filter(Boolean);
}

// Tailwind's spacing scale: N means N x 0.25rem. Only the unprefixed (phone)
// class counts - the strip's problem is a phone problem.
function spacingRem(classes: string[], prefix: string): number {
  const hit = classes.find((c) => new RegExp(`^${prefix}-(\\d+(?:\\.\\d+)?)$`).test(c));
  assert.ok(hit, `no ${prefix}-N class in [${classes.join(" ")}]`);
  return Number(hit.slice(prefix.length + 1)) * 0.25;
}

describe("the tools never slide over the clock", () => {
  test("the tools group is never narrower than the tools in it", () => {
    const tools = divClassesBefore(bar, "{tools && (");
    assert.ok(tools.includes("flex-1"), "the tools group stopped being a flex-1 side region");
    assert.ok(
      !tools.includes("min-w-0"),
      "min-w-0 on the tools group lets the flex algorithm squeeze it below its 44px buttons, and justify-end then spills them over the clock"
    );
    assert.ok(
      tools.includes("min-w-fit") || tools.includes("min-w-max"),
      "the tools group must declare that its minimum width is its content"
    );
  });

  test("every tool in that group refuses to shrink", () => {
    // min-w-fit is the group's content width; a tool that could shrink would
    // make that width a lie and squash a 44px button instead.
    const tool = bar.slice(bar.indexOf("function ToolButton"));
    assert.match(tool, /className=\{`flex min-h-11 min-w-11 shrink-0 /);
    assert.match(bar, /<div className="flex shrink-0 flex-col items-center gap-0\.5">\s*\{focusActive && <BatteryIndicator \/>\}/);
  });
});

describe("the left group gives way without sliding under the clock", () => {
  const left = divClassesBefore(bar, "<Link");

  test("it is the region that shrinks, and it is a size container", () => {
    assert.ok(left.includes("flex-1") && left.includes("min-w-0"), "the left group must stay the one that absorbs the shortfall");
    assert.ok(left.includes("@container"), "the mark's hide rule asks how wide THIS group is, so the group must be a container");
  });

  test("the mark hides at exactly the width where it would overflow", () => {
    // The group holds the 44px Back link, a gap, then the 20px mountain. Below
    // their sum, the mountain would overflow the group to the right - onto the
    // clock - so it has to be gone by then. A threshold below the sum is the
    // overlap again; a bigger mountain or gap without a bigger threshold is
    // caught here.
    //
    // It is bounded from ABOVE too. Spec items 54-55 put our mark directly
    // above the question, so it must stay visible whenever it fits: a
    // "safe-looking" @max-[100rem]:hidden would hide it on every phone and
    // still clear the lower bound. Half a rem (8px) of slack allows rounding,
    // not a rule that hides the mark on phones where it fits.
    const link = bar.slice(bar.indexOf("<Link"), bar.indexOf("</Link>"));
    const linkClasses = (link.match(/className="([^"]*)"/) ?? [])[1]?.split(/\s+/) ?? [];
    const mountain = bar.match(/<MountainIcon className="([^"]*)"/);
    assert.ok(mountain, "the mountain mark is gone from the strip - re-point this test");
    const mountainClasses = mountain[1].split(/\s+/);

    const needed = spacingRem(linkClasses, "min-w") + spacingRem(left, "gap") + spacingRem(mountainClasses, "w");
    const rule = mountainClasses.find((c) => /^@max-\[[\d.]+rem\]:hidden$/.test(c));
    // Worded without the class syntax on purpose: Tailwind scans test files
    // too, and a literal "@max-[Nrem]" here became an invalid container query
    // in the production CSS.
    assert.ok(rule, "the mountain has no container-width rule that hides it");
    const threshold = Number(rule.match(/[\d.]+/)![0]);
    assert.ok(
      threshold >= needed,
      `the mountain hides below ${threshold}rem but needs ${needed}rem - between the two it slides under the clock`
    );
    assert.ok(
      threshold < needed + 0.5,
      `the mountain hides below ${threshold}rem though it fits from ${needed}rem - the brand mark disappears on phones with room for it`
    );
  });

  test("the Back link itself never shrinks or hides", () => {
    const link = bar.slice(bar.indexOf("<Link"), bar.indexOf("</Link>"));
    const classes = (link.match(/className="([^"]*)"/) ?? [])[1] ?? "";
    assert.match(classes, /\bshrink-0\b/);
    assert.doesNotMatch(classes, /(^|\s)(@max-\[[^\]]*\]:)?hidden\b/);
  });
});

describe("every control on the strip is at least 44x44", () => {
  test("each <button> and <Link> carries min-h-11 and min-w-11", () => {
    const opens = [...bar.matchAll(/<(button|Link)\b[\s\S]*?className=(\{`[\s\S]*?`\}|"[^"]*")/g)];
    assert.ok(opens.length >= 4, `expected the strip's controls, found ${opens.length}`);
    for (const [, tag, cls] of opens) {
      assert.match(cls, /\bmin-h-11\b/, `a <${tag}> on the strip is shorter than 44px: ${cls}`);
      assert.match(cls, /\bmin-w-11\b/, `a <${tag}> on the strip is narrower than 44px: ${cls}`);
    }
  });
});
