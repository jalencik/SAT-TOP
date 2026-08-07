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
};

export default nextConfig;
