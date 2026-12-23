import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { SITE_URL } from "@/lib/site-url";
import { lookupWiktionary } from "@/lib/dictionary";
import { TOPIC_CONTENT } from "@/lib/sat-topics-content";

// THE SITE HAS TO SAY WHERE IT REALLY LIVES.
//
// The domain moved from sattop.uz to satop.uz and the code stayed behind.
// Checked 2026-12-22: sattop.uz answered 404, and on the live site every
// canonical link, every share preview, robots.txt and all 38 addresses in the
// sitemap still named it - so search engines were being told that the real
// site was one that does not exist. Two quieter copies had gone stale the same
// way: the security policy allowed Clerk's old host, and the rules that fold
// the *.netlify.app duplicates into the site named a project that was gone.
//
// So these read the address out of what the code PRODUCES - the metadata a page
// hands to Next, the robots and sitemap files, the headers, the email - and not
// out of how the source happens to spell it.

const ROOT = path.resolve(__dirname, "..");
// core.autocrlf=true: normalise line endings before any multi-line pattern.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(path.join(ROOT, dir))) {
    const p = `${dir}/${entry}`;
    if (statSync(path.join(ROOT, p)).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const SOURCE = walk("src");

// ---------------------------------------------------------------------------
// The old address, and the one place the new one is written

const OLD = /sattop\.uz/i;
// A real mailbox that happens to contain the old spelling. It is where
// copyright notices arrive, and it must never be "corrected".
const MAILBOX = "copyrightsattop.uz@gmail.com";

// A file with its comments gone and every string kept. The compiler does it,
// not a pattern: a pattern that meets "/*" inside a string throws away the code
// after it, and this sweep may not have a blind spot.
function codeOf(file: string, text = read(file)): string {
  if (!/\.tsx?$/.test(file)) return text.replace(/\/\*[\s\S]*?\*\//g, "");
  return ts.transpileModule(text, {
    fileName: file,
    compilerOptions: {
      removeComments: true,
      jsx: ts.JsxEmit.Preserve,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ESNext,
    },
  }).outputText;
}

// Asked of the raw text first, because most files never mention an address and
// compiling all of them takes seconds.
const holds = (what: RegExp, file: string, text = read(file)) =>
  what.test(text) && what.test(codeOf(file, text).split(MAILBOX).join(""));

describe("nothing in the code still points at the old address", () => {
  test("the sweep reads code, skips comments and knows the mailbox", () => {
    // Guards the guard. If this fails, the sweeps below prove nothing.
    const sees = (code: string) => holds(OLD, "sample.tsx", code);
    assert.ok(sees('export const a = "https://sattop.uz/courses";'));
    assert.ok(sees("export const a = (id: string) => `https://www.sattop.uz/courses/${id}`;"));
    assert.ok(sees("export const a = <p>Open sattop.uz on your phone</p>;"));
    assert.ok(sees('export const a = ["image/*", "https://sattop.uz", "*/"];'), "blind after a /* in a string");
    assert.ok(!sees("// sattop.uz\n/* sattop.uz */\nexport const a = <p>{/* sattop.uz */}</p>;"));
    assert.ok(!sees(`export const a = "${MAILBOX}";`));
  });

  test("not in src/ or next.config.ts", () => {
    assert.ok(SOURCE.length > 200, "the walk found almost nothing");
    assert.deepEqual(
      [...SOURCE, "next.config.ts"].filter((file) => holds(OLD, file)),
      []
    );
  });

  test("in netlify.toml only as an address to come from, never to go to", () => {
    const lines = read("netlify.toml").split("\n");
    assert.deepEqual(
      lines.filter((line) => OLD.test(line) && !/^\s*(#|from\s*=)/.test(line)),
      []
    );
  });
});

describe("the address is written once", () => {
  test("SITE_URL is satop.uz, with no path and no trailing slash", () => {
    assert.equal(SITE_URL, "https://satop.uz");
    assert.equal(new URL(SITE_URL).origin, SITE_URL);
  });

  test("no other file in src/ types it out", () => {
    const typed = new RegExp(`https?://(www\\.)?${new URL(SITE_URL).host.split(".").join("\\.")}`, "i");
    assert.deepEqual(
      SOURCE.filter((file) => holds(typed, file)),
      ["src/lib/site-url.ts"],
      "build it from SITE_URL, or the next move leaves this file behind"
    );
  });
});

// ---------------------------------------------------------------------------
// What the pages, robots.txt and the sitemap say
//
// A page cannot be imported here: it pulls in client components, which do not
// load under the react-server condition this runner uses. So its own code is
// compiled and run with its imports stood in for - one made-up course and topic
// for the data, and `drawing` for everything a page only draws with.

const course = { id: "course-1", title: "Desmos", subject: "math", teacherName: "A mentor", summary: "" };
const topic = { ...TOPIC_CONTENT[0], total: 12 };
const params: Record<string, string> = { id: course.id, slug: topic.slug };

const drawing: unknown = new Proxy(function () {}, {
  get: (_target, name) => (name === "__esModule" ? undefined : drawing),
  apply: () => drawing,
});
const element = (type: unknown, props: unknown) => ({ type, props });

const STAND_INS: Record<string, unknown> = {
  "@/lib/site-url": { SITE_URL },
  "@/lib/courses": { getCourses: async () => [course], getCourseById: async () => course },
  "@/lib/sat-topics": { getSatTopic: async () => topic, allTopicSlugs: () => TOPIC_CONTENT.map((t) => t.slug) },
  "@/lib/site-content": {
    getSiteContent: async () => ({
      results: { stats: { studentCount: 1, averageScore: 1, averageImprovement: 1 } },
    }),
  },
  react: { cache: (fn: unknown) => fn },
  "react/jsx-runtime": { jsx: element, jsxs: element },
};

// `extra` is added to the end of the file, to reach something it does not export.
function run<T>(file: string, standIns = STAND_INS, extra = ""): T {
  const js = ts.transpileModule(`${read(file)}\n${extra}`, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const exported = {};
  const load = (request: string) => standIns[request] ?? drawing;
  (vm.runInThisContext(`(function (exports, require) {\n${js}\n})`) as (e: object, r: typeof load) => void)(
    exported,
    load
  );
  return exported as T;
}

type Metadata = {
  metadataBase?: URL;
  alternates?: { canonical?: string };
  openGraph?: { url?: string };
};
type Page = {
  metadata?: Metadata;
  generateMetadata?: (props: { params: Promise<Record<string, string>> }) => Promise<Metadata>;
  default: () => unknown;
};
type Drawn = { type: unknown; props: { children?: Drawn[]; dangerouslySetInnerHTML?: { __html: string } } };

describe("every public page names itself, on the real site", () => {
  const pages = SOURCE.filter(
    (file) => file.endsWith("/page.tsx") && !file.startsWith("src/app/app/") && /openGraph:/.test(codeOf(file))
  );

  test("the pages were found", () => {
    assert.ok(pages.length >= 10, `only ${pages.length} pages carry a share preview`);
  });

  test("relative addresses resolve against the site", () => {
    // Every canonical below is a bare path. This is what makes it absolute.
    const { metadata } = run<Page>("src/app/layout.tsx");
    assert.equal(metadata?.metadataBase?.href, `${SITE_URL}/`);
    assert.equal(metadata?.openGraph?.url, SITE_URL);
  });

  for (const file of pages) {
    const route =
      file
        .slice("src/app".length, -"/page.tsx".length)
        .replace(/\[(\w+)\]/g, (_match, name: string) => params[name]) || "/";

    test(route, async () => {
      const page = run<Page>(file);
      const metadata = page.metadata ?? (await page.generateMetadata?.({ params: Promise.resolve(params) }));
      assert.equal(metadata?.alternates?.canonical, route, "its canonical address is another page");
      assert.equal(metadata?.openGraph?.url, route === "/" ? SITE_URL : SITE_URL + route, "a shared link opens elsewhere");
    });
  }

  test("the homepage's structured data is about the site, by its real address", async () => {
    const home = (await run<Page>("src/app/page.tsx").default()) as Drawn;
    const script = home.props.children?.find((child) => child.type === "script");
    assert.ok(script?.props.dangerouslySetInnerHTML, "the structured data is no longer the page's own child");
    const named: string[] = [];
    JSON.parse(script.props.dangerouslySetInnerHTML.__html, (key, value) => {
      if (key === "@id" || key === "url") named.push(value);
      return value;
    });
    assert.deepEqual(named, [
      `${SITE_URL}/#organization`,
      `${SITE_URL}/`,
      `${SITE_URL}/#website`,
      `${SITE_URL}/`,
      `${SITE_URL}/#organization`,
    ]);
  });
});

describe("what a crawler is handed", () => {
  test("robots.txt gives the site as its host, and the sitemap on it", async () => {
    const { default: robots } = await import("@/app/robots");
    assert.equal(robots().host, SITE_URL);
    assert.equal(robots().sitemap, `${SITE_URL}/sitemap.xml`);
  });

  test("every address in the sitemap is on the site, a course's included", async () => {
    // tests/seo.test.ts imports the real sitemap, which has no database there
    // and so no courses.
    const { default: sitemap } = run<{ default: () => Promise<{ url: string }[]> }>("src/app/sitemap.ts");
    const urls = (await sitemap()).map((entry) => entry.url);
    assert.deepEqual(
      urls.filter((url) => !url.startsWith(`${SITE_URL}/`)),
      []
    );
    assert.ok(urls.includes(`${SITE_URL}/courses/${course.id}`), "no course was listed, so none was checked");
  });
});

// ---------------------------------------------------------------------------
// What leaves the server

describe("the site gives its real address to the people it writes to", () => {
  test("the staff email about a student's message links to the inbox", () => {
    const sent: { text: string }[] = [];
    process.env.SUPPORT_EMAIL = "staff@example.test";
    const { notifyStaff } = run<{ notifyStaff: (topic: string, what: string) => void }>(
      "src/lib/support.ts",
      { ...STAND_INS, "@/lib/email": { sendEmail: async (email: { text: string }) => void sent.push(email) } },
      "export { notifyStaff };"
    );
    notifyStaff("Other", "a reply");
    assert.deepEqual(sent[0]?.text.match(/https?:\S+/g), [`${SITE_URL}/app/admin/messages`]);
    assert.ok(existsSync(path.join(ROOT, "src/app/app/admin/messages/page.tsx")), "the link opens nothing");
  });

  test("the dictionary introduces itself to Wikimedia with it", async () => {
    // They ask every client for an address they can look up. One that answers
    // 404 is no better than none.
    let agent = "";
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      agent = new Headers(init?.headers).get("user-agent") ?? "";
      return new Response(null, { status: 503 });
    }) as typeof fetch;
    try {
      await lookupWiktionary("summit");
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.ok(agent.includes(`(${SITE_URL};`), agent || "no user agent was sent");
  });
});

// ---------------------------------------------------------------------------
// The three files that name the domain by hand

describe("a screenshot of a question leads back to the site", () => {
  test("the watermark names the same address", () => {
    const picture = read("src/app/globals.css").match(/--watermark:\s*url\("([^"]+)"\)/)?.[1] ?? "";
    const words = decodeURIComponent(picture).match(/<text[^>]*>([^<]*)<\/text>/)?.[1] ?? "";
    assert.equal(words.split(" ")[0], new URL(SITE_URL).host);
  });
});

describe("the browser is told to trust the host sign-in really uses", () => {
  test("Clerk's scripts and calls are allowed from clerk. on the site's own domain", async () => {
    // The policy is sent in production only.
    Object.assign(process.env, { NODE_ENV: "production" });
    const { default: config } = await import("../next.config");
    const headers = ((await config.headers?.()) ?? []).flatMap((rule) => rule.headers);
    const directives = headers
      .filter((header) => header.key.startsWith("Content-Security-Policy"))
      .flatMap((header) => header.value.split("; "));
    const clerk = `https://clerk.${new URL(SITE_URL).host}`;
    for (const name of ["script-src", "connect-src"]) {
      const allowed = directives.find((directive) => directive.startsWith(`${name} `))?.split(" ") ?? [];
      assert.ok(allowed.includes(clerk), `${name} does not allow ${clerk}`);
    }
  });
});

describe("every other address leads to the site", () => {
  const rules = read("netlify.toml")
    .split(/^\[\[redirects\]\]$/m)
    .slice(1)
    .map((block) => {
      const table = block.split(/^\[/m)[0];
      const value = (key: string) => table.match(new RegExp(`^\\s*${key}\\s*=\\s*"?([^"\\n]*)`, "m"))?.[1] ?? "";
      return { from: value("from"), to: value("to"), status: value("status"), force: value("force") };
    });

  // Where Netlify sends an address, or null when no rule covers it. The first
  // match wins, :splat is whatever the * stood for, and a rule with no host of
  // its own covers every host.
  const follow = (address: string): string | null => {
    for (const { from, to } of rules) {
      const stem = new URL(from.replace(/\*$/, ""), address).href;
      if (address.startsWith(stem)) return to.replace(":splat", address.slice(stem.length));
    }
    return null;
  };
  const PATHS = ["/", "/courses", "/sat-mavzulari/boundaries"];

  for (const host of [
    // The project's own Netlify names, which serve the live site to anybody.
    "sat-top-tvsv.netlify.app",
    "main--sat-top-tvsv.netlify.app",
    // The address before satop.uz.
    "sattop.uz",
    "www.sattop.uz",
  ]) {
    test(`${host} opens the same page on the site`, () => {
      for (const page of PATHS) assert.equal(follow(`https://${host}${page}`), SITE_URL + page);
    });
  }

  test("each move is permanent and forced", () => {
    // 301 is what moves a search result. Without force Netlify serves the page
    // it already has at that path and never reads the rule.
    for (const { from, status, force } of rules) assert.deepEqual([status, force], ["301", "true"], from);
  });

  test("the site itself and the owner's preview are never redirected", () => {
    // satop.uz in a `from` is the whole site redirecting to itself for ever,
    // and it is one careless find-and-replace away from the sattop.uz rules.
    for (const origin of [SITE_URL, "https://development--sat-top-tvsv.netlify.app"]) {
      for (const page of PATHS) assert.equal(follow(origin + page), null, `${origin}${page} is redirected`);
    }
    for (const { from, to } of rules) assert.doesNotMatch(`${from} ${to}`, /development/);
  });
});

describe("Netlify runs what the packages ask for", () => {
  // It built with Node 20 for months after the database library had begun to
  // ask for 22. Nothing failed, and nothing said so either.
  test("its Node version is new enough for every one of them", () => {
    const node = Number(read("netlify.toml").match(/^\s*NODE_VERSION = "(\d+)"$/m)?.[1]);
    assert.ok(node > 0, "netlify.toml names no Node version, so Netlify picks one");
    const { dependencies, devDependencies } = JSON.parse(read("package.json"));
    for (const name of Object.keys({ ...dependencies, ...devDependencies })) {
      const wanted: string = JSON.parse(read(`node_modules/${name}/package.json`)).engines?.node ?? "";
      // ">=22.0.0", or a few such joined by "||". Netlify takes the newest
      // release of its number, so only the first number of each counts.
      const fits = wanted.split("||").some((range) => {
        const from = Number(/\d+/.exec(range)?.[0] ?? 0);
        return range.includes("^") ? node === from : node >= from;
      });
      assert.ok(fits, `${name} needs Node ${wanted}, Netlify runs ${node}`);
    }
  });
});
