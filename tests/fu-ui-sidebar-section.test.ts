import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// THE DESKTOP SIDEBAR LIGHTS A ROW EVERYWHERE INSIDE ITS SECTION, AS THE PHONE
// BAR DOES.
//
// The phone's tab bar (MobileBottomBar's isTabCurrent) keeps Question Bank lit
// on /app/question-bank/math and inside the practice session, and Mocks lit on
// a mock and its review. The sidebar matched exactly, so on a laptop the same
// pages showed a rail where the student was nowhere: Question Bank went grey
// the moment Math was picked. Same app, two answers to "where am I".
//
// The rule is RUN here, not matched: isCurrent is lifted out of Sidebar.tsx and
// asked about every page route that exists under src/app/app (and /courses,
// which the sidebar also links), so a new child route is covered the day it is
// added. The phone bar's isTabCurrent is lifted too, and the two must agree on
// every tab the phone has.
//
// Source text for everything else, the house pattern: Sidebar is a client
// component and cannot be imported under --conditions=react-server.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const SIDEBAR = "src/components/app/Sidebar.tsx";
const BAR = "src/components/app/MobileBottomBar.tsx";
const sidebar = stripComments(read(SIDEBAR));
const bar = stripComments(read(BAR));

// A module-scope helper lifted out of a .tsx and made callable, the same trick
// tests/mobile-bottom-bar.test.ts uses. It works while the helper keeps its type
// annotations in the signature, none in the body, and closes over nothing at
// module scope.
function liftFunction(src: string, file: string, name: string): (href: string, pathname: string) => boolean {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${file} has no ${name}; the behavioural tests below cannot run`);
  const end = src.indexOf("\n}\n", start);
  assert.ok(end > start, `could not find the end of ${name} in ${file}`);
  const declared = src.slice(start, end + 2);
  const params = declared
    .slice(declared.indexOf("(") + 1, declared.indexOf(")"))
    .split(",")
    .map((p) => p.split(":")[0].trim());
  const body = declared.slice(declared.indexOf("{") + 1, declared.lastIndexOf("}"));
  return new Function(...params, body) as (href: string, pathname: string) => boolean;
}

// Every page as the URL a student would see: route groups like (table) drop
// out of the path, and a [param] becomes a sample value.
function routesUnder(dir: string, base: string): string[] {
  const routes: string[] = [];
  const walk = (abs: string, url: string) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.isFile() && entry.name === "page.tsx") routes.push(url);
      if (!entry.isDirectory()) continue;
      const seg = entry.name;
      const next = /^\(.*\)$/.test(seg) ? url : `${url}/${/^\[.*\]$/.test(seg) ? "sample-id" : seg}`;
      walk(path.join(abs, seg), next);
    }
  };
  walk(path.join(ROOT, dir), base);
  return [...new Set(routes)];
}

const routes = [...routesUnder("src/app/app", "/app"), ...routesUnder("src/app/courses", "/courses")];

// Every row the sidebar links, read out of the source: the groups and the
// staff-only Admin row, which share the `{ label, href }` shape.
const rows = [...sidebar.matchAll(/\{\s*label:\s*"([^"]+)",\s*href:\s*"([^"]+)"/g)].map(([, label, href]) => ({
  label,
  href,
}));

const isCurrent = liftFunction(sidebar, SIDEBAR, "isCurrent");
const lit = (pathname: string) => rows.filter((r) => isCurrent(r.href, pathname)).map((r) => r.href);

// Vocabulary's row links the word bank, one level BELOW its section.
const sectionOf = (href: string) => (href.startsWith("/app/vocabulary/") ? "/app/vocabulary" : href);

describe("the sidebar lights a row everywhere inside its section", () => {
  test("the parsers found the real sidebar and the real app", () => {
    for (const href of ["/app", "/app/question-bank", "/app/mocks", "/app/community", "/app/admin"]) {
      assert.ok(rows.some((r) => r.href === href), `no sidebar row for ${href} - has the { label, href } shape changed?`);
    }
    assert.ok(routes.includes("/app/question-bank/sample-id/practice"), "the practice session is missing from the walk");
    assert.ok(routes.includes("/app/mocks/sample-id/review"), "the (table) group did not drop out of the path");
    assert.ok(routes.includes("/courses/sample-id"), "the course pages are missing from the walk");
  });

  test("every page inside a row's section lights that row and nothing else", () => {
    for (const row of rows) {
      if (row.href === "/app") continue;
      const section = sectionOf(row.href);
      const inside = routes.filter((r) => r === section || r.startsWith(`${section}/`));
      assert.ok(inside.length > 0, `no page found under ${section}`);
      for (const route of inside) {
        assert.deepEqual(lit(route), [row.href], `${route} should light ${row.label} and nothing else`);
      }
    }
  });

  test("Question Bank stays lit inside a section and its practice session; Mocks inside a review", () => {
    // The two the reviewer saw go grey on a laptop, named so a failure says so.
    assert.ok(isCurrent("/app/question-bank", "/app/question-bank/math"));
    assert.ok(isCurrent("/app/question-bank", "/app/question-bank/math/practice"));
    assert.ok(isCurrent("/app/mocks", "/app/mocks/abc/review"));
    assert.ok(isCurrent("/app/mocks", "/app/mocks/abc/review/3"));
  });

  test("Home lights on Home only, never on every page under /app", () => {
    assert.deepEqual(lit("/app"), ["/app"]);
    for (const route of routes.filter((r) => r !== "/app")) {
      assert.ok(!isCurrent("/app", route), `${route} lights Home`);
    }
  });

  test("an admin screen lights Admin, never the student row it shares a word with", () => {
    const admin = routes.filter((r) => r.startsWith("/app/admin/"));
    assert.ok(admin.includes("/app/admin/mocks") && admin.includes("/app/admin/community"), "the admin pages moved");
    for (const route of admin) {
      assert.deepEqual(lit(route), ["/app/admin"], `${route} lights ${lit(route).join(" and ")}`);
    }
  });

  test("no page lights two rows at once", () => {
    for (const route of routes) {
      assert.ok(lit(route).length <= 1, `${route} lights ${lit(route).join(" and ")}`);
    }
  });

  test("a section is matched by whole path segments, not by a prefix of letters", () => {
    assert.ok(!isCurrent("/app/mocks", "/app/mocks-archive"));
    assert.ok(!isCurrent("/app/community", "/app/communityx"));
    assert.ok(!isCurrent("/app/admin", "/app/administrator"));
    assert.ok(!isCurrent("/app/vocabulary/bank", "/app/vocabulary-old"));
  });

  test("Vocabulary stays lit on all four of its tabs and on the old /app/vocabulary bookmark", () => {
    for (const tab of ["bank", "flashcards", "activate", "my-words"]) {
      assert.ok(isCurrent("/app/vocabulary/bank", `/app/vocabulary/${tab}`), tab);
    }
    assert.ok(isCurrent("/app/vocabulary/bank", "/app/vocabulary"));
  });
});

describe("the sidebar and the phone bar agree", () => {
  const isTabCurrent = liftFunction(bar, BAR, "isTabCurrent");
  const tabs = [...bar.slice(bar.indexOf("const ITEMS = ["), bar.indexOf("];", bar.indexOf("const ITEMS = ["))).matchAll(
    /href:\s*"([^"]+)"/g,
  )].map((m) => m[1]);

  test("on every page, a tab and its sidebar row are lit together or not at all", () => {
    assert.ok(tabs.length === 4, `expected the phone bar's four tabs, found ${tabs.length}`);
    for (const href of tabs) {
      assert.ok(rows.some((r) => r.href === href), `the sidebar has no row for the ${href} tab`);
      for (const route of routes) {
        assert.equal(
          isCurrent(href, route),
          isTabCurrent(href, route),
          `${route}: the sidebar says ${isCurrent(href, route)} for ${href}, the phone bar ${isTabCurrent(href, route)}`,
        );
      }
    }
  });
});

