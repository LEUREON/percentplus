import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  index,
  inet,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

export const identitySchema = pgSchema("identity");

export const customerAccounts = identitySchema.table(
  "customer_account",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    status: text("status").default("active").notNull(),
    lastLoginAt: timestamp("last_login_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true })
  },
  (table) => [
    uniqueIndex("customer_account_public_id_uidx").on(table.publicId),
    uniqueIndex("customer_account_active_email_uidx")
      .on(sql`lower(${table.email})`)
      .where(sql`${table.archivedAt} is null`),
    index("customer_account_status_updated_at_idx").on(table.status, table.updatedAt.desc()),
    check(
      "customer_account_email_format_chk",
      sql`char_length(${table.email}) between 3 and 254 and ${table.email} ~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$'`
    ),
    check(
      "customer_account_display_name_length_chk",
      sql`char_length(btrim(${table.displayName})) between 2 and 80`
    ),
    check("customer_account_status_chk", sql`${table.status} in ('active', 'blocked', 'archived')`)
  ]
);

export const customerSessions = identitySchema.table(
  "customer_session",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    customerId: bigint("customer_id", { mode: "bigint" })
      .notNull()
      .references(() => customerAccounts.id, { onDelete: "cascade" }),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    csrfTokenHash: char("csrf_token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { mode: "date", withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { mode: "date", withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp("revoked_at", { mode: "date", withTimezone: true }),
    createdIp: inet("created_ip"),
    userAgent: text("user_agent")
  },
  (table) => [
    uniqueIndex("customer_session_public_id_uidx").on(table.publicId),
    uniqueIndex("customer_session_token_hash_uidx").on(table.tokenHash),
    index("customer_session_customer_id_idx").on(table.customerId),
    index("customer_session_active_customer_expires_idx")
      .on(table.customerId, table.expiresAt)
      .where(sql`${table.revokedAt} is null`),
    index("customer_session_active_expires_idx")
      .on(table.expiresAt)
      .where(sql`${table.revokedAt} is null`),
    check("customer_session_token_hash_format_chk", sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check("customer_session_csrf_hash_format_chk", sql`${table.csrfTokenHash} ~ '^[0-9a-f]{64}$'`),
    check("customer_session_expiry_chk", sql`${table.expiresAt} > ${table.createdAt}`)
  ]
);

export const crmUsers = identitySchema.table(
  "crm_user",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    status: text("status").default("active").notNull(),
    lastLoginAt: timestamp("last_login_at", { mode: "date", withTimezone: true }),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdBy: bigint("created_by", { mode: "bigint" }).references((): AnyPgColumn => crmUsers.id, {
      onDelete: "set null"
    }),
    updatedBy: bigint("updated_by", { mode: "bigint" }).references((): AnyPgColumn => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("crm_user_public_id_uidx").on(table.publicId),
    uniqueIndex("crm_user_active_email_uidx")
      .on(sql`lower(${table.email})`)
      .where(sql`${table.archivedAt} is null`),
    index("crm_user_status_updated_at_idx").on(table.status, table.updatedAt.desc()),
    index("crm_user_updated_cursor_idx").on(table.updatedAt.desc(), table.publicId.desc()),
    index("crm_user_created_by_idx").on(table.createdBy),
    index("crm_user_updated_by_idx").on(table.updatedBy),
    check("crm_user_email_not_blank_chk", sql`btrim(${table.email}) <> ''`),
    check("crm_user_display_name_not_blank_chk", sql`btrim(${table.displayName}) <> ''`),
    check("crm_user_status_chk", sql`${table.status} in ('active', 'blocked', 'archived')`),
    check("crm_user_revision_positive_chk", sql`${table.revision} > 0`)
  ]
);

export const roles = identitySchema.table(
  "role",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    isSystem: boolean("is_system").default(true).notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("role_code_uidx").on(table.code),
    check("role_code_format_chk", sql`${table.code} ~ '^[a-z][a-z0-9_]*$'`),
    check("role_name_not_blank_chk", sql`btrim(${table.name}) <> ''`)
  ]
);

export const permissions = identitySchema.table(
  "permission",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("permission_code_uidx").on(table.code),
    check("permission_code_format_chk", sql`${table.code} ~ '^[a-z][a-z0-9_.]*$'`),
    check("permission_name_not_blank_chk", sql`btrim(${table.name}) <> ''`)
  ]
);

export const crmUserRoles = identitySchema.table(
  "crm_user_role",
  {
    userId: bigint("user_id", { mode: "bigint" })
      .notNull()
      .references(() => crmUsers.id, { onDelete: "cascade" }),
    roleId: bigint("role_id", { mode: "bigint" })
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    grantedBy: bigint("granted_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    grantedAt: timestamp("granted_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.roleId], name: "crm_user_role_pk" }),
    index("crm_user_role_role_id_idx").on(table.roleId),
    index("crm_user_role_granted_by_idx").on(table.grantedBy)
  ]
);

export const rolePermissions = identitySchema.table(
  "role_permission",
  {
    roleId: bigint("role_id", { mode: "bigint" })
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: bigint("permission_id", { mode: "bigint" })
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    primaryKey({
      columns: [table.roleId, table.permissionId],
      name: "role_permission_pk"
    }),
    index("role_permission_permission_id_idx").on(table.permissionId)
  ]
);

export const authSessions = identitySchema.table(
  "auth_session",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    userId: bigint("user_id", { mode: "bigint" })
      .notNull()
      .references(() => crmUsers.id, { onDelete: "cascade" }),
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    csrfTokenHash: char("csrf_token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { mode: "date", withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { mode: "date", withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp("revoked_at", { mode: "date", withTimezone: true }),
    createdIp: inet("created_ip"),
    userAgent: text("user_agent")
  },
  (table) => [
    uniqueIndex("auth_session_public_id_uidx").on(table.publicId),
    uniqueIndex("auth_session_token_hash_uidx").on(table.tokenHash),
    index("auth_session_user_id_idx").on(table.userId),
    index("auth_session_active_user_expires_idx")
      .on(table.userId, table.expiresAt)
      .where(sql`${table.revokedAt} is null`),
    index("auth_session_active_expires_idx")
      .on(table.expiresAt)
      .where(sql`${table.revokedAt} is null`),
    check("auth_session_token_hash_format_chk", sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check("auth_session_csrf_hash_format_chk", sql`${table.csrfTokenHash} ~ '^[0-9a-f]{64}$'`),
    check("auth_session_expiry_chk", sql`${table.expiresAt} > ${table.createdAt}`)
  ]
);
