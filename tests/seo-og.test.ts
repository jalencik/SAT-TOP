import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// Open Graph regressions, measured on production 2026-09-05: 32 of the 37
// sitemap URLs shipped no og:image at all. The cause is a Next behaviour that
// reads like a bug and is not one - `openGraph` is NOT deep-merged between a
// layout and a page. A page that sets its own openGraph title/url replaces the
// root block wholesale, images included. So every page-level openGraph block
// must carry the images entry itself, referencing the one asset the root
// layout already uses.
//
// The course detail page is the second regression: it had no metadata of its
// own, so the only sitemap-listed course served the homepage title, the root
// description and og:url=https://sattop.uz.
//
// Source-text checks, comments stripped, for the same reason as seo.test.ts:
// the page modules pull in client components and cannot be imported under the
// react-server condition the runner uses.

const ROOT = path.resolve(__dirname, "..");
// Line endings are normalised because this checkout is CRLF on disk (git's
// autocrlf on Windows), and a `\n` in a regex below would otherwise never
// meet a `},\r\n`. The checks are about the source, not the checkout.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const OG_ASSET = "/hero-summit.webp";

describe("root layout", () => {
  test("defines the one og:image asset every page block must repeat", () => {
    const src = stripComments(read("src/app/layout.tsx"));
    const og = src.match(/openGraph:\s*\{[\s\S]*?images:\s*\[[\s\S]*?\]/);
    assert.ok(og, "root openGraph must declare images");
    assert.ok(og[0].includes(`url: "${OG_ASSET}"`), `root og:image must be ${OG_ASSET}`);
  });
});

describe("every page-level openGraph block carries images", () => {
  const pages = [
    "src/app/courses/page.tsx",
    "src/app/courses/[id]/page.tsx",
    "src/app/sat-mavzulari/page.tsx",
    "src/app/sat-mavzulari/[slug]/page.tsx",
    "src/app/sat-imtihon-sanalari/page.tsx",
  ];
  for (const file of pages) {
    test(file, () => {
      const src = stripComments(read(file));
      // Every openGraph block in the file, not just the first - a page that
      // returns different blocks on different branches must cover each.
      const blocks = src.match(/openGraph:\s*\{[\s\S]*?\n\s*\},?\n/g) ?? [];
      assert.ok(blocks.length > 0, `${file} must declare a page-level openGraph block`);
      for (const block of blocks) {
        assert.match(block, /images:\s*\[/, `${file}: openGraph block has no images entry\n${block}`);
        assert.ok(block.includes(OG_ASSET), `${file}: og:image must reference ${OG_ASSET}, the root asset`);
      }
    });
  }
});

describe("course detail page metadata", () => {
  const src = stripComments(read("src/app/courses/[id]/page.tsx"));
  test("exports generateMetadata", () => {
    assert.match(src, /export async function generateMetadata/);
  });
  test("canonicalises to its own /courses/<id> path", () => {
    assert.match(src, /canonical:\s*`\/courses\/\$\{course\.id\}`/);
  });
  test("og:url is the course's own absolute URL, not the homepage", () => {
    assert.match(src, /url:\s*`https:\/\/sattop\.uz\/courses\/\$\{course\.id\}`/);
  });
  test("titles the page with the course title", () => {
    assert.match(src, /title:\s*course\.title/);
  });
  test("returns nothing for a draft so notFound() owns that case", () => {
    assert.match(src, /course\.status === "draft"\) return \{\}/);
  });
});

describe("topic page titles and descriptions", () => {
  const src = stripComments(read("src/app/sat-mavzulari/[slug]/page.tsx"));
  test("unknown slugs are a real 404, not a streamed one (dynamicParams = false)", () => {
    assert.match(src, /export const dynamicParams = false/);
  });
  test("drops the College Board label from the <title> when it is longer than 45 characters", () => {
    assert.match(src, /skill\.length > 45/);
  });
  test("caps the description at 160 characters", () => {
    assert.match(src, /DESCRIPTION_MAX = 160/);
  });
  test("the two English labels inside the lang=\"uz\" block declare lang=\"en\"", () => {
    assert.match(src, /<span lang="en" className="text-text-3">\{topic\.domain\}<\/span>/);
    assert.match(src, /<span lang="en">\s*\{topic\.section === "math" \? "Math" : "Reading and Writing"\}/);
  });
});

// THE BROWSER TAB IS THE MOST-SEEN BRAND SURFACE THERE IS.
//
// It carried create-next-app's white triangle in a black circle from the
// initial commit until 2026-09-07 - the stock scaffold favicon, wired to the
// icon, the shortcut AND the apple slot at once. It survived a whole commit
// spent unifying the two in-app mountains ("two marks is not a brand"),
// because a filled triangle reads as vaguely mountain-ish at 16px and nobody
// looked closely.
//
// An explicit `icons` entry in metadata OVERRIDES Next's src/app/icon.svg file
// convention, so naming the wrong file there is exactly how this persisted.
describe("the tab icon is the SAT TOP mountain, not the scaffold", () => {
  const layout = readFileSync(path.join(ROOT, "src/app/layout.tsx"), "utf8");

  test("no icon slot points at the stock favicon alone", () => {
    assert.doesNotMatch(
      layout,
      /icon: "\/favicon\.ico", shortcut: "\/favicon\.ico", apple: "\/favicon\.ico"/,
      "all three icon slots point at one ICO again",
    );
    assert.match(layout, /url: "\/icon\.svg"/, "the SVG mark is not wired up");
    assert.match(layout, /apple: "\/apple-icon\.png"/, "Apple ignores ICO and SVG; it needs a PNG");
  });

  test("the icon draws the same path as MountainMark", () => {
    // One mark, not three. If the mark is ever redrawn, this fails and the
    // icon has to be redrawn with it - which is the point.
    const mark = readFileSync(path.join(ROOT, "src/components/landing/MountainMark.tsx"), "utf8");
    const icon = readFileSync(path.join(ROOT, "src/app/icon.svg"), "utf8");
    const d = mark.match(/d="([^"]+)"/)?.[1];
    assert.ok(d, "MountainMark has no path");
    assert.ok(icon.includes(d!), "the tab icon is not the same silhouette as the nav mark");
  });

  test("the favicon is a real multi-frame ICO of that mark, not the scaffold", () => {
    const ico = readFileSync(path.join(ROOT, "src/app/favicon.ico"));
    assert.equal(ico.readUInt16LE(0), 0, "not an ICO");
    assert.equal(ico.readUInt16LE(2), 1, "not an icon-type ICO");
    const frames = ico.readUInt16LE(4);
    assert.ok(frames >= 3, `expected at least 3 sizes, found ${frames}`);
    // The scaffold file is ~25KB with a 256px frame; ours is a few KB.
    assert.ok(ico.length < 12_000, "suspiciously large - is this the scaffold file again?");
  });

  test("the create-next-app leftovers are gone from public/", () => {
    const dead = ["next.svg", "vercel.svg", "file.svg", "globe.svg", "window.svg"];
    const present = readdirSync(path.join(ROOT, "public"));
    for (const f of dead) {
      assert.ok(!present.includes(f), `public/${f} is scaffold litter served on the live domain`);
    }
  });
});

