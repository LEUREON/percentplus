import "reflect-metadata";

import { ConfigModule } from "@nestjs/config";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthService } from "../auth/auth.service.js";
import { hashOpaqueToken } from "../auth/auth-crypto.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { CrmReviewsModule } from "./crm-reviews.module.js";
import { CrmReviewsService, reviewCursorId } from "./crm-reviews.service.js";

describe("CrmReviewsModule", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "postgresql://test:test@127.0.0.1:1/test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("resolves authentication dependencies and rejects anonymous requests", async () => {
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), CrmReviewsModule]
    })
      .overrideProvider(DATABASE_CONNECTION)
      .useValue({ close: vi.fn() })
      .overrideProvider(AuthService)
      .useValue({ authenticate: vi.fn() })
      .compile();
    const app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());

    try {
      await app.init();
      await app.getHttpAdapter().getInstance().ready();
      const response = await app.inject({ method: "GET", url: "/crm/reviews" });

      expect(response.statusCode).toBe(401);
      expect(response.json().message).toBe("Authentication is required.");
    } finally {
      await app.close();
    }
  });

  it("injects the review service for an authenticated reader", async () => {
    const listReviews = vi.fn().mockResolvedValue({ items: [], nextCursor: null });
    const auth = { permissions: ["catalog.read"], user: { id: 1n }, csrfTokenHash: hashOpaqueToken("csrf-test") };
    const authenticate = vi.fn().mockResolvedValue(auth);
    const markRead = vi.fn();
    const archive = vi.fn();
    const update = vi.fn().mockResolvedValue({ title: "Updated review" });
    const reviewBanks = vi.fn().mockResolvedValue([]);
    const unreadCount = vi.fn().mockResolvedValue({ count: 2 });
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), CrmReviewsModule]
    })
      .overrideProvider(DATABASE_CONNECTION)
      .useValue({ close: vi.fn() })
      .overrideProvider(AuthService)
      .useValue({ authenticate })
      .overrideProvider(CrmReviewsService)
      .useValue({ listReviews, markRead, archive, unreadCount, update, reviewBanks })
      .compile();
    const app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());

    try {
      await app.init();
      await app.getHttpAdapter().getInstance().ready();
      const response = await app.inject({
        method: "GET",
        url: "/crm/reviews?filter=new",
        headers: { cookie: "bank_scanner_session=test-session" }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ items: [], nextCursor: null });
      expect(listReviews).toHaveBeenCalledWith(1n, undefined, "new", undefined);
      expect(authenticate).toHaveBeenCalledWith("test-session");
      const headers = { cookie: "bank_scanner_session=test-session", origin: "http://127.0.0.1:3001", "x-csrf-token": "csrf-test" };
      const path = "/crm/reviews/00000000-0000-4000-8000-000000000001";
      const payload = { title: "Updated review", body: "Full review text with more than thirty characters.",
        openingRating: 4, productRating: 4, serviceRating: 4, digitalRating: 4, transparencyRating: 4,
        updatedAt: "2026-09-23T12:00:00.000Z" };
      expect((await app.inject({ method: "PATCH", url: path, headers, payload })).statusCode).toBe(403);
      expect(update).not.toHaveBeenCalled();
      expect((await app.inject({ method: "GET", url: "/crm/reviews/banks", headers })).json()).toEqual([]);
      await app.inject({ method: "GET", url: "/crm/reviews?bankPublicId=00000000-0000-4000-8000-000000000002", headers });
      expect(listReviews).toHaveBeenLastCalledWith(1n, undefined, undefined, "00000000-0000-4000-8000-000000000002");
      expect((await app.inject({ method: "GET", url: "/crm/reviews/unread-count", headers })).json()).toEqual({ count: 2 });
      expect(unreadCount).toHaveBeenCalledWith(1n);
      expect((await app.inject({ method: "POST", url: path + "/read", headers })).statusCode).toBe(204);
      expect(markRead).toHaveBeenCalledWith("00000000-0000-4000-8000-000000000001", 1n);
      expect((await app.inject({ method: "DELETE", url: path, headers })).statusCode).toBe(403);
      expect(archive).not.toHaveBeenCalled();
      auth.permissions.push("catalog.bank.write");
      expect((await app.inject({ method: "PATCH", url: path, headers: { ...headers, "x-csrf-token": "wrong" }, payload })).statusCode).toBe(403);
      expect(update).not.toHaveBeenCalled();
      expect((await app.inject({ method: "PATCH", url: path, headers, payload })).statusCode).toBe(200);
      expect(update).toHaveBeenCalledWith("00000000-0000-4000-8000-000000000001", payload, auth, expect.any(String));
      expect((await app.inject({ method: "DELETE", url: path, headers: { ...headers, "x-csrf-token": "wrong" } })).statusCode).toBe(403);
      expect(archive).not.toHaveBeenCalled();
      expect((await app.inject({ method: "DELETE", url: path, headers })).statusCode).toBe(204);
      expect(archive).toHaveBeenCalledWith("00000000-0000-4000-8000-000000000001", auth, expect.any(String));
      expect((await app.inject({ method: "PATCH", url: path, headers, payload: { status: "published" } })).statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it("validates numeric keyset cursors", () => {
    expect(reviewCursorId()).toBeUndefined();
    expect(reviewCursorId(Buffer.from("123").toString("base64url"))).toBe(123n);
    for (const value of ["", "!", Buffer.from("-1").toString("base64url"), Buffer.from("9223372036854775808").toString("base64url")]) {
      expect(() => reviewCursorId(value)).toThrow("Invalid review cursor.");
    }
  });
});
