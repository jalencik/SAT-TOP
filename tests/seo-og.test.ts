import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { SHARE_PICTURE } from "@/lib/site-url";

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

const OG_ASSET = "images: [SHARE_PICTURE]";

describe("root layout", () => {
  test("defines the one og:image asset every page block must repeat", () => {
    const src = stripComments(read("src/app/layout.tsx"));
    const og = src.match(/openGraph:\s*\{[\s\S]*?images:\s*\[[\s\S]*?\]/);
    assert.ok(og, "root openGraph must declare images");
    assert.ok(og[0].includes(OG_ASSET), "root og:image must be SHARE_PICTURE");
    assert.match(src, /twitter:\s*\{[\s\S]*?images: \[SHARE_PICTURE\]/, "the X card shows another picture");
  });

  test("the picture is there, and is what its size says", () => {
    // Telegram lays the card out from these two numbers before it has the file.
    const file = readFileSync(path.join(process.cwd(), "public", SHARE_PICTURE.url));
    assert.equal(file.readUInt16BE(0), 0xffd8, "not a JPEG, the one kind every messenger can show");
    // A JPEG is a row of blocks; the one that starts with FFC0 or FFC2 has the size.
    let at = 2;
    while (![0xffc0, 0xffc2].includes(file.readUInt16BE(at))) at += 2 + file.readUInt16BE(at + 2);
    assert.deepEqual([file.readUInt16BE(at + 7), file.readUInt16BE(at + 5)], [SHARE_PICTURE.width, SHARE_PICTURE.height]);
    assert.ok(file.length < 300_000, `${file.length} bytes is too heavy for a preview`);
  });
});

describe("the title in the browser tab", () => {
  test("no page writes the site's name after its own title, because the layout does", () => {
    const files = readdirSync(path.join(ROOT, "src/app"), { recursive: true })
      .map(String)
      .filter((file) => /(?:page|not-found)\.tsx$/.test(file));
    assert.ok(files.length > 40, `only ${files.length} pages were found`);
    const twice = files.filter((file) => {
      // The card of a shared link has a title of its own, and the layout adds
      // nothing to that one. So the name belongs there, and only there.
      const own = stripComments(read(path.join("src/app", file))).replace(/(?:openGraph|twitter):\s*\{[\s\S]*?\n\s*\},?\n/g, "");
      return /title:\s*["'`][^"'`\n]*· SAT TOP["'`]/.test(own);
    });
    assert.deepEqual(twice, [], "the tab says SAT TOP twice");
  });

  test("an address inside the app that does not exist keeps the menu", () => {
    // Without this page Next answers with the public 404, which has no menu.
    const page = stripComments(read("src/app/app/[...missing]/page.tsx"));
    assert.match(page, /export default function \w+\(\) \{\n {2}notFound\(\);\n\}/);
    assert.match(page, /import \{ notFound \} from "next\/navigation"/);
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
        assert.ok(block.includes(OG_ASSET), `${file}: og:image must be SHARE_PICTURE, the root asset`);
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
    assert.match(src, /url:\s*`\$\{SITE_URL\}\/courses\/\$\{course\.id\}`/);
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
  test("College Board's English names on the Uzbek page declare lang=\"en\"", () => {
    assert.match(src, /<main lang="uz"/);
    // Each name stands in an element of its own that says it is English.
    for (const name of ["topic.skill", "SECTION_LABEL[topic.section]", "topic.domain"]) {
      const uses = [...src.matchAll(new RegExp(`\\{${name.replace(/[.[\]]/g, "\\$&")}\\}`, "g"))];
      assert.ok(uses.length > 0, `${name} is not on the page`);
      for (const use of uses) {
        const opening = src.slice(0, use.index).match(/<(?:p|span|h[1-6])\b[^>]*>(?=[^<]*$)/);
        assert.match(opening?.[0] ?? "", /lang="en"/, `${name} is read out as Uzbek`);
      }
    }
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

  test("the icon draws the same silhouette as MountainMark", () => {
    // One mark, not three. Compared as a SHAPE, not as a string: the icon is
    // that polygon scaled 2.4x and centred on a 64px square so it survives
    // Google's circular crop, so its numbers differ from the nav mark's
    // 24-unit path by design. Normalising each to its own bounding box is what
    // makes "the same silhouette" checkable - and it still fails the instant
    // somebody redraws one of them without the other.
    const mark = readFileSync(path.join(ROOT, "src/components/landing/MountainMark.tsx"), "utf8");
    const icon = readFileSync(path.join(ROOT, "public/icon.svg"), "utf8");

    // Enough of an SVG path parser for these two: absolute moves and lines,
    // one relative line, and the implicit linetos that follow a command.
    const parse = (d: string): [number, number][] => {
      const toks = d.match(/[MmLlZz]|-?\d*\.?\d+/g) ?? [];
      const pts: [number, number][] = [];
      let cmd = "L";
      let i = 0;
      let cx = 0;
      let cy = 0;
      while (i < toks.length) {
        if (/[MmLlZz]/.test(toks[i])) {
          cmd = toks[i];
          i += 1;
          continue;
        }
        const x = Number(toks[i]);
        const y = Number(toks[i + 1]);
        i += 2;
        if (cmd === "l" || cmd === "m") {
          cx += x;
          cy += y;
        } else {
          cx = x;
          cy = y;
        }
        pts.push([cx, cy]);
        if (cmd === "M") cmd = "L";
        if (cmd === "m") cmd = "l";
      }
      return pts;
    };

    // Each shape scaled into its own unit box, so position and size drop out
    // and only the silhouette is left.
    const normalise = (pts: [number, number][]): [number, number][] => {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY);
      return pts.map(([x, y]) => [(x - minX) / span, (y - minY) / span]);
    };

    const markPath = mark.match(/d="([^"]+)"/)?.[1];
    const iconPath = icon.match(/d="([^"]+)"/)?.[1];
    assert.ok(markPath, "MountainMark has no path");
    assert.ok(iconPath, "the generated icon has no path");

    const a = normalise(parse(markPath!));
    const b = normalise(parse(iconPath!));
    assert.equal(a.length, b.length, "the two marks do not even have the same number of corners");
    for (let i = 0; i < a.length; i++) {
      assert.ok(
        Math.abs(a[i][0] - b[i][0]) < 0.01 && Math.abs(a[i][1] - b[i][1]) < 0.01,
        `corner ${i} differs: nav mark ${JSON.stringify(a[i])} vs tab icon ${JSON.stringify(b[i])} ` +
          "- the tab icon is no longer the same silhouette as the nav mark"
      );
    }
  });

  test("the icon is SOLID, not an outline that vanishes at 16px", () => {
    // It was a 2.1-unit stroke on a 20-unit viewBox, which lands near one
    // physical pixel in a tab strip and read as a wireframe scribble inside
    // Google's circular crop. The owner: "there is no picture in that circle".
    const icon = readFileSync(path.join(ROOT, "public/icon.svg"), "utf8");
    assert.match(icon, /fill="#FFC53D"/, "the mark must be filled, not stroked");
    assert.doesNotMatch(icon, /stroke-width/, "a stroked mark disappears at favicon sizes");
    assert.match(icon, /fill="#0A0C10"/, "the black field must fill the circle Google crops to");
  });

  test("the favicon is a real multi-frame ICO of that mark, not the scaffold", () => {
    const ico = readFileSync(path.join(ROOT, "public/favicon.ico"));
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
