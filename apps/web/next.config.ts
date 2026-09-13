import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  output: "standalone",
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/privacy": ["../../docs/legal/percentplus-privacy-policy.md"],
    "/cookies": ["../../docs/legal/percentplus-cookies.md"]
  },
  poweredByHeader: false,
  reactStrictMode: true
};

export default nextConfig;
