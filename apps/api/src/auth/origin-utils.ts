import { isIP } from "node:net";

export function isPrivateOrLocalHostname(hostname: string): boolean {
  const cleanHost = hostname.replace(/^\[|\]$/g, "").toLowerCase();

  if (
    cleanHost === "localhost" ||
    cleanHost.endsWith(".localhost") ||
    cleanHost.endsWith(".local") ||
    cleanHost.endsWith(".test") ||
    cleanHost.endsWith(".lan") ||
    cleanHost.endsWith(".internal")
  ) {
    return true;
  }

  const ipVersion = isIP(cleanHost);
  if (ipVersion === 4) {
    const parts = cleanHost.split(".").map(Number);
    if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
      return false;
    }
    const [a, b, c, d] = parts;
    // 127.0.0.0/8 (Loopback)
    if (a === 127) return true;
    // 10.0.0.0/8 (Private-Use)
    if (a === 10) return true;
    // 172.16.0.0/12 (Private-Use: 172.16.0.0 - 172.31.255.255)
    if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true;
    // 192.168.0.0/16 (Private-Use)
    if (a === 192 && b === 168) return true;
    // 169.254.0.0/16 (Link-Local)
    if (a === 169 && b === 254) return true;
    // 0.0.0.0 (Unspecified)
    if (a === 0 && b === 0 && c === 0 && d === 0) return true;
    // 198.18.0.0/15 (Benchmarking / private)
    if (a === 198 && (b === 18 || b === 19)) return true;
    // 100.64.0.0/10 (Shared address space / Carrier-Grade NAT / Tailscale)
    if (a === 100 && b !== undefined && b >= 64 && b <= 127) return true;

    return false;
  }

  if (ipVersion === 6) {
    // ::1 (Loopback)
    if (cleanHost === "::1") return true;
    // fe80::/10 (Link-local)
    if (cleanHost.startsWith("fe80:") || cleanHost === "fe80::") return true;
    // fc00::/7 (Unique local address fc00::/7)
    if (/^f[cd][0-9a-f]{2}:/i.test(cleanHost)) return true;

    return false;
  }

  return false;
}

export function isAllowedOrigin(
  origin: string | undefined | null,
  configuredOrigin: string
): boolean {
  if (!origin || typeof origin !== "string") {
    return false;
  }

  if (origin === configuredOrigin) {
    return true;
  }

  let parsedOrigin: URL;
  let parsedConfigured: URL;

  try {
    parsedOrigin = new URL(origin);
    parsedConfigured = new URL(configuredOrigin);
  } catch {
    return false;
  }

  if (parsedOrigin.origin === parsedConfigured.origin) {
    return true;
  }

  if (isPrivateOrLocalHostname(parsedConfigured.hostname)) {
    if (!isPrivateOrLocalHostname(parsedOrigin.hostname)) {
      return false;
    }

    const configuredPort =
      parsedConfigured.port || (parsedConfigured.protocol === "https:" ? "443" : "80");
    const originPort =
      parsedOrigin.port || (parsedOrigin.protocol === "https:" ? "443" : "80");

    if (configuredPort !== originPort) {
      return false;
    }

    if (parsedConfigured.protocol === "http:") {
      return parsedOrigin.protocol === "http:" || parsedOrigin.protocol === "https:";
    }

    return parsedOrigin.protocol === parsedConfigured.protocol;
  }

  return false;
}
