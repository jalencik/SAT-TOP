import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// THE CONTAINMENT GUARDRAIL FOR THE QUESTION BANK.
//
// docs/licensing/rights-matrix.md sets out the position in full. The short
// version: the 3,287 questions and their 3,287 rationales carry College Board
// Question Bank field names (uId, pPcc "SAT#H", skill_cd, ibn), no written
// permission covering PUBLIC DISPLAY has ever been produced, and three
// mutually inconsistent origin stories are on record. The product's answer is
// containment - every question is served only to a signed-in student, one at a
// time - and containment is a property of the code, so it is testable.
//
// This file is the test. It fails if a change makes question or rationale text
// reachable from a page that does not require signing in. That is deliberately
// a stronger rule than "do not paste question text into a public page": it
// catches the realistic version, which is a public page importing a helper
// that grows a text-returning branch six months later.
//
// The public pages MAY count questions. A count is a fact about the corpus,
// not the expression in it, and /sat-mavzulari is built on exactly that
// distinction - 29 skills, "590 ta savol" - which is why the rule below bans
// the text columns rather than the table.

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const read = (p: string) => readFileSync(p, "utf8");
const rel = (f: string) => path.relative(ROOT, f).replace(/\\/g, "/");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(full)) out.push(full);
  }
  return out;
}

const ALL = walk(SRC);

// Everything under src/app/app is behind the Clerk gate in src/proxy.ts.
// Everything else answers to anyone holding the URL.
const isSignedInArea = (f: string) => f.includes(path.join("src", "app", "app") + path.sep);

const PUBLIC_ENTRYPOINTS = ALL.filter(
  (f) =>
    /[\\/](page|layout|route|sitemap|robots|opengraph-image)\.tsx?$/.test(f) &&
    !isSignedInArea(f)
);

// Resolve an import specifier to a file inside src/, or null for anything
// external (next/link, react, @clerk/...) or unresolvable.
function resolve(spec: string, fromFile: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  const candidates = [
    base + ".ts",
    base + ".tsx",
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  for (const cand of candidates) if (existsSync(cand)) return cand;
  return null;
}

function importsOf(file: string): string[] {
  const src = read(file);
  const specs: string[] = [];
  // static imports, `export ... from`, and dynamic import()
  for (const m of src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) specs.push(m[1]);
  return specs.map((s) => resolve(s, file)).filter((f): f is string => f !== null);
}

function closure(entrypoints: string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...entrypoints];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const dep of importsOf(file)) if (!seen.has(dep)) queue.push(dep);
  }
  return seen;
}

const PUBLIC_CLOSURE = closure(PUBLIC_ENTRYPOINTS);

// The columns holding the copyrighted expression itself, as opposed to facts
// about it (id, skill, difficulty, section, counts).
const TEXT_COLUMNS = /stem_html|rationale_html|stimulus_html|choices_html/;

describe("no page reachable without signing in can reach question text", () => {
  test("the sweep actually found the public pages", () => {
    // A resolver bug returning nothing would make every test below pass
    // vacuously, which is the failure mode worth guarding hardest.
    assert.ok(
      PUBLIC_ENTRYPOINTS.length >= 10,
      `expected the public routes to be found, got ${PUBLIC_ENTRYPOINTS.length}`
    );
    assert.ok(PUBLIC_CLOSURE.size > PUBLIC_ENTRYPOINTS.length, "the import walk resolved nothing");
    const names = PUBLIC_ENTRYPOINTS.map(rel);
    assert.ok(names.some((n) => n.includes("sat-mavzulari")), "the topic pages must be in the sweep");
    assert.ok(names.includes("src/app/page.tsx"), "the homepage must be in the sweep");
  });

  test("no module in the public import closure selects a question text column", () => {
    const offenders = [...PUBLIC_CLOSURE].filter((f) => TEXT_COLUMNS.test(read(f))).map(rel);
    assert.deepEqual(
      offenders,
      [],
      `reachable from a public page AND reading question text:\n  ${offenders.join("\n  ")}\n` +
        "A public page may COUNT questions; it may not render their text. See docs/licensing/rights-matrix.md."
    );
  });

  test("the modules that DO read question text are only reachable behind the gate", () => {
    // The other half of the same claim: proves the rule above is not passing
    // merely because nothing anywhere reads question text.
    const readers = ALL.filter((f) => TEXT_COLUMNS.test(read(f)));
    assert.ok(readers.length > 0, "expected the practice engine to read question text");
    for (const r of readers) {
      assert.ok(!PUBLIC_CLOSURE.has(r), `${rel(r)} leaked into a public page`);
    }
  });
});

