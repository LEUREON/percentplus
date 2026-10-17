import "reflect-metadata";
import { afterEach, expect, it, vi } from "vitest";
import { ConfigModule } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { AuthModule } from "../auth/auth.module.js";
import { AuthService } from "../auth/auth.service.js";
import { hashOpaqueToken } from "../auth/auth-crypto.js";
import { DatabaseModule } from "../database/database.module.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { ProductDraftAiController } from "./product-draft-ai.controller.js";
import { ProductDraftAiService } from "./product-draft-ai.service.js";
afterEach(() => vi.unstubAllEnvs());
it("requires authenticated catalog read/write access, CSRF for paid work, and scopes result lookup to the actor", async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://test:test@127.0.0.1:1/test");
  const auth = {
    user: { publicId: "actor", id: 1n },
    permissions: ["catalog.read", "catalog.product.write"],
    csrfTokenHash: hashOpaqueToken("csrf"),
    expiresAt: new Date(Date.now() + 60000)
  };
  const authenticate = vi.fn().mockResolvedValue(auth);
  const service = {
    start: vi.fn().mockResolvedValue({ jobId: "job" }),
    cancel: vi.fn().mockReturnValue({ jobId: "job", status: "cancelled" }),
    get: vi.fn().mockReturnValue({ jobId: "job", status: "sources" })
  };
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      DatabaseModule,
      AuthModule
    ],
    controllers: [ProductDraftAiController],
    providers: [{ provide: ProductDraftAiService, useValue: service }]
  })
    .overrideProvider(DATABASE_CONNECTION)
    .useValue({ close: vi.fn() })
    .overrideProvider(AuthService)
    .useValue({ authenticate })
    .compile();
  const app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  try {
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    expect(
      (await app.inject({ method: "POST", url: "/crm/ai-product-drafts", payload: {} })).statusCode
    ).toBe(401);
    const headers = {
      cookie: "bank_scanner_session=session",
      origin: "http://127.0.0.1:3001",
      "x-csrf-token": "csrf"
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/crm/ai-product-drafts",
          headers: { cookie: headers.cookie },
          payload: {}
        })
      ).statusCode
    ).toBe(403);
    auth.permissions = ["catalog.read"];
    expect(
      (await app.inject({ method: "POST", url: "/crm/ai-product-drafts", headers, payload: {} }))
        .statusCode
    ).toBe(403);
    auth.permissions = ["catalog.read", "catalog.product.write"];
    expect(
      (await app.inject({ method: "POST", url: "/crm/ai-product-drafts", headers, payload: {} }))
        .statusCode
    ).toBe(201);
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/crm/ai-product-drafts/job",
          headers: { cookie: headers.cookie }
        })
      ).statusCode
    ).toBe(200);
    expect(service.get).toHaveBeenCalledWith("job", "actor");
    expect(service.start).toHaveBeenCalledTimes(1);
    const cancelUrl = "/crm/ai-product-drafts/job/cancel";
    expect(
      (await app.inject({ method: "POST", url: cancelUrl, headers: { cookie: headers.cookie } }))
        .statusCode
    ).toBe(403);
    expect(service.cancel).not.toHaveBeenCalled();
    auth.permissions = ["catalog.read"];
    expect((await app.inject({ method: "POST", url: cancelUrl, headers })).statusCode).toBe(403);
    auth.permissions.push("catalog.product.write");
    expect((await app.inject({ method: "POST", url: cancelUrl, headers })).statusCode).toBe(201);
    expect(service.cancel).toHaveBeenCalledWith("job", "actor");
  } finally {
    await app.close();
  }
});
