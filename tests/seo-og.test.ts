import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
