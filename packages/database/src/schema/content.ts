import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  integer,
  check,
  customType,
  index,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";

import { crmUsers, customerAccounts } from "./identity.js";

export const contentSchema = pgSchema("content");

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea"
});

export const bankLogoFiles = contentSchema.table(
  "bank_logo_file",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: bigint("byte_size", { mode: "number" }).notNull(),
    width: bigint("width", { mode: "number" }).notNull(),
    height: bigint("height", { mode: "number" }).notNull(),
    content: bytea("content").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    createdBy: bigint("created_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("bank_logo_file_public_id_uidx").on(table.publicId),
    index("bank_logo_file_created_by_idx").on(table.createdBy),
    check("bank_logo_file_mime_type_chk", sql`${table.mimeType} in ('image/png', 'image/webp')`),
    check("bank_logo_file_byte_size_chk", sql`${table.byteSize} between 1 and 524288`),
    check(
      "bank_logo_file_dimensions_chk",
      sql`${table.width} between 128 and 2048 and ${table.height} between 128 and 2048`
    )
  ]
);

export const customerAvatarFiles = contentSchema.table(
  "customer_avatar_file",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    customerId: bigint("customer_id", { mode: "bigint" })
      .notNull()
      .references(() => customerAccounts.id, { onDelete: "cascade" }),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: bigint("byte_size", { mode: "number" }).notNull(),
    width: bigint("width", { mode: "number" }).notNull(),
    height: bigint("height", { mode: "number" }).notNull(),
    content: bytea("content").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("customer_avatar_file_public_id_uidx").on(table.publicId),
    uniqueIndex("customer_avatar_file_customer_id_uidx").on(table.customerId),
    check(
      "customer_avatar_file_mime_type_chk",
      sql`${table.mimeType} in ('image/png', 'image/webp')`
    ),
    check("customer_avatar_file_byte_size_chk", sql`${table.byteSize} between 1 and 524288`),
    check(
      "customer_avatar_file_dimensions_chk",
      sql`${table.width} between 128 and 2048 and ${table.height} between 128 and 2048`
    )
  ]
);

export const siteSettings = contentSchema.table(
  "site_setting",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    key: text("key").default("primary").notNull(),
    seo: jsonb("seo").$type<Record<string, unknown>>().notNull(),
    features: jsonb("features")
      .$type<Record<string, unknown>>()
      .default(sql`'{}'::jsonb`)
      .notNull(),
    aiAccess: jsonb("ai_access").$type<Record<string, unknown>>().notNull(),
    advertising: jsonb("advertising").$type<Record<string, unknown>>().notNull(),
    analytics: jsonb("analytics").$type<Record<string, unknown>>().notNull(),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedBy: bigint("updated_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("site_setting_public_id_uidx").on(table.publicId),
    uniqueIndex("site_setting_key_uidx").on(table.key),
    index("site_setting_updated_by_idx").on(table.updatedBy),
    check("site_setting_key_chk", sql`${table.key} = 'primary'`),
    check("site_setting_revision_positive_chk", sql`${table.revision} > 0`)
  ]
);

export const commonFiles = contentSchema.table(
  "common_file",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: bigint("byte_size", { mode: "number" }).notNull(),
    content: bytea("content").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    createdBy: bigint("created_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("common_file_public_id_uidx").on(table.publicId),
    index("common_file_created_by_idx").on(table.createdBy)
  ]
);

// Private module state: never exposed through public site settings.
export const aiAuditorState = contentSchema.table("ai_auditor_state", {
  key: text("key").primaryKey(),
  data: jsonb("data")
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const aiAuditorDocuments = contentSchema.table("ai_auditor_document", {
  publicId: uuid("public_id").primaryKey().defaultRandom(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  content: bytea("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const catalogAutomationSettings = contentSchema.table(
  "catalog_automation_settings",
  {
    key: text("key").primaryKey().default("primary"),
    settings: jsonb("settings")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    actorPublicId: uuid("actor_public_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [check("catalog_automation_settings_key_check", sql`${table.key} = 'primary'`)]
);

export const catalogAutomationRuns = contentSchema.table(
  "catalog_automation_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trigger: text("trigger").notNull(),
    scheduleKey: text("schedule_key").unique(),
    actorPublicId: uuid("actor_public_id").notNull(),
    settings: jsonb("settings").$type<Record<string, unknown>>().notNull(),
    cancelled: boolean("cancelled").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true })
  },
  (table) => [
    check("catalog_automation_run_trigger_check", sql`${table.trigger} IN ('manual','schedule')`)
  ]
);

export const catalogAutomationTasks = contentSchema.table(
  "catalog_automation_task",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => catalogAutomationRuns.id),
    bankPublicId: uuid("bank_public_id").notNull(),
    bankName: text("bank_name").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    leaseToken: uuid("lease_token"),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    lastError: text("last_error"),
    events: jsonb("events")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default(sql`'[]'::jsonb`)
  },
  (table) => [
    uniqueIndex("catalog_automation_task_run_id_bank_public_id_kind_key").on(
      table.runId,
      table.bankPublicId,
      table.kind
    ),
    index("catalog_automation_task_due").on(table.status, table.nextAttemptAt),
    check("catalog_automation_task_kind_check", sql`${table.kind} IN ('discover','refresh')`),
    check(
      "catalog_automation_task_status_check",
      sql`${table.status} IN ('queued','running','retry','completed','attention')`
    )
  ]
);

export const catalogAutomationBudgets = contentSchema.table("catalog_automation_budget", {
  day: date("day").primaryKey(),
  modelCalls: integer("model_calls").notNull().default(0),
  tasks: integer("tasks").notNull().default(0)
});
