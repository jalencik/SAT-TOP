import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// THE CALCULATOR BUTTON SLID OVER THE TIMER ON A 360px PHONE.
//
// The strip over a question is three regions: a left one, the clock, a right
// one with the tools. Both side regions were `flex-1 min-w-0`, so each got
// exactly half of the room the clock left over - and `min-w-0` let the right
// one be narrower than the tools inside it. On Math those are Calculator,
// Reference and More: three 44px boxes and the gaps, 140px. Half the leftover
// was 133px at 375, 125px at 360 and 105px at 320, so the tools overflowed
// their box and, being `justify-end`, spilled LEFT - onto the clock. At 360
// the Calculator's edge ran through "Hide", and because it comes later in the
// page a tap meant to hide the clock opened the calculator instead.
//
// The strip is one component now, QuestionBar, and practice, the mock exam,
// past papers and the mock review all stand on it. The rules these tests pin:
//   1. the tools region can never be narrower than its tools;
//   2. the left region absorbs the shortfall, and what is in it is cut short
//      or not drawn instead of sliding under the clock;
//   3. every control on the strip stays at least 44x44 (CLAUDE.md #6).
//
// Source-text assertions, the house pattern: client components cannot be
// imported under --conditions=react-server. Line endings are normalized on
// read (core.autocrlf=true on this repo).

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

const stripComments = (src: string) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const barFile = stripComments(read("src/components/practice/QuestionBar.tsx"));
const questionBar = barFile.slice(
  barFile.indexOf("export function QuestionBar("),
  barFile.indexOf("export function BarButton(")
);
const barButton = barFile.slice(
  barFile.indexOf("export function BarButton("),
  barFile.indexOf("export function BottomBar(")
);
const practice = stripComments(read("src/components/practice/ExamTopBar.tsx"));
const timer = stripComments(read("src/components/practice/ExamTimer.tsx"));
const menu = stripComments(read("src/components/practice/MoreMenu.tsx"));

// Every screen that fills the strip.
const SCREENS = (
  [
    ["practice", "src/components/practice/ExamTopBar.tsx"],
    ["the mock exam", "src/components/mock/ExamScreen.tsx"],
    ["a past paper", "src/components/practice/PastPaperRunner.tsx"],
    ["the mock review", "src/app/app/mocks/[sessionId]/review/[n]/page.tsx"],
  ] as const
).map(([name, file]) => {
  const src = stripComments(read(file));
  const at = src.indexOf("<QuestionBar");
  assert.notEqual(at, -1, `${name} does not stand on the shared strip any more`);
  return { name, src: src.slice(at) };
});

// What a screen hands to one region: the text between the braces of `prop={`.
function region(src: string, prop: "start" | "clock" | "end"): string {
  const at = src.indexOf(`${prop}={`);
  assert.notEqual(at, -1, `nothing is passed as ${prop}`);
  const open = at + prop.length + 1;
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  assert.fail(`${prop} never closes`);
}

