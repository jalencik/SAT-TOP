import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SITE_URL } from "@/lib/site-url";

// Regression tests for the search surface. Two of these guard real bugs that
// shipped to production:
//
//   * `alternates: { canonical: "/" }` on the ROOT LAYOUT. Next inherits an
//     alternates value literally, so every sub-page told Google "the canonical
//     version of me is the homepage" - a request to de-index /courses, the
//     dates page and every topic page. Removed 2026-09-04.
//   * /sitemap.xml and /robots.txt returned 404 until 2026-09-03.

// The sitemap reads the course catalogue; without a database it must degrade
// to the static URLs, never throw and never emit a non-production host. Unset
// the env so the test is deterministic wherever it runs.
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("root layout", () => {
  test("declares metadataBase so share images resolve to satop.uz, not localhost", () => {
    assert.match(stripComments(read("src/app/layout.tsx")), /metadataBase:\s*new URL\(SITE_URL\)/);
    assert.equal(SITE_URL, "https://satop.uz");
  });

  test("declares NO sitewide canonical (the inherited-canonical P0)", () => {
    // The file's own comment quotes the bad line as a warning, so comments
    // are stripped before looking.
    assert.doesNotMatch(stripComments(read("src/app/layout.tsx")), /alternates\s*:/);
  });
});

describe("public pages canonicalise to themselves", () => {
  // Source-text checks, comments stripped. The page modules themselves cannot
  // be imported here: under the react-server condition React has no
  // createContext, and every public page pulls in a client component.
  const cases: [string, string][] = [
    ["src/app/uz/page.tsx", "/uz"],
    ["src/app/courses/page.tsx", "/courses"],
    ["src/app/sat-imtihon-sanalari/page.tsx", "/sat-imtihon-sanalari"],
    ["src/app/sat-mavzulari/page.tsx", "/sat-mavzulari"],
    ["src/app/privacy/page.tsx", "/privacy"],
    ["src/app/terms/page.tsx", "/terms"],
    ["src/app/dmca/page.tsx", "/dmca"],
  ];
  for (const [file, expected] of cases) {
    test(expected, () => {
      const src = stripComments(read(file));
      assert.ok(src.includes(`canonical: "${expected}"`), `${file} must self-canonicalise to ${expected}`);
    });
  }

  test("topic pages compute a per-slug canonical", () => {
    assert.match(read("src/app/sat-mavzulari/[slug]/page.tsx"), /canonical:\s*`\/sat-mavzulari\/\$\{topic\.slug\}`/);
  });
});

describe("auth pages are noindex", () => {
  for (const file of ["src/app/sign-in/[[...sign-in]]/page.tsx", "src/app/sign-up/[[...sign-up]]/page.tsx"]) {
    test(file, () => {
      assert.match(stripComments(read(file)), /robots:\s*\{\s*index:\s*false/);
    });
  }
});

describe("robots.txt", () => {
  test("disallows the private app and nothing public, and points at the sitemap", async () => {
    const { default: robots } = await import("@/app/robots");
    const r = robots();
    assert.equal(r.sitemap, "https://satop.uz/sitemap.xml");
    assert.equal(r.host, "https://satop.uz");
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    const disallow = rules.flatMap((x) => (Array.isArray(x.disallow) ? x.disallow : [x.disallow])).filter(Boolean);
    assert.ok(disallow.includes("/app"), "must disallow /app");
    for (const d of disallow) assert.ok(!["/", "/uz", "/courses", "/sat-mavzulari", "/sat-imtihon-sanalari"].includes(d as string), `must not disallow ${d}`);
  });
});

describe("sitemap.xml", () => {
  test("without a database still lists every static and topic URL on the production host", async () => {
    const { default: sitemap } = await import("@/app/sitemap");
    const { TOPIC_CONTENT } = await import("@/lib/sat-topics-content");
    // The degradation path logs the failure by design; keep the test output clean.
    const originalError = console.error;
    console.error = () => {};
    let entries: Awaited<ReturnType<typeof sitemap>>;
    try {
      entries = await sitemap();
    } finally {
      console.error = originalError;
    }
    const urls = entries.map((e) => e.url);

    for (const u of urls) {
      assert.match(u, /^https:\/\/satop\.uz\//, u);
      assert.doesNotMatch(u, /localhost|netlify\.app/, u);
      assert.doesNotMatch(u, /^https:\/\/satop\.uz\/app(\/|$)/, `private URL in sitemap: ${u}`);
      assert.doesNotMatch(u, /sign-in|sign-up/, `auth URL in sitemap: ${u}`);
    }
    for (const must of ["/", "/uz", "/courses", "/sat-imtihon-sanalari", "/sat-mavzulari", "/privacy", "/terms", "/dmca"]) {
      assert.ok(urls.includes(`https://satop.uz${must}`), `missing ${must}`);
    }
    for (const t of TOPIC_CONTENT) {
      assert.ok(urls.includes(`https://satop.uz/sat-mavzulari/${t.slug}`), `missing topic ${t.slug}`);
    }
    assert.equal(new Set(urls).size, urls.length, "duplicate URL");
    assert.equal(urls.length, 8 + TOPIC_CONTENT.length);
  });
});
