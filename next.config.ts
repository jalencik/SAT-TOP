import type { NextConfig } from "next";

// Next defaults to `os.cpus().length - 1` pre-render workers (11 on this
// machine), each a full Node process. With ~1 GB free RAM the build died
// intermittently during "Collecting page data" with "JavaScript heap out of
// memory", sometimes surfacing only as a bare Windows crash code (0xC0000409
// / exit 134). Two workers builds reliably; raise it on a bigger machine
// with SAT_BUILD_WORKERS. Stop `npm run dev` before building either way.
const buildWorkers = Number(process.env.SAT_BUILD_WORKERS) || 2;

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
