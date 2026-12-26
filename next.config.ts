import type { NextConfig } from "next";
const config: NextConfig = {
  turbopack: { root: process.cwd() },
  // Pages from before the marketplace was removed (2026-12-26).
  async redirects() {
    return [
      { source: "/portfolio", destination: "/wallet", permanent: false },
      { source: "/build", destination: "/target", permanent: false },
      { source: "/creator", destination: "/", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
    ] }];
  },
};
export default config;
