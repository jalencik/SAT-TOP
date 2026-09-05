import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Regression tests for the practice surface and the two error frames. Each
// guards a specific thing that was wrong on 2026-09-05:
//
//   * the landing hero's `sizes` was in CSS pixels but written as if it were
//     device pixels, so DPR-2/3 phones fetched the full 83.5 KB source;
//   * reloading a FINISHED run's URL silently started a fresh, unfiltered,
//     untimed 25-question session nobody asked for;
//   * the navigator grid squeezed its buttons to ~41px at 320px wide;
//   * the filter screen's Start bar was pinned to an expanded sidebar;
//   * there was no not-found.tsx or global-error.tsx, so production 404s and
//     root-layout crashes showed Next's own frame.
//
// Page and component modules cannot be imported here - under the
// react-server condition React has no createContext and every one of these
// pulls in a client component - so the page-level facts are asserted from
// source text, comments stripped. See tests/seo.test.ts for the pattern.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("landing hero image sizes", () => {
  // Next's defaults, from node_modules/next/dist/shared/lib/image-config.js.
  // next.config.ts overrides neither list.
  const DEVICE_SIZES = [640, 750, 828, 1080, 1200, 1920, 2048, 3840];
  const IMAGE_SIZES = [16, 32, 48, 64, 96, 128, 256, 384];

  // The srcset Next emits for a `sizes` attribute, per getWidths() in
  // get-img-props.js: when `sizes` contains any vw value, the candidates are
  // every configured width at or above deviceSizes[0] x (smallest vw / 100).
  function srcsetWidths(sizes: string): number[] {
    const all = [...DEVICE_SIZES, ...IMAGE_SIZES].sort((a, b) => a - b);
    const percents = [...sizes.matchAll(/(^|\s)(1?\d?\d)vw/g)].map((m) => Number(m[2]));
    if (percents.length === 0) return all;
    const smallest = Math.min(...percents) / 100;
    return all.filter((w) => w >= DEVICE_SIZES[0] * smallest);
  }

  // What the browser picks: the smallest candidate whose width covers the
  // slot in DEVICE pixels, i.e. sizes (CSS px) x devicePixelRatio.
  function pick(widths: number[], slotCssPx: number, dpr: number): number {
    const need = slotCssPx * dpr;
    return widths.find((w) => w >= need) ?? widths[widths.length - 1];
  }

  const src = stripComments(read("src/components/landing/Hero.tsx"));
  const sizesMatch = src.match(/sizes="(\(max-width: 768px\) (\d+)px, 100vw)"/);

  test("keeps the two-slot shape: a fixed phone slot below 768px, 100vw above", () => {
    assert.ok(sizesMatch, "Hero.tsx must declare sizes=\"(max-width: 768px) <N>px, 100vw\"");
  });

  test("the phone slot never reaches past the 828w candidate at DPR 3", () => {
    assert.ok(sizesMatch);
    const phoneSlot = Number(sizesMatch[2]);
    const widths = srcsetWidths(sizesMatch[1]);
    assert.deepEqual(widths, DEVICE_SIZES, "100vw in sizes means the srcset is exactly deviceSizes");
    for (const viewport of [375, 414]) {
      for (const dpr of [1, 2, 3]) {
        const chosen = pick(widths, phoneSlot, dpr);
        assert.ok(
          chosen <= 828,
          `${viewport}px at DPR ${dpr}: sizes ${phoneSlot}px x ${dpr} = ${phoneSlot * dpr} selects ${chosen}w, must be <= 828w`
        );
      }
    }
  });

  test("the arithmetic that made 828px wrong: 828 CSS px at DPR 2 and 3 selects 1920w and 3840w", () => {
    const widths = srcsetWidths("(max-width: 768px) 828px, 100vw");
    assert.equal(pick(widths, 828, 2), 1920);
    assert.equal(pick(widths, 828, 3), 3840);
  });
});

describe("practice route: a finished or retired session id", () => {
  const src = stripComments(read("src/app/app/question-bank/[section]/practice/page.tsx"));

  test("redirects to the section's filter screen with a notice instead of drawing a new run", () => {
    assert.match(
      src,
      /if \(sid && !resumed\) \{\s*redirect\(`\/app\/question-bank\/\$\{section\}\?notice=finished`\);\s*\}/,
      "a sid that did not resolve must leave for the filter screen, not fall through to createPracticeSession"
    );
  });

  test("checks the sid before the fresh-start branch that creates a session", () => {
    const redirectAt = src.indexOf("?notice=finished");
    const createAt = src.indexOf("createPracticeSession(sec");
    assert.ok(redirectAt > 0 && createAt > 0);
    assert.ok(redirectAt < createAt, "the notice redirect must come before the session is created");
  });

  test("still resumes an active session by its id", () => {
    assert.match(src, /const resumed = sid \? await getResumableSession\(sid, sec\) : null;/);
  });
});

