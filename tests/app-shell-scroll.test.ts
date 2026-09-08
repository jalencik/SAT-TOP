import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

// "IT IS BEING SCROLLED DOWN SO THAT BLACK SPACE UNDERNEATH THE WEBSITE IS
// BEING VISIBLE" - the owner, on a phone.
//
// There were two independent causes and both produce the same black band.
//
// ONE: the app shell and the body's minimum height were written in DIFFERENT
// VIEWPORT UNITS.
//
//   src/app/layout.tsx          <html class="h-full">        height: 100%
//   src/app/layout.tsx          <body class="min-h-full">    min-height: 100%
//   AppShellClient.tsx          <div class="h-dvh">          height: 100dvh
//
// body's 100% resolves against the initial containing block - the same box
// 100vh is 1% of, i.e. the viewport WITH the URL bar hidden. 100dvh is the
// viewport visible right now. On a desktop they are equal and nothing shows.
// On an Android phone whose URL bar is on screen they differ by the height of
// that bar, so the document becomes taller than the shell and the difference
// scrolls - painted bg-canvas, because that is what body is. Measured in
// Chrome against the shipped stylesheet: forcing the two apart by one URL bar
// produced exactly 68px of scroll below the shell.
//
// AppShellClient already documents the trap in its own words - "h-screen is
// 100vh, which on Android Chrome is the height the page WOULD have with the
// URL bar hidden". The shell was moved off 100vh; the body minimum it sits
// inside never was.
//
// TWO: nothing stopped OVERSCROLL, and the footer is lighter than the canvas.
// Measured on production at 375px: footer #141820 (surface) on a body of
// #0A0C10 (canvas), html transparent. So rubber-banding past the end of any
// public page on iOS Safari or Android Chrome reveals a visibly darker band
// under the footer. On Windows Chrome there is no rubber-banding, which is why
// this survived every desktop check.

describe("the document is never taller than the app it contains", () => {
  const layout = stripComments(read("src/app/layout.tsx"));

  test("the body's minimum height uses the same viewport unit as the shell", () => {
    const body = layout.match(/<body[\s\S]{0,400}?>/);
    assert.ok(body, "body tag not found");
    assert.ok(
      !/\bmin-h-full\b/.test(body[0]),
      "min-h-full resolves to 100vh, which is taller than the shell's 100dvh while a phone's URL bar is showing"
    );
    assert.ok(/\bmin-h-dvh\b/.test(body[0]), "the body minimum must be written in dvh, like the shell");
  });

  test("the shell still uses dvh, so the two agree by construction", () => {
    const shell = stripComments(read("src/components/app/AppShellClient.tsx"));
    assert.ok(/\bh-dvh\b/.test(shell), "the shell must stay on dvh");
    assert.ok(!/\bh-screen\b/.test(shell), "h-screen is 100vh and reintroduces the mismatch");
  });

  test("overscroll cannot expose the canvas under the footer", () => {
    const html = layout.match(/<html[\s\S]{0,400}?>/);
    assert.ok(html, "html tag not found");
    assert.ok(
      /overscroll-y-none|overscroll-none/.test(html[0]),
      "without this, rubber-banding past the footer shows canvas #0A0C10 under a #141820 footer"
    );
  });
});

describe("the pages a student reaches when something has gone wrong", () => {
  // These two are the same unit mismatch, on the two screens least likely to be
  // checked. src/app/app/error.tsx already avoids it - the two disagreed.
  for (const file of ["src/app/not-found.tsx", "src/app/error.tsx"]) {
    test(`${file} does not use 100vh inside a dvh body`, () => {
      const src = stripComments(read(file));
      assert.ok(
        !/\bmin-h-screen\b/.test(src),
        "min-h-screen is 100vh, so on a phone this page is taller than the visible area and picks up a scroll it does not need"
      );
    });
  }
});

describe("the mobile bottom bar and the space reserved for it are the same size", () => {
  // The bar is min-h-14 (56px) PLUS a 1px top border = 57px, but the shell
  // reserved pb-14 = 56px, so the last pixel of the scrolling content sat
  // underneath it. Measured: bar top at 755, main bottom at 756.
  const shell = stripComments(read("src/components/app/AppShellClient.tsx"));
  const bar = stripComments(read("src/components/app/MobileBottomBar.tsx"));

  test("the reserve accounts for the bar's border", () => {
    assert.ok(
      !/\bpb-14\b/.test(shell),
      "pb-14 is 56px and the bar is 57px with its border - reserve the full height"
    );
  });

  test("the bar still draws its top border", () => {
    assert.ok(/border-t\b/.test(bar), "the bar's top edge separates it from the content");
  });
});
