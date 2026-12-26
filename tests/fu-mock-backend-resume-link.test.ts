import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// RESUME ANSWERS THE TAP WHILE THE EXAM IS STILL ON ITS WAY.
//
// Resume on the mocks list used to be a server-action button with a
// "Resuming…" pending label. It became a plain link to the attempt, which
// saves a POST and a server-side redirect, but lost the label: the only
// feedback left was the attempt's loading.tsx, which paints only once its
// prefetch has arrived. On slow mobile data a tap that lands before that
// showed nothing until the server answered - and a student who sees nothing
// taps again. ResumeLink puts the label back without giving up the link.
//
// useLinkStatus reads the pending state a <Link> hands to its OWN children.
// Called in the component that renders the Link, it reads the idle default
// and never turns true - which is why the label is a separate component
// rendered between <Link> and </Link>.
//
// Client components and pages cannot be imported under
// --conditions=react-server, so these read source text, comments stripped
// first so a comment cannot satisfy an assertion.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const COMPONENT = "src/components/mock/ResumeLink.tsx";
const PAGE = "src/app/app/mocks/page.tsx";

// Every top-level function in a file, keyed by name, body up to the closing
// brace in column 1.
function functions(src: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of src.matchAll(/^(?:export\s+)?function\s+(\w+)\(/gm)) {
    const rest = src.slice(m.index ?? 0);
    const end = rest.search(/\n\}(?:\n|$)/);
    out.set(m[1], end === -1 ? rest : rest.slice(0, end));
  }
  return out;
}

describe("ResumeLink shows its pending label from inside the Link", () => {
  const src = () => {
    assert.ok(existsSync(path.join(ROOT, COMPONENT)), `${COMPONENT} is missing`);
    return stripComments(read(COMPONENT));
  };

  test("it is a client component built on Next's Link and its status hook", () => {
    const code = src();
    assert.match(code, /^"use client";/);
    assert.match(code, /import Link, \{ useLinkStatus \} from "next\/link";/);
  });

  test("the hook is called in a child that is rendered inside the <Link>", () => {
    const fns = functions(src());
    const outer = [...fns.entries()].find(([, body]) => /<Link\b/.test(body));
    assert.ok(outer, "ResumeLink no longer renders a Next <Link>");
    assert.doesNotMatch(outer[1], /useLinkStatus\(/, "called beside the Link, the hook reads the idle default and never shows pending");

    const child = [...fns.entries()].find(([, body]) => /useLinkStatus\(\)/.test(body));
    assert.ok(child, "nothing reads the Link's pending state");
    const inside = outer[1].match(/<Link\b[\s\S]*?>([\s\S]*?)<\/Link>/)?.[1] ?? "";
    assert.match(inside, new RegExp(`<${child[0]}\\b`), `${child[0]} is not rendered between <Link> and </Link>`);
  });

  test("while the attempt loads the button says so, and says the label otherwise", () => {
    const fns = functions(src());
    const child = [...fns.values()].find((body) => /useLinkStatus\(\)/.test(body));
    assert.ok(child);
    assert.match(child, /const \{ pending \} = useLinkStatus\(\);/);
    assert.match(child, /pending \? pendingLabel : label/);
  });

  test("the anchor keeps the href, the accessible name, the classes and its prefetch", () => {
    const anchor = src().match(/<Link\b[\s\S]*?>/)?.[0] ?? "";
    assert.match(anchor, /href=\{href\}/);
    assert.match(anchor, /aria-label=\{ariaLabel\}/);
    assert.match(anchor, /className=\{className\}/);
    // The automatic prefetch is what readies the attempt's loading screen
    // before the tap; turning it off would make every Resume wait on the
    // server again.
    assert.doesNotMatch(anchor, /prefetch=/);
  });

  test("no raw hex, and nothing in it is styled on its own", () => {
    // The page owns how the button looks, as it does for StartMockButton.
    const code = src();
    assert.doesNotMatch(code, /#[0-9a-fA-F]{3,8}\b/);
    assert.doesNotMatch(code, /className="/);
  });
});

describe("the mocks card uses it for Resume, and the action for everything else", () => {
  const page = () => stripComments(read(PAGE));

  test("an attempt in progress renders ResumeLink; no attempt to resume renders the form", () => {
    const branch = page().match(/\?\s*\(\s*(<ResumeLink\b[\s\S]*?\/>)\s*\)\s*:\s*\(\s*<form action=\{openMock\}/);
    assert.ok(branch, "Resume is not a ResumeLink in front of the openMock form any more");
    const el = branch[1];
    assert.match(el, /href=\{resume\}/);
    assert.match(el, /pendingLabel=\{t\("Resuming…"\)\}/);
    assert.match(el, /label=\{actionLabel\}/);
    assert.match(el, /ariaLabel=\{`\$\{actionLabel\} \$\{mock\.title\}`\}/, "a screen reader cannot tell which mock this Resume opens");
  });

  test("it is still the card's one button: full width, filled, 44px, and the twin of Start exam", () => {
    const look = (tag: string) => page().match(new RegExp(`<${tag}\\b[^>]*?className=\\{(\\w+)\\}`))?.[1];
    const name = look("ResumeLink");
    assert.ok(name, "the Resume button's classes are not where the card keeps them");
    // One look for both, or a card changes its button the moment a mock is
    // opened, and one of the two reads as switched off.
    assert.equal(look("StartMockButton"), name, "Resume and Start exam no longer look the same");
    const cls = (page().match(new RegExp(`const ${name} =\\s*"([^"]*)"`))?.[1] ?? "").split(/\s+/);
    for (const c of ["flex", "w-full", "items-center", "justify-center", "bg-blue-button", "text-on-accent"]) {
      assert.ok(cls.includes(c), `the Resume button lost ${c}`);
    }
    const height = Number(cls.find((c) => /^min-h-\d+$/.test(c))?.slice("min-h-".length));
    assert.ok(height >= 11, `the Resume button is under 44px tall: ${cls.join(" ")}`);
    assert.ok(cls.some((c) => c === "rounded-control" || c === "rounded-choice"), "its corners are not the ones buttons have here");
  });

  test("and it stands at the bottom of the card, so a row of cards has its buttons on one line", () => {
    const [, around] = page().match(/<div className="([^"]*)">\s*\{resume \?/) ?? [];
    assert.ok(around?.split(/\s+/).includes("mt-auto"), "the button hangs right under the card's words again");
  });

  test("the page imports it from its own file", () => {
    assert.match(page(), /import \{ ResumeLink \} from "@\/components\/mock\/ResumeLink";/);
  });
});
