import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getPublicSiteOrigin } from "./site-url";

describe("getPublicSiteOrigin", () => {
  const originalEnv = process.env.NEXT_PUBLIC_SITE_URL;
  const originalWindow = globalThis.window;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.NEXT_PUBLIC_SITE_URL = originalEnv;
    } else {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    }
    if (originalWindow !== undefined) {
      globalThis.window = originalWindow;
    } else {
      // @ts-expect-error test teardown
      delete globalThis.window;
    }
  });

  it("returns configured non-localhost NEXT_PUBLIC_SITE_URL", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://procentplus.ru";
    expect(getPublicSiteOrigin()).toBe("https://procentplus.ru");
  });

  it("derives public site domain from crm. subdomain in browser", () => {
    globalThis.window = {
      location: {
        hostname: "crm.procentplus.ru",
        protocol: "https:",
        port: ""
      } as unknown as Location
    } as unknown as Window & typeof globalThis;
    expect(getPublicSiteOrigin()).toBe("https://procentplus.ru");
  });

  it("derives port 3000 from local port 3001 in browser", () => {
    globalThis.window = {
      location: {
        hostname: "192.168.31.138",
        protocol: "http:",
        port: "3001"
      } as unknown as Location
    } as unknown as Window & typeof globalThis;
    expect(getPublicSiteOrigin()).toBe("http://192.168.31.138:3000");
  });

  it("derives port 3000 from localhost:3001 in browser", () => {
    globalThis.window = {
      location: {
        hostname: "localhost",
        protocol: "http:",
        port: "3001"
      } as unknown as Location
    } as unknown as Window & typeof globalThis;
    expect(getPublicSiteOrigin()).toBe("http://localhost:3000");
  });

  it("falls back to default when window is undefined", () => {
    // @ts-expect-error test teardown
    delete globalThis.window;
    expect(getPublicSiteOrigin()).toBe("http://127.0.0.1:3000");
  });
});
