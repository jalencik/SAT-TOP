import type { NextConfig } from "next";

// Next defaults to `os.cpus().length - 1` pre-render workers (11 on this
// machine), each a full Node process. With ~1 GB free RAM the build died
// intermittently during "Collecting page data" with "JavaScript heap out of
// memory", sometimes surfacing only as a bare Windows crash code (0xC0000409
// / exit 134). Two workers used to build reliably; now that several Wave 1
// worktrees each run their own dev server on this same machine at once, free
// RAM regularly drops under 0.5 GB and two workers OOMs during "Generating
// static pages" too. One worker is what is now reliable here - raise it on a
// bigger machine, or once the other worktrees are done, with SAT_BUILD_WORKERS.
// Stop `npm run dev` before building either way.
const buildWorkers = Number(process.env.SAT_BUILD_WORKERS) || 1;

// CONTENT SECURITY POLICY, in two headers on purpose.
//
// Every origin below was traced to the line that loads it, not guessed:
//   clerk.satop.uz             @clerk/shared loadClerkJsScript builds
//                              https://<fapi-host>/npm/@clerk/clerk-js@6/... AND
//                              .../@clerk/ui@1/... - both come from the FAPI
//                              host itself, not a CDN. The accounts.dev host is
//                              the same thing for the development instance.
//   *.protect.clerk.com        Clerk bot protection
//   challenges.cloudflare.com  Clerk's Turnstile widget, mounted by <SignUp/>
//   www.desmos.com             DesmosCalculator.tsx's injected <script>
//   www.youtube-nocookie.com   the course video iframe (confirmed -nocookie)
//   <project>.supabase.co      Storage images, plus wss:// for Realtime
//   img.clerk.com              avatars; Clerk fetches it as well as showing it
//
// Groq, Resend, dictionaryapi and datamuse are all called from "use server"
// modules, so they are Node-side fetches and CSP does not apply to them.
// Fonts are next/font and self-hosted, so font-src needs no external origin.
//
// THREE THINGS THAT LOOK WRONG. THE FIRST TWO ARE NOT; THE THIRD IS ON PROBATION:
//
// 'unsafe-inline' in script-src. The built HTML carries 12 inline scripts:
// the pre-paint theme script, React 19's fizz runtime, and nine
// self.__next_f.push(...) flight-data blocks. The flight data is unique per
// page AND per build, so it cannot be hashed. A nonce cannot work either:
// Next reads the nonce from the REQUEST, which a static headers() string
// cannot vary, and /, /dmca, /privacy and /terms are prerendered to HTML at
// build time with no nonce attribute baked in - a per-request nonce would not
// match them and would break the landing page. Forcing those routes dynamic to
// win a nonce would cost the highest-traffic page its static render, which is
// the wrong trade for a student on a slow phone. Note also that a hash or
// nonce in script-src would make browsers IGNORE 'unsafe-inline' entirely, so
// adding one "for safety" would break the app.
//
// 'unsafe-inline' in style-src. Inline style ATTRIBUTES cannot be nonced or
// hashed at all, and there are 12 in the shell plus 244 in the question HTML.
//
// data: in img-src. This was added on the belief that thousands of questions
// carried their formulas as <img src="data:image/png;base64,...">. A live SQL
// count on 2026-09-05 found ZERO questions with data:image anywhere in stem,
// stimulus or rationale - the bank's images are Supabase Storage URLs, as
// CLAUDE.md's data rules require. So data: is not load-bearing today. It stays
// for now only because img-src is in the REPORT-ONLY header, where it cannot
// break anything, and it is the first candidate for removal once report-only
// has run in production without a single img-src violation. Dropping it
// before that measurement would be guessing, which is what got it added.
//
// WHY TWO HEADERS. The four directives that can actually black out a screen -
// script-src, connect-src, frame-src, img-src - depend on third-party
// sub-resource behaviour this repo cannot see. Desmos in particular ships a
// ~1 MB bundle that may pull its own fonts, workers or eval. So those ship as
// Content-Security-Policy-Report-Only, where a violation is reported and the
// resource still loads, while the directives that provably cannot break
// anything are enforced for real. The enforced set deliberately omits
// default-src: default-src is the fallback for script-src and friends, so
// enforcing it would silently impose 'self' on exactly the things being
// measured, which is the opposite of report-only.
//
// PRODUCTION ONLY. headers() applies to `next dev` too, and Turbopack's HMR
// needs 'unsafe-eval' and a ws: connection - shipping this in dev breaks the
// dev server.
// Branch and preview deploys must not compete with satop.uz in search.
//
// Measured 2026-09-03: development--sat-top.netlify.app,
// main--sat-top.netlify.app and deploy-preview-1--sat-top.netlify.app each
// returned 200 with the production <title>, no canonical, and NO
// X-Robots-Tag of any kind. Netlify does not noindex these automatically.
// That is three byte-identical copies of the brand site, indexable, competing
// on the exact query the business cares about.
//
// They have to stay REACHABLE - they are how the owner previews work - so the
// fix is noindex, not a redirect. The production alias
// sat-top-tvsv.netlify.app is a different problem and is 301'd in netlify.toml
// instead, because it serves the same deploy as satop.uz and no header keyed
// on deploy context could tell the two apart.
//
// The Boolean() guard is load-bearing. CONTEXT is undefined outside Netlify,
// so a plain `!== "production"` check would stamp noindex onto every local
// `npm run build` - and then onto whatever got deployed from it. Absent
// CONTEXT means "not a Netlify deploy" and is left alone.
const netlifyContext = process.env.CONTEXT;
const isNonCanonicalDeploy = Boolean(netlifyContext) && netlifyContext !== "production";

