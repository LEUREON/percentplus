import type { NextConfig } from "next";
import os from "node:os";
import path from "node:path";

const localIps = Object.values(os.networkInterfaces())
  .flat()
  .filter((iface): iface is os.NetworkInterfaceInfo => Boolean(iface && iface.family === "IPv4"))
  .map((iface) => iface.address);

const allowedDevOrigins = Array.from(
  new Set([
    "localhost",
    "127.0.0.1",
    ...localIps,
    ...localIps.map((ip) => `${ip}:3001`),
    "localhost:3001",
    "127.0.0.1:3001"
  ])
);

const nextConfig: NextConfig = {
  allowedDevOrigins,
  experimental: { proxyClientMaxBodySize: "48mb", proxyTimeout: 1_260_000 },

  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: "http://127.0.0.1:4000/api/v1/:path*"
      }
    ];
  },
  output: "standalone",
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  poweredByHeader: false,
  reactStrictMode: true
};

export default nextConfig;
