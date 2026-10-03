import { ForbiddenException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { describe, expect, it } from "vitest";

import { hashOpaqueToken } from "../auth/auth-crypto.js";
import { CustomerCsrfGuard } from "./customer-csrf.guard.js";

function createMockContext(headers: Record<string, string | undefined>, sessionHash?: string): ExecutionContext {
  const request = {
    headers,
    customerAuth: sessionHash !== undefined ? { csrfTokenHash: sessionHash } : undefined
  };
  return {
    switchToHttp: () => ({
      getRequest: () => request
    })
  } as unknown as ExecutionContext;
}

describe("CustomerCsrfGuard", () => {
  const token = "valid-customer-csrf-token";
  const validHash = hashOpaqueToken(token);

  function createGuard(publicSiteOrigin = "http://127.0.0.1:3000"): CustomerCsrfGuard {
    const configService = {
      get: (key: string) => {
        if (key === "PUBLIC_SITE_ORIGIN") return publicSiteOrigin;
        if (key === "DATABASE_URL") return "postgresql://localhost/test";
        return undefined;
      }
    } as unknown as ConfigService;
    const prevEnv = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgresql://localhost/test";
    try {
      return new CustomerCsrfGuard(configService);
    } finally {
      if (prevEnv) {
        process.env.DATABASE_URL = prevEnv;
      }
    }
  }

  it("passes when origin matches configured local site origin", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        origin: "http://127.0.0.1:3000",
        "x-csrf-token": token
      },
      validHash
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("passes when origin is a local network LAN IP with port 3000", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        origin: "http://192.168.31.138:3000",
        "x-csrf-token": token
      },
      validHash
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("rejects when port is CRM port (3001) instead of public site (3000)", () => {
    const guard = createGuard();
    const ctx = createMockContext(
      {
        origin: "http://192.168.31.138:3001",
        "x-csrf-token": token
      },
      validHash
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it("rejects when configured for production domain and LAN IP is used", () => {
    const guard = createGuard("https://procentplus.ru");
    const ctx = createMockContext(
      {
        origin: "http://192.168.31.138:3000",
        "x-csrf-token": token
      },
      validHash
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it("passes in production when origin matches exactly", () => {
    const guard = createGuard("https://procentplus.ru");
    const ctx = createMockContext(
      {
        origin: "https://procentplus.ru",
        "x-csrf-token": token
      },
      validHash
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });
});
