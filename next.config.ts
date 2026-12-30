import type { NextConfig } from "next";

const config: NextConfig = {
  // A second build folder lets a test copy run without disturbing the one in use.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The same headers the current portal sends. "strict-origin" matters: the Coverage, Stock and
  // Digital TBO /sso routes only accept a form post that names the portal as its origin.
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin" },
      ],
    }];
  },
};

export default config;
