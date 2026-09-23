import "reflect-metadata";

import { ConfigModule } from "@nestjs/config";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthService } from "../auth/auth.service.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { CrmReviewsModule } from "./crm-reviews.module.js";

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
});
