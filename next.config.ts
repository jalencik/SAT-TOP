import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "img.clerk.com" },
      { protocol: "https", hostname: "oppisobicgggxeyhmfym.supabase.co" },
    ],
  },
  experimental: {
    // How many parallel workers `next build` uses to pre-render pages.
    //
    // Next defaults this to (number of CPU cores - 1) - eleven on a twelve-core
    // laptop - and every worker is a full Node process. On a development
    // machine with 8GB of RAM and a browser open, that reliably kills the build
    // with "JavaScript heap out of memory" during "Collecting page data".
    //
    // Two workers build this app's ~20 routes in a few seconds, so the cap
    // costs effectively nothing. Set SAT_BUILD_WORKERS to raise it on a build
    // machine with memory to spare.
    cpus: Number(process.env.SAT_BUILD_WORKERS) || 2,
  },
};

export default nextConfig;