function noindexHeaders() {
  if (!isNonCanonicalDeploy) return [];
  return [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
}

// The first host is clerk. on the site's own domain, so it moves when SITE_URL
// (src/lib/site-url.ts) does. It was left behind once: sign-in had moved to
// clerk.satop.uz and this still named clerk.sattop.uz. Nothing broke only
// because the policy it feeds is report-only.
const CLERK_HOSTS = "https://clerk.satop.uz https://set-swine-14.clerk.accounts.dev https://*.protect.clerk.com";
const SUPABASE_HOST = "https://oppisobicgggxeyhmfym.supabase.co";

const CSP_ENFORCED = [
  // No plugins anywhere, so nothing can be embedded as one.
  "object-src 'none'",
  // Stops injected markup rewriting every relative URL on the page.
  "base-uri 'self'",
  // A form can only post back to us - server actions are all same-origin.
  "form-action 'self'",
  // The modern, actually-honoured version of X-Frame-Options: SAMEORIGIN.
  "frame-ancestors 'self'",
  "upgrade-insecure-requests",
].join("; ");

const CSP_REPORT_ONLY = [
  "default-src 'self'",
  // 'unsafe-eval' is here because DESMOS REQUIRES IT, measured rather than
  // assumed. Loading https://www.desmos.com/api/v1.11/calculator.js under this
  // policy in report-only mode produced ~250 violations in a few seconds and
  // EVERY ONE of them was `eval` under script-src - no font, connect, img or
  // worker violations at all. The script itself loaded and window.Desmos came
  // up, so naming the origin is correct; its expression parser is what needs
  // eval. Enforcing script-src without this would have silently broken the
  // exam calculator in production, which is the single worst thing a CSP
  // could do to this app.
  //
  // What it costs, honestly: with 'unsafe-inline' already unavoidable here
  // (see above), script-src's remaining value is blocking scripts from
  // origins not on this list, and that still works. It is not nothing, and it
  // is not the full protection a nonce-based policy would give.
  `script-src 'self' 'unsafe-inline' 'unsafe-eval' ${CLERK_HOSTS} https://challenges.cloudflare.com https://www.desmos.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: https://img.clerk.com ${SUPABASE_HOST}`,
  // data: for Desmos, measured the same way as 'unsafe-eval' above. With eval
  // allowed, instantiating a real GraphingCalculator and graphing y=x^2+3x-4
  // left exactly three violations and all three were `font-src <- data` - the
  // calculator ships its maths fonts as data: URIs. next/font self-hosts ours,
  // so 'self' covers everything of our own.
  "font-src 'self' data:",
  `connect-src 'self' ${CLERK_HOSTS} https://img.clerk.com ${SUPABASE_HOST} wss://oppisobicgggxeyhmfym.supabase.co`,
  `frame-src 'self' https://www.youtube-nocookie.com https://challenges.cloudflare.com https://*.protect.clerk.com`,
  "worker-src 'self' blob:",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

function cspHeaders() {
  if (process.env.NODE_ENV !== "production") return [];
  return [
    { key: "Content-Security-Policy", value: CSP_ENFORCED },
    { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY },
  ];
}

const nextConfig: NextConfig = {
  // WHICH COMMIT IS LIVE, ON EVERY PAGE - not just the prerendered ones.
  //
  // layout.tsx stamps `process.env.COMMIT_REF` into a meta tag so the owner can
  // tell whether a push actually deployed. COMMIT_REF is a BUILD-time variable
  // Netlify sets for the build command, and nothing sets it in the deployed
  // function's runtime environment. So a page prerendered at build time baked
  // the real SHA in, and every dynamically rendered page evaluated the same
  // expression at REQUEST time, found nothing, and fell back to "dev".
  //
  // Measured on production, all on the same deploy:
  //   /terms    95bbf09      (static)
  //   /privacy  95bbf09      (static)
  //   /         dev          (revalidate = 300)
  //   /sign-in  dev
  //   /courses  dev
  //
  // That inverts the runbook: the pages most likely to be checked first are
  // exactly the ones that cannot answer. Next's `env` key is a build-time
  // substitution - the value is compiled into the bundle rather than read from
  // the environment at runtime - so the SHA now travels with the code and
  // every page reports the same thing.
  env: {
    COMMIT_REF: process.env.COMMIT_REF ?? "",
  },
  experimental: {
    cpus: buildWorkers,
    // HOW LONG A PAGE FETCHED AHEAD ON HOVER OR TOUCH STAYS USABLE (Jan 2 2027).
    // The menu rows now start loading their page the moment a pointer rests
    // on them (unstable_dynamicOnHover in Sidebar.tsx and MobileBottomBar.tsx).
    // Next keeps such a page for `static` seconds, 300 by default - too long
    // for an app whose Home, Mistakes and Performance change with every answer
    // and whose answers do not clear this cache. 30 is the lowest Next allows.
    // `dynamic` stays 0: a page opened normally is always fetched fresh.
    staleTimes: {
      dynamic: 0,
      static: 30,
    },
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "img.clerk.com" },
      { protocol: "https", hostname: "oppisobicgggxeyhmfym.supabase.co" },
    ],
    // Next 16 refuses any quality value that is not on this list, so the
    // hero's quality={60} needs 60 declared here. 75 stays because it is the
    // default every other <Image> on the site relies on.
    qualities: [60, 75],
    // Optimised images were being served with max-age=0, must-revalidate, so
    // a returning student spent a full round trip on a 304 for every image -
    // measured on production, and on Uzbek mobile data one RTT is 200-400ms.
    // The source files are content-addressed by filename, so a long TTL is
    // safe: changing a picture means changing its name, which changes the URL.
    minimumCacheTTL: 2_678_400, // 31 days
  },

  // Security headers, emitted by Next itself rather than only by netlify.toml.
  //
  // netlify.toml already declares these for "/*", and measuring sattop.uz on
  // 2026-09-03 showed they arrive on static assets and NOWHERE ELSE:
  //
  //   GET /_next/static/chunks/turbopack-*.js  -> X-Frame-Options: SAMEORIGIN
  //   GET /  /sign-in  /courses               -> no X-Frame-Options at all
  //
  // A netlify.toml [[headers]] block is applied by the CDN to files it serves.
  // Every HTML route here is server-rendered by the Next.js function instead,
  // and those responses never pass through that layer - so the clickjacking
  // protection was missing on exactly the pages that need it, /sign-in and
  // /sign-up and every /app screen, while being present on the JavaScript.
  //
  // Declaring them here puts them on the function's own responses. The
  // netlify.toml block stays: it still covers static files, and two sources
  // agreeing is better than moving the definition and finding out later that
  // one path was missed.
  //
  // A SHORT PATH THE OWNER CAN SAY OUT LOUD, asked for directly: "is it
  // possible to have use a custom link you know, like sattop.uz/forms".
  //
  // AN ALIAS, NOT A MOVE, which is what he picked when asked. /book-a-lesson
  // stays the page and stays the canonical URL - it went live on production
  // today and is the address Google was given - and /forms is a second door
  // into it, for an Instagram bio or for reading out over the phone. Nothing
  // has to be re-indexed and no existing link breaks.
  //
  // HERE AND NOT IN netlify.toml on purpose. A Netlify rule would not exist on
  // localhost, so the short link would work in production and 404 for anyone
  // testing it - the kind of split that gets discovered by the owner rather
  // than by a test. next.config redirects apply everywhere the app runs.
  //
  // 307 RATHER THAN 308. A permanent redirect is cached by the browser more or
  // less forever, so if /forms ever needs to become a page of its own - a list
  // of forms, say - anybody who followed it once would keep landing on
  // /book-a-lesson with no way to clear it. The alias is a convenience, and a
  // convenience should stay reversible.
  //
  // Query strings carry over on their own, so /forms?mentor=<slug> still
  // reaches the right mentor.
  async redirects() {
    return [
      {
        source: "/forms",
        destination: "/book-a-lesson",
        permanent: false,
      },
    ];
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          ...cspHeaders(),
          ...noindexHeaders(),
        ],
      },
    ];
  },
};

export default nextConfig;
