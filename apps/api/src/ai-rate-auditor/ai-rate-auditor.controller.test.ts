import "reflect-metadata";
import { ConfigModule } from "@nestjs/config";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthService } from "../auth/auth.service.js";
import { hashOpaqueToken } from "../auth/auth-crypto.js";
import { DatabaseModule } from "../database/database.module.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { AiRateAuditorModule } from "./ai-rate-auditor.module.js";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";
import { AiRateAuditorSchedulerService } from "./ai-rate-auditor-scheduler.service.js";

afterEach(() => vi.unstubAllEnvs());
describe("auditor access boundaries", () => {
  it("allows authenticated reads, requires CSRF on writes and admin permission for credentials", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://test:test@127.0.0.1:1/test");
    const auth = {
      permissions: ["catalog.read", "catalog.offer.write"],
      user: { id: 1n },
      csrfTokenHash: hashOpaqueToken("csrf-test")
    };
    const authenticate = vi.fn().mockResolvedValue(auth);
    const service = {
      listDocuments: vi.fn().mockResolvedValue({ items: [] }),
      deleteDocument: vi.fn().mockResolvedValue(undefined),
      applyRate: vi.fn().mockResolvedValue({ appliedAt: "2026-10-05", alreadyApplied: false }),
      applyChanges: vi.fn().mockResolvedValue({ appliedAt: "2026-10-05", alreadyApplied: false }),
      getStatus: vi.fn().mockResolvedValue({ settings: { apiKey: "" } }),
      startSingleDeposit: vi.fn().mockResolvedValue({ runId: "single" }),
      startBank: vi.fn().mockResolvedValue({ runId: "bank" }),
      runAllBatch: vi.fn().mockResolvedValue({ runId: "test" }),
      updateSettings: vi.fn().mockResolvedValue({ apiKey: "" })
    };
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        DatabaseModule,
        AiRateAuditorModule
      ]
    })
      .overrideProvider(DATABASE_CONNECTION)
      .useValue({ close: vi.fn() })
      .overrideProvider(AuthService)
      .useValue({ authenticate })
      .overrideProvider(AiRateAuditorService)
      .useValue(service)
      .overrideProvider(AiRateAuditorSchedulerService)
      .useValue({})
      .compile();
    const app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    try {
      await app.init();
      await app.getHttpAdapter().getInstance().ready();
      expect(
        (await app.inject({ method: "GET", url: "/crm/ai-rate-auditor/status" })).statusCode
      ).toBe(401);
      const headers = {
        cookie: "bank_scanner_session=test-session",
        origin: "http://127.0.0.1:3001",
        "x-csrf-token": "csrf-test"
      };
      expect(
        (
          await app.inject({
            method: "GET",
            url: "/crm/ai-rate-auditor/status",
            headers: { cookie: headers.cookie }
          })
        ).statusCode
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/crm/ai-rate-auditor/run-all",
            headers: { cookie: headers.cookie },
            payload: {}
          })
        ).statusCode
      ).toBe(403);
      expect(service.runAllBatch).not.toHaveBeenCalled();
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/crm/ai-rate-auditor/start-single",
            headers: { cookie: headers.cookie },
            payload: {}
          })
        ).statusCode
      ).toBe(403);
      expect(service.startSingleDeposit).not.toHaveBeenCalled();
      const documentUrl = "/crm/ai-rate-auditor/documents/00000000-0000-4000-8000-000000000001";
      expect(
        (await app.inject({ method: "GET", url: "/crm/ai-rate-auditor/documents" })).statusCode
      ).toBe(401);
      expect(
        (
          await app.inject({
            method: "GET",
            url: "/crm/ai-rate-auditor/documents?q=test",
            headers: { cookie: headers.cookie }
          })
        ).statusCode
      ).toBe(200);
      expect(service.listDocuments).toHaveBeenCalledWith("test");
      expect(
        (
          await app.inject({
            method: "DELETE",
            url: documentUrl,
            headers: { cookie: headers.cookie }
          })
        ).statusCode
      ).toBe(403);
      expect(service.deleteDocument).not.toHaveBeenCalled();
      auth.permissions = ["catalog.read"];
      expect((await app.inject({ method: "DELETE", url: documentUrl, headers })).statusCode).toBe(
        403
      );
      auth.permissions.push("catalog.offer.write");
      expect((await app.inject({ method: "DELETE", url: documentUrl, headers })).statusCode).toBe(
        200
      );
      expect(service.deleteDocument).toHaveBeenCalledWith("00000000-0000-4000-8000-000000000001");
      const bankRequest = (h: Record<string, string>) =>
        app.inject({
          method: "POST",
          url: "/crm/ai-rate-auditor/start-bank",
          headers: h,
          payload: { bankPublicId: "00000000-0000-4000-8000-000000000001" }
        });
      expect((await bankRequest({ cookie: headers.cookie })).statusCode).toBe(403);
      expect(service.startBank).not.toHaveBeenCalled();
      expect((await bankRequest(headers)).statusCode).toBe(201);
      expect(service.startBank).toHaveBeenCalledWith({
        bankPublicId: "00000000-0000-4000-8000-000000000001"
      });
      auth.permissions = ["catalog.read"];
      expect((await bankRequest(headers)).statusCode).toBe(403);
      expect(service.startBank).toHaveBeenCalledTimes(1);
      auth.permissions.push("catalog.offer.write");
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/crm/ai-rate-auditor/start-single",
            headers,
            payload: {}
          })
        ).statusCode
      ).toBe(201);
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/crm/ai-rate-auditor/run-all",
            headers,
            payload: {}
          })
        ).statusCode
      ).toBe(201);
      expect(
        (
          await app.inject({
            method: "PATCH",
            url: "/crm/ai-rate-auditor/settings",
            headers,
            payload: {}
          })
        ).statusCode
      ).toBe(403);
      const apply = (h = headers) =>
        app.inject({
          method: "POST",
          url: "/crm/ai-rate-auditor/apply-rate",
          headers: h,
          payload: {}
        });
      expect((await apply()).statusCode).toBe(403);
      const applyCard = () =>
        app.inject({
          method: "POST",
          url: "/crm/ai-rate-auditor/apply-changes",
          headers,
          payload: {}
        });
      expect((await applyCard()).statusCode).toBe(403);
      auth.permissions.push("catalog.product.write");
      expect((await apply()).statusCode).toBe(403);
      auth.permissions.push("catalog.version.publish");
      expect((await apply({ ...headers, "x-csrf-token": "wrong" })).statusCode).toBe(403);
      expect(service.applyRate).not.toHaveBeenCalled();
      expect((await apply()).statusCode).toBe(201);
      expect((await applyCard()).statusCode).toBe(201);
      expect(service.applyChanges).toHaveBeenCalledTimes(1);
      expect(service.applyRate).toHaveBeenCalledTimes(1);
      auth.permissions.push("site.settings.manage");
      expect(
        (
          await app.inject({
            method: "PATCH",
            url: "/crm/ai-rate-auditor/settings",
            headers,
            payload: {}
          })
        ).statusCode
      ).toBe(200);
    } finally {
      await app.close();
    }
  });
});
