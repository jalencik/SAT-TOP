import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// Regression test for the route gate in src/proxy.ts.
//
// PRODUCTION BUG, found on sattop.uz during the 2026-09-05 launch audit and
// reproduced locally the same day: the protected matcher was "/app(.*)".
// createRouteMatcher turns that into a path pattern with nothing between
// "/app" and the wildcard, so it also matched /apple, /application, /appstore
// - any path that merely STARTS with those three letters - and every one of
// them bounced an anonymous visitor to /sign-in instead of 404ing. Locally,
// before the fix: GET /apple-foo -> 307 /sign-in?redirect_url=.../apple-foo.
//
// The fix is two explicit patterns, "/app" and "/app/(.*)": the bare
// dashboard and everything under a slash, and nothing else.
//
// Asserted from SOURCE TEXT rather than by importing the module: proxy.ts
// imports @clerk/nextjs/server, which wants a Clerk runtime and a request,
// neither of which exists under `node --test`. Comments are stripped first
// because proxy.ts's own comments quote the very paths being tested.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("src/proxy.ts protected-route matcher", () => {
  const src = stripComments(read("src/proxy.ts"));
  // Only what is inside the createRouteMatcher([...]) call, so a "/app"
  // appearing elsewhere in the file could never satisfy the test by accident.
  const call = src.match(/createRouteMatcher\(\[([\s\S]*?)\]\)/);
  const patterns = call ? [...call[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]) : [];

  test("declares its patterns in one createRouteMatcher([...]) array", () => {
    assert.ok(call, "expected a createRouteMatcher([...]) call in src/proxy.ts");
    assert.equal(src.match(/createRouteMatcher\(/g)?.length, 1, "expected exactly one matcher");
  });

  test('gates the bare dashboard, "/app"', () => {
    assert.ok(patterns.includes("/app"), `patterns were ${JSON.stringify(patterns)}`);
  });

  test('gates everything under it, "/app/(.*)"', () => {
    assert.ok(patterns.includes("/app/(.*)"), `patterns were ${JSON.stringify(patterns)}`);
  });

  test('does NOT use the prefix wildcard "/app(.*)" that also caught /apple', () => {
    assert.ok(!patterns.includes("/app(.*)"), `patterns were ${JSON.stringify(patterns)}`);
  });

  test("gates nothing outside /app", () => {
    assert.ok(patterns.length > 0, "no patterns found");
    for (const p of patterns) assert.match(p, /^\/app(\/|$)/, `unexpected pattern ${p}`);
  });
});
