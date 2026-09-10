import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true, so these files arrive with CRLF on a Windows checkout and
// LF in CI. Normalise on read or every pattern written with \n silently stops
// matching on one of the two machines.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

// "IT IS STILL BOUNCING MAN, IT SHOULD NOT BOUNCE AT ALL MAN" - the owner,
// after the black band below the app had already been fixed twice.
//
// The two earlier fixes were both about the SIZE of the document:
// tests/app-shell-scroll.test.ts pins the body and the shell to the same
// viewport unit, and Sidebar.tsx pins the rail's list with [contain:layout] so
// its height stops leaking into the root scroller. Both are still in place and
// both still pass. Neither of them stops this one, because this one is not
// about size at all - it is about WHERE A SCROLL GOES WHEN A SCROLLER RUNS OUT.
//
// SCROLL CHAINING. When a nested scroller reaches its end and the gesture
// keeps going, the browser hands the leftover delta to the nearest scrollable
// ancestor - by default, all the way up to the viewport. The app shell is
// `h-dvh overflow-hidden` and only <main> scrolls, so on the dashboard the
// leftover delta lands on the document itself. If the document has ANY scroll
// range - a stray descendant that leaks a few pixels, a fractional viewport
// height from Windows display scaling, or simply a phone browser retracting
// its URL bar mid-gesture and growing 100dvh underneath the shell - then the
// whole app slides up and bare canvas appears below it. `scroll-behavior:
// smooth` on html (globals.css) then animates it back, which is the "bounce".
//
// Measured in Chrome against the shipped production stylesheet, with the real
// shell markup and 200px of scroll range on the document:
//
//     <main> overscroll-behavior: auto      window.scrollY -> 200   <- the bug
//     <main> overscroll-behavior: contain   window.scrollY -> 0
//
// The rest of the app already knew this. QuestionBody's exam surface, the
// Community chat log, the More sheet in MobileBottomBar and the report sheet
// all carry overscroll-contain and say why in their own comments. <main> - the
// one scroller a student actually drags on every single screen, and the ONLY
// scroller a phone has outside a question - was the one that never got it.
//
// The rule this file enforces is deliberately blunt: in the app shell, a
// scroll container keeps its own overscroll. There is no case where handing a
// leftover scroll to the document is the behaviour we want, because the
// document is pinned to exactly one viewport and has nowhere to go.

const SHELL_FILES = ["src/components/app/AppShellClient.tsx", "src/components/app/MobileBottomBar.tsx"];

// Every className string in a file, whether it is a plain literal or a
// template. Templates are taken whole, including their ${...} branches: a
// scroller whose overflow and overscroll land in different branches of the
// same expression still reads as one element's classes, which is what we want.
function classNameChunks(src: string): string[] {
  const chunks: string[] = [];
  for (const m of src.matchAll(/className=(?:"([^"]*)"|\{`([\s\S]*?)`\}|'([^']*)')/g)) {
    chunks.push(m[1] ?? m[2] ?? m[3] ?? "");
  }
  return chunks;
}

describe("no scroller in the app shell hands its leftover scroll to the document", () => {
  for (const file of SHELL_FILES) {
    test(`${file} contains its own overscroll on every scroll container`, () => {
      const src = stripComments(read(file));
      const leaking = classNameChunks(src).filter(
        (c) => /\boverflow-(?:y-)?auto\b|\boverflow-(?:y-)?scroll\b/.test(c) && !/\boverscroll-(?:y-)?(?:contain|none)\b/.test(c)
      );
      assert.deepEqual(
        leaking,
        [],
        `these scroll containers chain their overscroll into the document, which drags the whole app up and exposes bare canvas underneath it:\n  ${leaking.join("\n  ")}`
      );
    });
  }

  test("the shell's <main> is the scroller this was actually reported against", () => {
    const shell = stripComments(read("src/components/app/AppShellClient.tsx"));
    const main = shell.match(/<main[\s\S]{0,400}?>/);
    assert.ok(main, "the shell's <main> landmark was not found");
    assert.ok(
      /\boverflow-y-auto\b/.test(main[0]),
      "<main> must still scroll - the fix for a bounce is never to take the scrolling away"
    );
    assert.ok(
      /\boverscroll-contain\b/.test(main[0]),
      "<main> scrolls on every screen in the app and is the only scroller a phone has outside a question; without overscroll-contain its leftover scroll drags the document"
    );
  });
});

describe("the shell stays pinned to the viewport that is actually visible", () => {
  // The classic wrong answer to a bounce is a fixed viewport height, which
  // breaks the moment a mobile browser hides its URL bar and 100vh stops
  // matching the screen. AppShellClient already argues this at length; this
  // pins it so a future edit cannot quietly undo it.
  const shell = stripComments(read("src/components/app/AppShellClient.tsx"));

  test("the shell root measures itself in dvh", () => {
    assert.ok(/\bh-dvh\b/.test(shell), "the shell must stay on dvh");
    assert.ok(!/\bh-screen\b/.test(shell), "h-screen is 100vh - it is taller than the screen while a URL bar is showing");
    assert.ok(!/100vh/.test(shell), "100vh is the same trap written out longhand");
  });

  test("the shell root still clips, so it can never grow the document itself", () => {
    const root = shell.match(/<div className="[^"]*h-dvh[^"]*"/);
    assert.ok(root, "the h-dvh shell root was not found");
    assert.ok(
      /\boverflow-hidden\b/.test(root[0]),
      "the shell is exactly one viewport tall and must clip, or its own children extend the document"
    );
  });
});
