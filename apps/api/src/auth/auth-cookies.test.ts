import { ConfigService } from "@nestjs/config";
import type { FastifyReply, FastifyRequest } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import type { CrmAuthenticatedRequest } from "./auth.types.js";

afterEach(() => vi.unstubAllEnvs());

describe("CRM session cookie lifecycle", () => {
  function fixture() {
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/test");
    const result = {
      sessionToken: "session-token",
      csrfToken: "csrf-token",
      expiresAt: new Date().toISOString(),
      user: {
        publicId: "user",
        displayName: "User",
        email: "user@example.test",
        permissions: [],
        roles: []
      }
    };
    const service = {
      ttlSeconds: 3600,
      login: vi.fn().mockResolvedValue(result),
      refresh: vi.fn().mockResolvedValue(result),
      logout: vi.fn().mockResolvedValue(undefined)
    };
    const controller = new AuthController(
      service as unknown as AuthService,
      new ConfigService({ AUTH_COOKIE_SECURE: "true" })
    );
    const header = vi.fn();
    const reply = { header } as unknown as FastifyReply;
    const request = {
      headers: {},
      ip: "127.0.0.1",
      id: "request",
      crmAuth: {}
    } as CrmAuthenticatedRequest;
    return { controller, result, service, header, reply, request };
  }

  it("issues the matching CSRF token together with the session on login", async () => {
    const { controller, result, header, reply, request } = fixture();
    expect(
      await controller.login(
        { email: "user@example.test", password: "test" },
        request as FastifyRequest,
        reply
      )
    ).toMatchObject({ csrfToken: result.csrfToken });
    expect(header).toHaveBeenCalledWith("set-cookie", [
      "bank_scanner_session=session-token; Path=/api/v1/crm; HttpOnly; SameSite=Strict; Max-Age=3600; Secure",
      "bank_scanner_crm_csrf=csrf-token; Path=/; SameSite=Strict; Max-Age=3600; Secure"
    ]);
  });

  it("rotates both cookies when refreshing the session", async () => {
    const { controller, service, header, reply, request, result } = fixture();
    service.refresh.mockResolvedValue({
      ...result,
      sessionToken: "next-session",
      csrfToken: "next-csrf"
    });
    expect(await controller.refresh(request, reply)).toMatchObject({ csrfToken: "next-csrf" });
    const cookies = header.mock.calls[0]![1] as string[];
    expect(cookies).toHaveLength(2);
    expect(cookies[0]).toContain("bank_scanner_session=next-session;");
    expect(cookies[1]).toContain("bank_scanner_crm_csrf=next-csrf;");
  });

  it("expires both cookies after logout", async () => {
    const { controller, service, header, reply, request } = fixture();
    await controller.logout(request, reply);
    expect(service.logout).toHaveBeenCalledOnce();
    expect(header.mock.calls[0]![1]).toEqual([
      "bank_scanner_session=; Path=/api/v1/crm; HttpOnly; SameSite=Strict; Max-Age=0; Secure",
      "bank_scanner_crm_csrf=; Path=/; SameSite=Strict; Max-Age=0; Secure"
    ]);
  });
});
