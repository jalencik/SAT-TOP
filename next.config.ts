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

const nextConfig: NextConfig = {
  experimental: {
    cpus: buildWorkers,
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "img.clerk.com" },
      { protocol: "https", hostname: "oppisobicgggxeyhmfym.supabase.co" },
    ],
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
  // Deliberately NO Content-Security-Policy. This app loads Clerk from
  // clerk.sattop.uz, Supabase Storage images, Desmos, and YouTube course
  // embeds; a CSP written without testing every one of those would break the
  // site in production, which is worse than the header being absent. That is
  // a separate, measured piece of work.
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
        ],
      },
    ];
  },
};

export default nextConfig;
