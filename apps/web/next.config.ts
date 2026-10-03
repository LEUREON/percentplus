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
    ...localIps.map((ip) => `${ip}:3000`),
    "localhost:3000",
    "127.0.0.1:3000"
  ])
);

const nextConfig: NextConfig = {
  allowedDevOrigins,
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
