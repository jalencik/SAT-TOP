import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  GATE_DOWN_RETRY_AFTER_SECONDS,
  GATE_DOWN_STATUS,
  gateDownHeaders,
  gateDownPage,
} from "../src/lib/gate-down";

// An HTTP 500 was seen on /app/question-bank/math. Every read on that page and
// in the /app layout already ends on a screen with "Try again"; the one that
// did not was the sign-in check in src/proxy.ts, where a failure reaching
// Clerk left the proxy uncaught and Next answered with its bare 500 frame.
// src/lib/gate-down.ts holds the page that replaces it.

const ROOT = path.resolve(__dirname, "..");
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("the page shown when the sign-in check fails", () => {
  const page = gateDownPage();

  test("says what happened and offers Try again on the same address", () => {
    assert.match(page, /This page did not load/);
    assert.match(page, /<a class="on" href="">Try again<\/a>/);
    assert.match(page, /href="\/">Go to the home page/);
  });

  test("is a full HTML page that search engines leave alone", () => {
    assert.match(page, /^<!DOCTYPE html>/);
    assert.match(page, /<meta name="robots" content="noindex">/);
  });

  test("is a 503 that nothing caches and that says when to ask again", () => {
    assert.equal(GATE_DOWN_STATUS, 503);
    const headers = gateDownHeaders();
    assert.equal(headers["Cache-Control"], "no-store");
    assert.equal(headers["Retry-After"], String(GATE_DOWN_RETRY_AFTER_SECONDS));
    assert.match(headers["Content-Type"], /^text\/html/);
  });
});

describe("src/proxy.ts catches a failed sign-in check", () => {
  const src = stripComments(readFileSync(path.join(ROOT, "src/proxy.ts"), "utf8"));
  const proxyBody = src.slice(src.indexOf("export default async function proxy"));

  test("the exported proxy runs the Clerk gate inside a try", () => {
    assert.match(proxyBody, /try\s*{\s*return await clerkGate\(request, event\);\s*}\s*catch/);
  });

  test("under /app the gate stays shut: the failure page, never the page itself", () => {
    const catchBody = proxyBody.slice(proxyBody.indexOf("catch"));
    const shut = catchBody.indexOf("gateDownPage()");
    const through = catchBody.indexOf("NextResponse.next()");
    assert.ok(shut > 0 && through > 0, "both outcomes are in the catch");
    assert.match(catchBody, /if \(!isProtectedRoute\(request\)\) return NextResponse\.next\(\);/);
    assert.match(catchBody, /status: GATE_DOWN_STATUS/);
  });

  test("the signed-out redirect inside the gate is unchanged", () => {
    assert.match(src, /if \(!userId\) return redirectToSignIn\(\{ returnBackUrl: request\.url \}\);/);
    assert.match(src, /\{ signInUrl: "\/sign-in" \}/);
  });
});
