import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  async redirects() {
    return [
      // Team moved out of Settings into the sidebar.
      { source: "/app/settings/team", destination: "/app/team", permanent: true },
      // The old Vercel address was indexed by Google: send every page to the real site.
      // /api stays put so webhooks and sign-in callbacks registered there keep working.
      {
        source: "/:path((?!api/).*)",
        has: [{ type: "host", value: "calbuz.vercel.app" }],
        destination: "https://www.calbuz.com/:path",
        statusCode: 301,
      },
    ];
  },
  async headers() {
    // Preview and branch deployments (*.vercel.app) must never appear in search results.
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "(?<host>.*\\.vercel\\.app)" }],
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  partialPrefetching: true,
  experimental: {
    // Payment screenshots from the booking page (the server takes up to 2 MB; the page shrinks bigger ones).
    serverActions: { bodySizeLimit: "3mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