describe("every sidebar link goes through the section rule", () => {
  const links = [...sidebar.matchAll(/<SidebarLink\b[\s\S]*?\/>/g)].map((m) => m[0]);

  test("both places that render a SidebarLink ask isCurrent, not an inline comparison", () => {
    assert.equal(links.length, 2, `expected the row map and the Admin row, found ${links.length}`);
    for (const link of links) {
      assert.match(link, /\bactive=\{[^}]*\bisCurrent\(/, `a SidebarLink computes its own lit state:\n${link}`);
      assert.doesNotMatch(link, /startsWith\(/, `a SidebarLink matches by a prefix of letters:\n${link}`);
    }
  });

  test("the pending bar is keyed on the exact page, so tapping a lit row still shows the tap", () => {
    // PendingBar draws nothing when isActive is true. Keyed on the section,
    // tapping Question Bank from /app/question-bank/math - a real navigation,
    // half a second or more - would show no sign of the tap.
    for (const link of links) {
      assert.match(link, /\bhere=\{pathname === /, `a SidebarLink is not told whether it is the exact page:\n${link}`);
    }
    assert.match(sidebar, /<PendingBar isActive=\{here\} \/>/);
    assert.doesNotMatch(sidebar, /<PendingBar isActive=\{active\}/);
  });
});
