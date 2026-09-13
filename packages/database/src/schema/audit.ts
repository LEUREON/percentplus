import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  inet,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uuid
} from "drizzle-orm/pg-core";

import { crmUsers } from "./identity.js";

export const auditSchema = pgSchema("audit");

export const auditLogs = auditSchema.table(
  "audit_log",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    actorUserId: bigint("actor_user_id", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: bigint("entity_id", { mode: "bigint" }),
    entityPublicId: uuid("entity_public_id"),
    requestId: text("request_id").notNull(),
    beforeState: jsonb("before"),
    afterState: jsonb("after"),
    ipAddress: inet("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("audit_log_actor_user_created_at_idx").on(table.actorUserId, table.createdAt.desc()),
    index("audit_log_entity_created_at_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt.desc()
    ),
    index("audit_log_request_id_idx").on(table.requestId),
    index("audit_log_created_at_idx").on(table.createdAt.desc()),
    check("audit_log_action_not_blank_chk", sql`btrim(${table.action}) <> ''`),
    check("audit_log_entity_type_not_blank_chk", sql`btrim(${table.entityType}) <> ''`),
    check("audit_log_request_id_not_blank_chk", sql`btrim(${table.requestId}) <> ''`)
  ]
);
