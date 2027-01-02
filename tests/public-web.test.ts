import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// The public web surface: the 37 URLs in the sitemap that a visitor and Google
// see before anybody signs in. Every block below pins a defect that was
// measured on production (sattop.uz, commit 68332e0, 2026-09-06) rather than
// reasoned about, and each one was invisible to the person who built it
// because it is correct on the homepage and wrong on the other 31 pages.
//
// Source-text checks, comments stripped, for the same reason as
// tests/seo.test.ts and tests/a11y.test.ts: the runner uses
// --conditions=react-server, under which React has no createContext, and every
// module named here is either a client component or a page that pulls one in.
// So these assert facts about the source, not about a render.

const ROOT = path.resolve(__dirname, "..");
// CRLF on disk (git autocrlf on Windows) would otherwise defeat every regex
// below that spans a line break. The checks are about the source, not the
// checkout.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const OG_ASSET = "images: [SHARE_PICTURE]";

describe("UI-02: the header nav has to work off the homepage too", () => {
  const src = stripComments(read("src/components/landing/LandingNav.tsx"));

  test("every nav destination is root-relative, not a bare fragment", () => {
    // A bare "#features" resolves against the CURRENT path. On /sat-mavzulari
    // it means "the element with id=features on this page", which does not
    // exist, so all four links scrolled nowhere - and on a phone those four
    // are the entire menu. Footer.tsx has always used the "/#features" form.
    const hrefs = [...src.matchAll(/href="(#[^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual(hrefs, [], `bare fragment hrefs left in LandingNav: ${hrefs.join(", ")}`);
    // The four of the owner's January 2027 design: Features, Practice tests,
    // 30 days, Pricing (the courses and their prices).
    for (const anchor of ["features", "practice-tests", "climb", "courses"]) {
      assert.ok(
        src.includes(`href: "/#${anchor}"`),
        `LandingNav must link to /#${anchor}, root-relative`
      );
    }
  });
});

describe("UI-01: the bar wears the sky's colors only where the sky is behind it", () => {
  const src = stripComments(read("src/components/landing/LandingNav.tsx"));

  test("the sky's navy is conditional, never unconditional", () => {
    // Production once shipped the hero's colors on the bar of all 32 pages that
    // render it. Over the hero that is right; on the other 31 the bar stands on
    // the plain page, and a student with the other theme saw the wordmark and
    // all four links vanish into the background. The sky's navy would do the
    // same on a dark page, so each use of it hangs on "solid".
    const uses = [...src.matchAll(/["`]([^"`]*\b(?:text|bg)-sky-ink[^"`]*)["`]/g)];
    assert.ok(uses.length >= 3, "the bar no longer takes the sky's colors over the hero");
    for (const use of uses) {
      const before = src.slice(Math.max(0, use.index - 120), use.index);
      assert.match(before, /solid \?[^?]*:\s*$/, `"${use[1]}" is worn whatever is behind the bar`);
    }
    assert.doesNotMatch(src, /data-theme=/, "the bar forces a theme again");
  });

  test("whether a hero is behind the bar is decided from the route", () => {
    // Only "/" puts the mountain behind the bar. Deriving that here rather
    // than requiring a prop at each of the five call sites means a page added
    // later cannot forget it - which is exactly how the bug shipped.
    assert.match(src, /usePathname/);
    assert.match(src, /pathname === "\/"/);
  });

  test("off the hero the bar is solid at every scroll position", () => {
    // A transparent sticky bar with page content sliding under it is only
    // survivable because the sky is behind it. On the canvas it has to
    // be opaque from the first pixel, not from scrollY > 24.
    assert.match(src, /const solid = !onHero \|\| scrolled \|\| menuOpen/);
  });
});

describe("SEO-02 / UI-04: /courses is not an indexed dead end", () => {
  const layout = stripComments(read("src/app/courses/layout.tsx"));

  test("the signed-out branch renders the public header and footer", () => {
    assert.match(layout, /import \{ LandingNav \}/);
    assert.match(layout, /import \{ Footer \}/);
    // Both landmarks must sit in the branch that runs when userId is null.
    const signedOut = layout.slice(layout.indexOf("if (!userId)"));
    assert.ok(signedOut.length > 0, "the signed-out early return must still exist");
    assert.match(signedOut, /<LandingNav \/>/);
    assert.match(signedOut, /<Footer \/>/);
  });

  test("exactly one <main> per page, in both branches", () => {
    // The layout supplies the landmark signed out; AppShellClient supplies it
    // signed in. Two <main> elements is invalid HTML and hands a screen reader
    // two "main" landmarks to choose between.
    const opens = layout.match(/<main[\s>]/g) ?? [];
    assert.equal(opens.length, 1, "courses/layout.tsx must open exactly one <main>");
    for (const page of ["src/app/courses/page.tsx", "src/app/courses/[id]/page.tsx"]) {
      assert.equal(
        (stripComments(read(page)).match(/<main[\s>]/g) ?? []).length,
        0,
        `${page} must stay a <div> - the shell or the layout owns the <main>`
      );
    }
  });
});

describe("SEO-03: the /courses description claims only what the catalogue holds", () => {
  const src = stripComments(read("src/app/courses/page.tsx"));
  const descriptions = [...src.matchAll(/description:\s*\n?\s*"([^"]*)"/g)].map((m) => m[1]);

  test("both descriptions exist and neither promises an English course", () => {
    // Checked against the live catalogue 2026-09-06: one published course,
    // subject 'math'. The shipped text promised "Math and Reading & Writing".
    assert.ok(descriptions.length >= 2, "page and openGraph descriptions must both be set");
    for (const d of descriptions) {
      assert.doesNotMatch(d, /Reading & Writing|English/i, `unearned subject claim: ${d}`);
      // Every lesson in the catalogue is a recorded video. "Live" was the
      // second false clause, and it contradicted the page's own <p>.
      assert.doesNotMatch(d, /\bLive\b/i, `the courses are recorded, not live: ${d}`);
      // "a quiz after each chapter": course_quizzes is keyed on course_id, not
      // chapter_id - there is one quiz per course, whatever its chapter count.
      assert.doesNotMatch(d, /each chapter/i, `quizzes are per course, not per chapter: ${d}`);
    }
  });
});

describe("SEO-05: each legal page owns its share preview", () => {
  // All three inherited the root openGraph block wholesale, so a shared link
  // to /privacy previewed as the homepage - og:url included.
  for (const route of ["privacy", "terms", "dmca"]) {
    test(`/${route}`, () => {
      const src = stripComments(read(`src/app/${route}/page.tsx`));
      const og = src.match(/openGraph:\s*\{[\s\S]*?\n\s{2}\},/);
      assert.ok(og, `/${route} must declare its own openGraph block`);
      assert.ok(
        og[0].includes(`url: \`\${SITE_URL}/${route}\``),
        `/${route} og:url must point at itself`
      );
      assert.match(og[0], /title:/, `/${route} og:title must be its own`);
      assert.match(og[0], /description:/, `/${route} og:description must be its own`);
      // openGraph is not deep-merged: naming a block drops the root images.
      assert.ok(og[0].includes(OG_ASSET), `/${route} must repeat ${OG_ASSET}`);
      assert.match(src, new RegExp(`canonical: "/${route}"`));
    });
  }
});

describe("SEO-04 / A11Y-09: Uzbek text declares itself under a lang=en document", () => {
  test("the document language stays English", () => {
    // The chrome (header, footer, legal pages, the app itself) is English and
    // the Uzbek pages already wrap their content in lang="uz". Flipping the
    // document to "uz" would mislabel more text than it fixes.
    assert.match(stripComments(read("src/app/layout.tsx")), /<html\s+lang="en"/);
  });

  test("the 404 page marks its Uzbek half", () => {
    // The one page a student can land on without having chosen a language, and
    // the only bilingual page on the site: every Uzbek run needs lang="uz" or
    // a screen reader reads it with English rules.
    // The rendered component only. `metadata.title` is Uzbek too and there is
    // no per-title lang attribute in HTML - the <title> takes the document
    // language, and nothing here can change that.
    const whole = stripComments(read("src/app/not-found.tsx"));
    const src = whole.slice(whole.indexOf("export default function NotFound"));
    const uzbek = ["Sahifa topilmadi", "SAT mavzulari", "Havola eskirgan"];
    for (const phrase of uzbek) {
      const at = src.indexOf(phrase);
      assert.ok(at > -1, `${phrase} must still be on the 404 page`);
      const before = src.slice(Math.max(0, at - 220), at);
      assert.match(
        before,
        /lang="uz"/,
        `"${phrase}" is Uzbek and is not inside a lang="uz" element`
      );
    }
  });
});

describe("the running build says which commit it is", () => {
  // WHY THIS EXISTS. Netlify puts no build identifier in its response headers,
  // and the owner cannot read code - so after a push, nobody has a way to tell
  // whether the deploy landed, is still building, or was skipped. That gap has
  // already cost a day: production sat on an old build for hours because
  // deploys were being skipped for a billing reason, and nothing on the site
  // said so. The only external signal was guessing from changed asset hashes,
  // which proves that A build happened but never WHICH.
  const layout = stripComments(read("src/app/layout.tsx"));

  test("the commit is published as a plain meta tag", () => {
    assert.match(layout, /"sat-top-build": process\.env\.COMMIT_REF\?\.slice\(0, 7\) \?\? "dev"/);
  });

  test("it degrades to a readable value off Netlify", () => {
    // A missing COMMIT_REF must not render "undefined" into every page.
    assert.match(layout, /\?\? "dev"/);
  });

  test("it is a static string and sends nothing anywhere", () => {
    // CLAUDE.md: never add analytics, tracking or third-party scripts. This is
    // a value in the document head - no request, no script, no identifier
    // about the visitor.
    const block = layout.slice(layout.indexOf('"sat-top-build"') - 200, layout.indexOf('"sat-top-build"') + 200);
    assert.doesNotMatch(block, /fetch\(|<script|navigator\.|document\.cookie/);
  });
});
