import { z } from "zod";

const databaseEnvironmentSchema = z.object({
  DATABASE_URL: z.string().min(1),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(5_000),
  DB_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(300_000).default(10_000),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10)
});

const apiEnvironmentSchema = databaseEnvironmentSchema.extend({
  API_HOST: z.string().min(1).default("127.0.0.1"),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(4_000),
  AUTH_COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  AUTH_SESSION_TTL_SECONDS: z.coerce.number().int().min(900).max(604_800).default(28_800),
  CONSULTATION_CONSENT_VERSION: z.string().min(1).max(100).default("synthetic-2026-07"),
  CONSULTATION_INTAKE_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  CONSULTATION_PHONE_HMAC_KEY: z.string().max(500).default(""),
  CONSULTATION_RETENTION_DAYS: z.coerce.number().int().min(1).max(3_650).default(365),
  CRM_ORIGIN: z.string().url().default("http://127.0.0.1:3001"),
  PERSONAL_DATA_OPERATOR_NAME: z.string().max(500).default(""),
  PUBLIC_SITE_ORIGIN: z.string().url().default("http://127.0.0.1:3000")
});

export type DatabaseEnvironment = z.infer<typeof databaseEnvironmentSchema>;
export type ApiEnvironment = z.infer<typeof apiEnvironmentSchema>;

export function parseDatabaseEnvironment(environment: NodeJS.ProcessEnv): DatabaseEnvironment {
  return databaseEnvironmentSchema.parse(environment);
}

export function parseApiEnvironment(environment: NodeJS.ProcessEnv): ApiEnvironment {
  return apiEnvironmentSchema.parse(environment);
}