// The class names of an element's opening tag, whichever way they are written.
// The words inside a ${...} count as well: they may apply.
function classes(tag: string): string[] {
  const m = tag.match(/className=(?:"([^"]*)"|\{`([\s\S]*?)`\})/);
  assert.ok(m, `no className on ${tag.slice(0, 80)}`);
  return (m[1] ?? m[2]).split(/[\s"'`${}()]+/).filter(Boolean);
}

// The div that `child` is drawn straight into.
function divAround(src: string, child: string): string[] {
  const at = src.indexOf(child);
  assert.notEqual(at, -1, `${child} is not in the strip any more - re-point this test`);
  const open = src.lastIndexOf("<div", at);
  assert.notEqual(open, -1, `no div around ${child}`);
  return classes(src.slice(open, at));
}

// Tailwind's spacing scale: N means N x 4px. Only the unprefixed (phone) class
// counts - the strip's problem is a phone problem.
function px(list: string[], prefix: string): number {
  const hit = list.find((c) => new RegExp(`^${prefix}-(\\d+(?:\\.\\d+)?)$`).test(c));
  assert.ok(hit, `no ${prefix}-N class in [${list.join(" ")}]`);
  return Number(hit.slice(prefix.length + 1)) * 4;
}

// Opening tags of the controls in a piece of source. A `>` inside an arrow
// function ends no tag, so the class name is where the match stops.
const controls = (src: string) =>
  [...src.matchAll(/<(button|Link)\b[\s\S]*?className=(?:"[^"]*"|\{`[\s\S]*?`\})/g)].map((m) => m[0]);

const left = divAround(questionBar, "{start}");
const right = divAround(questionBar, "{end}");

describe("the tools never slide over the clock", () => {
  test("the tools region is never narrower than the tools in it", () => {
    assert.ok(
      !right.includes("min-w-0"),
      "min-w-0 on the tools region lets it be squeezed below its 44px buttons, and justify-end then spills them over the clock"
    );
    assert.ok(
      right.includes("min-w-fit") || right.includes("min-w-max"),
      "the tools region must declare that its minimum width is its content"
    );
    assert.ok(right.includes("flex-1"), "the tools region stopped being a side region beside the clock");
  });

  test("a tool refuses to shrink, and so does everything else in the region", () => {
    // min-w-fit is the region's content width; a tool that could shrink would
    // make that width a lie and squash a 44px button instead.
    assert.ok(classes(controls(barButton)[0]).includes("shrink-0"), "a tool on the strip can be squeezed");
    for (const { name, src } of SCREENS.slice(0, 2)) {
      const end = region(src, "end");
      assert.ok(divAround(end, "<MoreMenu").includes("shrink-0"), `the menu of ${name} can be squeezed`);
    }
    for (const { name, src } of SCREENS) {
      for (const control of controls(region(src, "end"))) {
        assert.ok(classes(control).includes("shrink-0"), `a control of ${name} can be squeezed: ${control}`);
      }
    }
  });

  test("the clock refuses to shrink too", () => {
    for (const control of ["export function ClockButton(", "export function ShowClockButton("]) {
      const at = timer.indexOf(control);
      assert.notEqual(at, -1, `${control} is gone`);
      assert.ok(classes(controls(timer.slice(at))[0]).includes("shrink-0"), `${control} can be squeezed`);
    }
    assert.ok(divAround(timer, "<ClockButton").includes("shrink-0"), "the clock and its pause button can be squeezed");
  });

  test("the clock's three faces are one box, so none of them moves the strip", () => {
    // The clock, the button that brings it back, and the clock of an exam's last
    // five minutes, which takes the place of either by itself.
    const box = (name: string) => {
      const at = timer.indexOf(`export function ${name}(`);
      assert.notEqual(at, -1, `${name} is gone`);
      return classes(timer.slice(at)).filter((c) => /(^|:)(min-w|min-h|px|shrink)-/.test(c)).sort();
    };
    const clock = box("ClockButton");
    assert.ok(clock.length >= 4, `cannot read the box: ${clock.join(" ")}`);
    assert.deepEqual(box("ShowClockButton"), clock);
    assert.deepEqual(box("LastMinutesClock"), clock);
  });

  test("no screen puts a tool on the clock's side of the strip", () => {
    for (const { name, src } of SCREENS) {
      assert.doesNotMatch(region(src, "start"), /<(BarButton|MoreMenu)\b/, `${name} has a tool in the left region`);
      assert.doesNotMatch(region(src, "clock"), /<(BarButton|MoreMenu)\b/, `${name} has a tool in the middle`);
    }
  });
});

describe("the left region gives way without sliding under the clock", () => {
  test("it is the region that shrinks", () => {
    assert.ok(left.includes("flex-1") && left.includes("min-w-0"), "the left region must stay the one that absorbs the shortfall");
  });

  test("practice: Exit never shrinks or hides, and the words beside it are only for a wide screen", () => {
    const start = region(SCREENS[0].src, "start");
    const exit = classes(controls(start)[0]);
    assert.ok(exit.includes("shrink-0"), "Exit can be squeezed");
    assert.ok(!exit.some((c) => /(^|:)hidden$/.test(c)), "Exit is hidden at some width");
    const label = classes(start.slice(start.lastIndexOf("<span", start.indexOf("{moduleLabel}"))));
    // Not drawn on a phone, where there is no room, and cut with an ellipsis
    // where it is drawn.
    for (const c of ["hidden", "md:block", "truncate", "min-w-0"]) {
      assert.ok(label.includes(c), `the module label lost ${c}, so it can slide under the clock`);
    }
  });

  test("everything a phone needs to show fits its strip side by side, at 360px and at 320px", () => {
    // The smallest width of each thing, from its own class: Exit, the clock with
    // its pause button, Calculator, Reference and More. "More" is a word and a
    // little wider than its 44px minimum, so there has to be room to spare.
    // The strip's row is the div straight inside its outer box.
    const boxes = [...questionBar.matchAll(/<div\b[^>]*>/g)].map((m) => m[0]);
    const row = classes(boxes[1]);
    const exit = px(classes(controls(region(SCREENS[0].src, "start"))[0]), "min-w");
    const clockAt = timer.indexOf("export function ClockButton(");
    const clockBox = classes(controls(timer.slice(clockAt))[0]);
    const clock = px(clockBox, "min-w");
    const narrowClock = px(
      clockBox.filter((c) => c.startsWith("max-[359px]:")).map((c) => c.slice("max-[359px]:".length)),
      "min-w"
    );
    const pause = px(classes(controls(timer.slice(timer.indexOf("<ClockButton")))[0]), "min-w");
    const tool = px(classes(controls(barButton)[0]), "min-w");
    const more = px(classes(controls(menu)[0]), "min-w");
    const needed =
      2 * px(row, "px") + 2 * px(row, "gap") + exit + clock + pause + 2 * tool + more + 2 * px(right, "gap");
    assert.ok(needed <= 360 - 16, `the strip needs ${needed}px of a 360px phone`);
    // At 320px there is less to spare: "More" is 54px and not 44. With the wide
    // clock the digits lay 4px over Exit.
    const neededNarrow = needed - clock + narrowClock;
    assert.ok(neededNarrow <= 320 - 10, `the strip needs ${neededNarrow}px of a 320px phone`);
  });
});

describe("every control on the strip is at least 44x44", () => {
  const all: [string, string[]][] = [
    ["a tool", controls(barButton)],
    ["the menu", controls(menu.slice(0, menu.indexOf("id={actionsId}")))],
    ["the notice under the practice strip", controls(practice.slice(practice.indexOf("{bannerVisible")))],
    ...SCREENS.flatMap(({ name, src }): [string, string[]][] => [
      [`${name}, left`, controls(region(src, "start"))],
      [`${name}, right`, controls(region(src, "end"))],
    ]),
  ];

  test("there is something to measure", () => {
    const count = all.reduce((sum, [, found]) => sum + found.length, 0);
    assert.ok(count >= 7, `expected the strip's controls, found ${count}`);
  });

  for (const [where, found] of all) {
    for (const control of found) {
      const name = control.match(/aria-label=(?:"([^"]*)"|\{([^}]*)\})/)?.slice(1).find(Boolean) ?? "a link in words";
      test(`${where}: ${name}`, () => {
        assert.ok(px(classes(control), "min-h") >= 44, `shorter than 44px: ${control}`);
        // The review's way back says "All questions" at every width, with an
        // arrow in front, so its words alone make it wider than 44px.
        if (where === "the mock review, left") return;
        assert.ok(px(classes(control), "min-w") >= 44, `narrower than 44px: ${control}`);
      });
    }
  }
});