describe("filter screen (FilterTree)", () => {
  const src = read("src/components/practice/FilterTree.tsx");
  const code = stripComments(src);

  test("shows the finished-session notice when the URL carries ?notice=finished", () => {
    assert.match(code, /useSearchParams\(\)/);
    assert.match(code, /searchParams\.get\("notice"\) === "finished"/);
    assert.ok(
      src.includes("That session is finished - pick filters to start a new one."),
      "the notice text must match what the practice route's redirect promises"
    );
  });

  test("the Start bar tracks the collapsed sidebar, not only the expanded one", () => {
    // Sidebar.tsx is w-64 expanded and w-20 collapsed; the bar is position:
    // fixed, so it has to be told the offset. It is keyed off the sidebar's
    // own width class via an arbitrary variant, because Sidebar exposes no
    // attribute or CSS variable for the state.
    const bar = code.match(/className="fixed inset-x-0 bottom-14[^"]*"/)?.[0] ?? "";
    assert.ok(bar.includes("md:left-64"), "expanded offset must stay");
    assert.ok(bar.includes("md:[nav.w-20~div_&]:left-20"), "collapsed offset must follow nav.w-20");
  });
});

describe("question navigator grid at 320px", () => {
  const src = stripComments(read("src/components/practice/QuestionNavigator.tsx"));

  test("uses 5 columns by default, 6 from 360px, 8 from sm", () => {
    assert.match(src, /grid grid-cols-5 gap-2 min-\[360px\]:grid-cols-6 sm:grid-cols-8/);
  });

  test("the layout arithmetic keeps every box at or above 44px", () => {
    // The dialog is w-full max-w-lg with a 1px border each side and p-4, so
    // the grid's width is viewport - 2 - 32. gap-2 is 8px.
    const gridWidth = (viewport: number) => viewport - 2 - 32;
    const boxWidth = (viewport: number, cols: number) => (gridWidth(viewport) - (cols - 1) * 8) / cols;
    assert.ok(boxWidth(320, 5) >= 44, `5 cols at 320px: ${boxWidth(320, 5)}px`);
    assert.ok(boxWidth(320, 6) < 44, `6 cols at 320px would be ${boxWidth(320, 6)}px - the bug`);
    assert.ok(boxWidth(360, 6) >= 44, `6 cols at 360px: ${boxWidth(360, 6)}px`);
    assert.ok(boxWidth(375, 6) >= 44, `6 cols at 375px: ${boxWidth(375, 6)}px`);
    // sm is 640px; max-w-lg (512px) is the binding width from there on.
    assert.ok(boxWidth(512, 8) >= 44, `8 cols at max-w-lg: ${boxWidth(512, 8)}px`);
  });
});

describe("error frames", () => {
  test("not-found.tsx exists, is a server component, has one h1 and three 44px links", () => {
    assert.ok(existsSync(path.join(ROOT, "src/app/not-found.tsx")));
    const src = stripComments(read("src/app/not-found.tsx"));
    assert.doesNotMatch(src, /"use client"/);
    assert.equal((src.match(/<h1[\s>]/g) ?? []).length, 1);
    for (const href of ['href="/"', 'href="/sat-mavzulari"', 'href="/sign-in"']) {
      const link = src.slice(src.indexOf(href), src.indexOf(">", src.indexOf(href)));
      assert.ok(link.length > 0, `${href} must be present`);
      assert.ok(link.includes("min-h-11"), `${href} must be a 44px target`);
    }
    // Tokens, not raw hex: this file renders inside the root layout, so
    // globals.css is loaded and there is no excuse.
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,6}\b/);
  });

  test("global-error.tsx is a client component that owns html and body and offers reset", () => {
    assert.ok(existsSync(path.join(ROOT, "src/app/global-error.tsx")));
    const src = read("src/app/global-error.tsx");
    assert.ok(src.trimStart().startsWith('"use client"'));
    const code = stripComments(src);
    assert.match(code, /<html lang="en"/);
    assert.match(code, /<body/);
    assert.match(code, /onClick=\{reset\}/);
    assert.match(code, /min-height:\s*44px/);
    assert.match(code, /href="\/"/);
    // It cannot use Tailwind classes - globals.css is not loaded when the
    // root layout has failed - so the palette is inlined from CLAUDE.md.
    assert.match(code, /#0A0C10/i);
    assert.match(code, /#2450C7/i);
  });
});
