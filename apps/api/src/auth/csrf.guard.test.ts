import { ForbiddenException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { describe, expect, it } from "vitest";

import { hashOpaqueToken } from "./auth-crypto.js";
import { CsrfGuard } from "./csrf.guard.js";

function createMockContext(
  headers: Record<string, string | undefined>,
  sessionHash?: string
): ExecutionContext {
  const request = {
    headers,
    crmAuth: sessionHash !== undefined ? { csrfTokenHash: sessionHash } : undefined
  };
  return {
    switchToHttp: () => ({
      getRequest: () => request
    })
  } as unknown as ExecutionContext;
}

describe("CsrfGuard", () => {
  const token = "valid-csrf-token";
  const validHash = hashOpaqueToken(token);

  function createGuard(crmOrigin = "http://127.0.0.1:3001"): CsrfGuard {
    const configService = {
      get: (key: string) => {
        if (key === "CRM_ORIGIN") return crmOrigin;
        if (key === "DATABASE_URL") return "postgresql://localhost/test";
        return undefined;
      }
    } as unknown as ConfigService;
    const prevEnv = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgresql://localhost/test";
    try {
      return new CsrfGuard(configService);
    } finally {
      if (prevEnv) {
        process.env.DATABASE_URL = prevEnv;
      }
    }
  }

  it("passes when origin matches configured local origin", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        origin: "http://127.0.0.1:3001",
        "x-csrf-token": token
      },
      validHash
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("passes when origin is a local network LAN IP with matching port", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        origin: "http://192.168.31.138:3001",
        "x-csrf-token": token
      },
      validHash
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("passes when origin is localhost with matching port", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        origin: "http://localhost:3001",
        "x-csrf-token": token
      },
      validHash
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("passes when origin is missing but referer is a local network IP", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        referer: "http://192.168.31.138:3001/admin/products",
        "x-csrf-token": token
      },
      validHash
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("rejects when LAN IP has port mismatch", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        origin: "http://192.168.31.138:3000",
        "x-csrf-token": token
      },
      validHash
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it("rejects when origin is external website in dev mode", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        origin: "https://evil.com:3001",
        "x-csrf-token": token
      },
      validHash
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it("rejects LAN IP when configured for production domain", () => {
    const guard = createGuard("https://crm.procentplus.ru");
    const ctx = createMockContext(
      {
        origin: "http://192.168.31.138:3001",
        "x-csrf-token": token
      },
      validHash
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it("passes exact production origin when configured for production", () => {
    const guard = createGuard("https://crm.procentplus.ru");
    const ctx = createMockContext(
      {
        origin: "https://crm.procentplus.ru",
        "x-csrf-token": token
      },
      validHash
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("rejects when CSRF token is invalid", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        origin: "http://192.168.31.138:3001",
        "x-csrf-token": "wrong-token"
      },
      validHash
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it.each([
    [{ origin: "https://other.example", "x-csrf-token": token }, validHash, "CSRF_ORIGIN_MISMATCH"],
    [{ origin: "http://localhost:3001" }, validHash, "CSRF_TOKEN_MISSING"],
    [{ origin: "http://localhost:3001", "x-csrf-token": token }, undefined, "CSRF_SESSION_MISSING"],
    [
      { origin: "http://localhost:3001", "x-csrf-token": "stale-tab-token" },
      validHash,
      "CSRF_TOKEN_MISMATCH"
    ]
  ])("returns a specific safe diagnostic for rejected requests", (headers, hash, code) => {
    const guard = createGuard();
    try {
      guard.canActivate(
        createMockContext(headers as Record<string, string>, hash as string | undefined)
      );
      expect.fail("must reject invalid CSRF");
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code,
        message: expect.any(String)
      });
      expect(JSON.stringify((error as ForbiddenException).getResponse())).not.toContain(token);
    }
  });
});
