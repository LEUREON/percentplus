import { describe, expect, it } from "vitest";

import { parseApiEnvironment, parseDatabaseEnvironment } from "./runtime.js";

describe("runtime environment", () => {
  it("applies safe local pool defaults", () => {
    const result = parseDatabaseEnvironment({
      DATABASE_URL: "postgresql://app:secret@127.0.0.1:5432/bank_scanner"
    });

    expect(result.DB_POOL_MAX).toBe(10);
    expect(result.DB_CONNECTION_TIMEOUT_MS).toBe(5_000);
    expect(result.DB_IDLE_TIMEOUT_MS).toBe(10_000);
  });

  it("rejects an excessive application pool", () => {
    expect(() =>
      parseDatabaseEnvironment({
        DATABASE_URL: "postgresql://app:secret@127.0.0.1:5432/bank_scanner",
        DB_POOL_MAX: "100"
      })
    ).toThrow();
  });

  it("provides API defaults", () => {
    const result = parseApiEnvironment({
      DATABASE_URL: "postgresql://app:secret@127.0.0.1:5432/bank_scanner"
    });

    expect(result.API_HOST).toBe("127.0.0.1");
    expect(result.API_PORT).toBe(4_000);
    expect(result.AUTH_COOKIE_SECURE).toBe(false);
    expect(result.AUTH_SESSION_TTL_SECONDS).toBe(28_800);
    expect(result.CRM_ORIGIN).toBe("http://127.0.0.1:3001");
    expect(result.CONSULTATION_INTAKE_ENABLED).toBe(false);
    expect(result.CONSULTATION_RETENTION_DAYS).toBe(365);
  });

  it("parses explicit API security settings", () => {
    const result = parseApiEnvironment({
      AUTH_COOKIE_SECURE: "true",
      AUTH_SESSION_TTL_SECONDS: "3600",
      CRM_ORIGIN: "https://crm.example.test",
      DATABASE_URL: "postgresql://app:secret@127.0.0.1:5432/bank_scanner"
    });

    expect(result.AUTH_COOKIE_SECURE).toBe(true);
    expect(result.AUTH_SESSION_TTL_SECONDS).toBe(3_600);
    expect(result.CRM_ORIGIN).toBe("https://crm.example.test");
  });
});
