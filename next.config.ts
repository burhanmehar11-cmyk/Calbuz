import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  async redirects() {
    // Team moved out of Settings into the sidebar.
    return [{ source: "/app/settings/team", destination: "/app/team", permanent: true }];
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
