import { describe, expect, it } from "vitest";

import { isAllowedOrigin, isPrivateOrLocalHostname } from "./origin-utils.js";

describe("isPrivateOrLocalHostname", () => {
  it("identifies localhost and local domain names", () => {
    expect(isPrivateOrLocalHostname("localhost")).toBe(true);
    expect(isPrivateOrLocalHostname("app.localhost")).toBe(true);
    expect(isPrivateOrLocalHostname("my-mac.local")).toBe(true);
    expect(isPrivateOrLocalHostname("dev.test")).toBe(true);
    expect(isPrivateOrLocalHostname("router.lan")).toBe(true);
    expect(isPrivateOrLocalHostname("service.internal")).toBe(true);
  });

  it("identifies private IPv4 addresses", () => {
    expect(isPrivateOrLocalHostname("127.0.0.1")).toBe(true);
    expect(isPrivateOrLocalHostname("10.0.0.1")).toBe(true);
    expect(isPrivateOrLocalHostname("172.16.0.1")).toBe(true);
    expect(isPrivateOrLocalHostname("172.31.255.255")).toBe(true);
    expect(isPrivateOrLocalHostname("192.168.1.1")).toBe(true);
    expect(isPrivateOrLocalHostname("192.168.31.138")).toBe(true);
    expect(isPrivateOrLocalHostname("169.254.1.1")).toBe(true);
    expect(isPrivateOrLocalHostname("0.0.0.0")).toBe(true);
    expect(isPrivateOrLocalHostname("100.100.1.1")).toBe(true);
  });

  it("identifies IPv6 loopback and local addresses", () => {
    expect(isPrivateOrLocalHostname("::1")).toBe(true);
    expect(isPrivateOrLocalHostname("[::1]")).toBe(true);
    expect(isPrivateOrLocalHostname("fe80::1")).toBe(true);
    expect(isPrivateOrLocalHostname("fc00::1")).toBe(true);
    expect(isPrivateOrLocalHostname("fd12:3456::1")).toBe(true);
  });

  it("rejects public domains and public IPs", () => {
    expect(isPrivateOrLocalHostname("crm.procentplus.ru")).toBe(false);
    expect(isPrivateOrLocalHostname("procentplus.ru")).toBe(false);
    expect(isPrivateOrLocalHostname("google.com")).toBe(false);
    expect(isPrivateOrLocalHostname("8.8.8.8")).toBe(false);
    expect(isPrivateOrLocalHostname("1.1.1.1")).toBe(false);
    expect(isPrivateOrLocalHostname("172.32.0.1")).toBe(false);
  });
});

describe("isAllowedOrigin", () => {
  it("allows matching origins for local dev environment", () => {
    expect(isAllowedOrigin("http://127.0.0.1:3001", "http://127.0.0.1:3001")).toBe(true);
    expect(isAllowedOrigin("http://localhost:3001", "http://127.0.0.1:3001")).toBe(true);
    expect(isAllowedOrigin("http://192.168.31.138:3001", "http://127.0.0.1:3001")).toBe(true);
    expect(isAllowedOrigin("http://10.0.0.5:3001", "http://127.0.0.1:3001")).toBe(true);
    expect(isAllowedOrigin("http://macbook.local:3001", "http://127.0.0.1:3001")).toBe(true);
  });

  it("rejects port mismatch even on local network", () => {
    expect(isAllowedOrigin("http://192.168.31.138:3000", "http://127.0.0.1:3001")).toBe(false);
    expect(isAllowedOrigin("http://localhost:3000", "http://127.0.0.1:3001")).toBe(false);
  });

  it("rejects public origin attempting CSRF against local dev", () => {
    expect(isAllowedOrigin("https://evil.com:3001", "http://127.0.0.1:3001")).toBe(false);
    expect(isAllowedOrigin("https://procentplus.ru", "http://127.0.0.1:3001")).toBe(false);
  });

  it("strictly enforces origin match in production environment", () => {
    expect(
      isAllowedOrigin("https://crm.procentplus.ru", "https://crm.procentplus.ru")
    ).toBe(true);
    expect(
      isAllowedOrigin("https://crm.procentplus.ru:443", "https://crm.procentplus.ru")
    ).toBe(true);
    expect(
      isAllowedOrigin("http://192.168.31.138:3001", "https://crm.procentplus.ru")
    ).toBe(false);
    expect(
      isAllowedOrigin("https://evil.procentplus.ru", "https://crm.procentplus.ru")
    ).toBe(false);
  });

  it("handles missing or invalid origins gracefully", () => {
    expect(isAllowedOrigin(undefined, "http://127.0.0.1:3001")).toBe(false);
    expect(isAllowedOrigin(null, "http://127.0.0.1:3001")).toBe(false);
    expect(isAllowedOrigin("", "http://127.0.0.1:3001")).toBe(false);
    expect(isAllowedOrigin("not-a-valid-url", "http://127.0.0.1:3001")).toBe(false);
  });
});