describe("the containment posture itself", () => {
  test("there is no HTTP route handler anywhere", () => {
    // A route handler is not covered by a page's auth check and is the one
    // shape that could serve the bank in bulk. There have never been any.
    const handlers = ALL.filter((f) => /[\\/]route\.tsx?$/.test(f)).map(rel);
    assert.deepEqual(handlers, [], "a route handler bypasses the page gate - see docs/licensing/content-policy.md");
  });

  test("the middleware gates the whole signed-in area", () => {
    const proxy = read(path.join(SRC, "proxy.ts"));
    assert.match(proxy, /createRouteMatcher/);
    assert.match(proxy, /\/app/, "the /app tree must be matched as protected");
    assert.match(proxy, /redirectToSignIn|auth\(\)\.protect|auth\.protect/);
  });

  test("robots.txt keeps crawlers out of the signed-in area", () => {
    const robots = read(path.join(SRC, "app", "robots.ts"));
    assert.match(robots, /disallow/i);
    assert.match(
      robots,
      /["']\/app/,
      "/app must be disallowed - an indexed question page is the exact failure this prevents"
    );
  });

  test("the DMCA page is a process, never a claim of licence", () => {
    const dmca = read(path.join(SRC, "app", "dmca", "page.tsx"));
    // It must give a rights-holder a real, reachable route to complain.
    assert.match(dmca, /copyrightsattop\.uz@gmail\.com/, "the owner's designated inbox must be on the page");
    // And it must not be readable as permission for anything.
    assert.doesNotMatch(
      dmca,
      /we are licensed|licensed by College Board|with permission from College Board/i,
      "the DMCA page must not claim a licence the rights matrix says does not exist"
    );
  });

  test("the licensing documents exist and are not empty stubs", () => {
    for (const doc of ["rights-matrix.md", "copyright-risk-register.md", "content-policy.md"]) {
      const p = path.join(ROOT, "docs", "licensing", doc);
      assert.ok(existsSync(p), `docs/licensing/${doc} is missing`);
      assert.ok(read(p).length > 2000, `docs/licensing/${doc} looks like a stub`);
    }
  });
});

// THE PRIVACY PAGE HAS TO NAME EVERY THIRD PARTY THE CODE ACTUALLY CONTACTS.
//
// It listed five processors - Clerk, Supabase, Netlify, Groq, Resend - and then
// said "We share your data with no one else." That sentence was not true. The
// code also reaches, and sends something to:
//
//   en.wiktionary.org        the word a student types (added 2026-09-07)
//   api.dictionaryapi.dev    the same word, on the fallback path
//   api.datamuse.com         the same word, for "did you mean"
//   www.desmos.com           loads a script INTO THE BROWSER, so Desmos sees
//                            the student's IP - only when the calculator opens
//   www.youtube-nocookie.com an embedded course video, so YouTube sees the IP
//                            when the student plays one
//
// This is a page for 13-18 year olds written against Uzbekistan's personal
// data law. "No one else" is the kind of claim that has to be true or absent.
//
// The test enumerates outbound hosts from the source rather than from a list
// someone remembered to update, so adding a sixth service fails here.
describe("the privacy page names every third party the code contacts", () => {
  const privacy = read("src/app/privacy/page.tsx");

  // Hosts the app FETCHES FROM or EMBEDS. Deliberately excludes outbound links
  // a student chooses to click (t.me, instagram.com) - following a link is the
  // student navigating away, not us sharing anything.
  const CONTACTED: { host: RegExp; namedAs: RegExp; why: string }[] = [
    { host: /api\.groq\.com/, namedAs: /Groq/, why: "AI explanations" },
    { host: /api\.resend\.com/, namedAs: /Resend/, why: "bug report email" },
    { host: /en\.wiktionary\.org/, namedAs: /Wiktionary|Wikimedia/, why: "dictionary lookups" },
    { host: /api\.dictionaryapi\.dev/, namedAs: /Free Dictionary|dictionaryapi/, why: "dictionary fallback" },
    { host: /api\.datamuse\.com/, namedAs: /Datamuse/, why: "did-you-mean suggestions" },
    { host: /www\.desmos\.com/, namedAs: /Desmos/, why: "the exam calculator, loaded in the browser" },
    { host: /youtube-nocookie\.com/, namedAs: /YouTube/, why: "embedded course videos" },
  ];

  const sources = [
    "src/lib/groq.ts", "src/lib/email.ts", "src/lib/dictionary.ts", "src/lib/datamuse.ts",
    "src/components/practice/DesmosCalculator.tsx", "src/lib/course-embed.ts",
  ].map((f) => read(f)).join("\n");

  for (const { host, namedAs, why } of CONTACTED) {
    test(`${host.source} is contacted, so it is named (${why})`, () => {
      assert.match(sources, host, "this host is no longer contacted - remove it from this list");
      assert.match(
        privacy,
        namedAs,
        `the code contacts ${host.source} for ${why}, and the privacy page does not name it`,
      );
    });
  }

  test("no unqualified 'we share with no one else' claim", () => {
    // The claim may stand only when scoped to "apart from the processors
    // above". Unqualified, it is false the moment a word leaves for Wiktionary.
    // Whitespace-normalised: JSX wraps this sentence across lines, so a
    // line-sensitive regex passes vacuously the moment the text reflows -
    // which is exactly how the first version of this test missed a mutation.
    const flat = privacy.replace(/\s+/g, " ");
    const bare = /share your data with no one else/;
    assert.ok(bare.test(flat), "the sentence this guards has been reworded - re-point the test");
    const i = flat.search(bare);
    assert.match(
      flat.slice(Math.max(0, i - 120), i),
      /Apart from|Other than|Besides/,
      "this claim must be scoped to the processors listed above it, or it is false",
    );
  });

  test("the where-it-is-stored list matches the processor list", () => {
    // Section 5 named the same five and would otherwise drift from section 4.
    assert.doesNotMatch(
      privacy,
      /All of them — Clerk, Supabase, Netlify, Groq and\s*\n?\s*Resend — operate outside Uzbekistan/,
      "section 5 still enumerates only the original five processors",
    );
  });
});
