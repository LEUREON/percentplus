import "reflect-metadata";

import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { HttpAdapterHost, NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { parseApiEnvironment } from "@bank-scanner/config/runtime";

import { AppModule } from "./app.module.js";
import { trustedProxyAddresses } from "./trusted-proxy.js";
import {
  DiagnosticExceptionFilter,
  diagnosticFastifyOptions,
  logDiagnostic,
  registerDiagnosticHooks
} from "./runtime-diagnostics.js";

import { isAllowedOrigin } from "./auth/origin-utils.js";
import { OFFERS_IMPORT_BODY_LIMIT } from "./crm-offers/offers-transfer.js";
import { diagnosticError } from "@bank-scanner/contracts/diagnostics";
import { AI_DOCUMENT_BODY_LIMIT } from "@bank-scanner/contracts/ai-rate-auditor";

async function bootstrap(): Promise<void> {
  const adapter = new FastifyAdapter({
    logger: false,
    ...diagnosticFastifyOptions,
    trustProxy: trustedProxyAddresses(process.env.API_TRUSTED_PROXY_IPS)
  });
  adapter.getInstance().addHook("onRoute", (route) => {
    if (route.url.endsWith("/crm/ai-rate-auditor/documents")) route.bodyLimit = AI_DOCUMENT_BODY_LIMIT;
    if (route.url.endsWith("/crm/ai-product-drafts")) route.bodyLimit = AI_DOCUMENT_BODY_LIMIT;
    if (route.url.endsWith("/crm/offers-sync/import")) route.bodyLimit = OFFERS_IMPORT_BODY_LIMIT;
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    bufferLogs: true
  });

  app.enableShutdownHooks();
  app.setGlobalPrefix("api/v1");

  const fastify = app.getHttpAdapter().getInstance();

  registerDiagnosticHooks(fastify);
  app.useGlobalFilters(new DiagnosticExceptionFilter(app.get(HttpAdapterHost)));

  const configService = app.get(ConfigService);
  const environment = parseApiEnvironment({
    ...process.env,
    API_HOST: configService.get<string>("API_HOST"),
    API_PORT: configService.get<string>("API_PORT"),
    AUTH_COOKIE_SECURE: configService.get<string>("AUTH_COOKIE_SECURE"),
    AUTH_SESSION_TTL_SECONDS: configService.get<string>("AUTH_SESSION_TTL_SECONDS"),
    CONSULTATION_CONSENT_VERSION: configService.get<string>("CONSULTATION_CONSENT_VERSION"),
    CONSULTATION_INTAKE_ENABLED: configService.get<string>("CONSULTATION_INTAKE_ENABLED"),
    CONSULTATION_PHONE_HMAC_KEY: configService.get<string>("CONSULTATION_PHONE_HMAC_KEY"),
    CONSULTATION_RETENTION_DAYS: configService.get<string>("CONSULTATION_RETENTION_DAYS"),
    CRM_ORIGIN: configService.get<string>("CRM_ORIGIN"),
    DATABASE_URL: configService.get<string>("DATABASE_URL"),
    DB_CONNECTION_TIMEOUT_MS: configService.get<string>("DB_CONNECTION_TIMEOUT_MS"),
    DB_IDLE_TIMEOUT_MS: configService.get<string>("DB_IDLE_TIMEOUT_MS"),
    DB_POOL_MAX: configService.get<string>("DB_POOL_MAX"),
    PERSONAL_DATA_OPERATOR_NAME: configService.get<string>("PERSONAL_DATA_OPERATOR_NAME"),
    PUBLIC_SITE_ORIGIN: configService.get<string>("PUBLIC_SITE_ORIGIN")
  });

  app.enableCors({
    credentials: true,
    exposedHeaders: ["x-request-id"],
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    origin: (origin: string | undefined, callback: (err: Error | null, allow: boolean) => void) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (
        isAllowedOrigin(origin, environment.CRM_ORIGIN) ||
        isAllowedOrigin(origin, environment.PUBLIC_SITE_ORIGIN)
      ) {
        callback(null, true);
        return;
      }
      callback(null, false);
    }
  });

  await app.listen({
    host: environment.API_HOST,
    port: environment.API_PORT
  });

  Logger.log(
    `API is listening on http://${environment.API_HOST}:${environment.API_PORT}/api/v1`,
    "Bootstrap"
  );
}

void bootstrap().catch((error: unknown) => {
  logDiagnostic("api", "startup_failure", diagnosticError(error));
  const message = error instanceof Error ? error.message : "Unknown bootstrap error";
  Logger.error(message, undefined, "Bootstrap");
  console.error(error);
  process.exitCode = 1;
});