// THE BUILD STAMP HAS TO ANSWER ON EVERY PAGE, NOT ONLY PRERENDERED ONES.
//
// layout.tsx stamps process.env.COMMIT_REF into a meta tag so the owner can
// tell whether a push actually deployed - it is the only such signal, and
// Netlify puts no build identifier in its response headers.
//
// COMMIT_REF is a BUILD-time variable. Nothing sets it in the deployed
// function's runtime environment, so a prerendered page baked the real SHA in
// while every dynamically rendered page evaluated the same expression at
// REQUEST time, found nothing, and fell back to "dev". Measured on production,
// all on one deploy: /terms and /privacy carried 95bbf09; /, /sign-in and
// /courses carried "dev".
//
// That inverts the runbook - the pages checked first are the ones that cannot
// answer. Next's `env` key is a build-time substitution, so the value is
// compiled into the bundle and travels with the code.
describe("the deploy marker survives dynamic rendering", () => {
  test("COMMIT_REF is baked in at build time, not read at request time", () => {
    const config = readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
    assert.match(
      config,
      /env:\s*\{[^}]*COMMIT_REF:/,
      "without next.config's env substitution, every dynamic page reports 'dev'",
    );
  });

  test("the layout still stamps it, and still has a fallback", () => {
    const layout = readFileSync(path.join(ROOT, "src/app/layout.tsx"), "utf8");
    assert.match(layout, /"sat-top-build": process\.env\.COMMIT_REF\?\.slice\(0, 7\) \?\? "dev"/);
  });
});
