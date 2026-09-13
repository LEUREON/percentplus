import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  outputFileTracingIncludes: {
    "/privacy": ["../../docs/legal/percentplus-privacy-policy.md"],
    "/cookies": ["../../docs/legal/percentplus-cookies.md"]
  },
  poweredByHeader: false,
  reactStrictMode: true
};

export default nextConfig;
