import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  check,
  index,
  inet,
  integer,
  numeric,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";

import { depositOffers } from "./catalog.js";
import { crmUsers } from "./identity.js";

export const consultationsSchema = pgSchema("consultations");

export const consultationRequests = consultationsSchema.table(
  "consultation_request",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    requestKind: text("request_kind").default("financial_selection").notNull(),
    depositOfferId: bigint("deposit_offer_id", { mode: "bigint" }).references(
      () => depositOffers.id,
      { onDelete: "restrict" }
    ),
    name: text("name"),
    phone: text("phone"),
    email: text("email"),
    preferredContactMethod: text("preferred_contact_method").notNull(),
    preferredContactTime: text("preferred_contact_time"),
    desiredAmount: numeric("desired_amount", { precision: 18, scale: 2 }),
    desiredTermDays: integer("desired_term_days"),
    currencyCode: char("currency_code", { length: 3 }),
    regionCode: text("region_code"),
    comment: text("comment"),
    flags: text("flags").array().default(sql`'{}'`).notNull(),
    status: text("status").default("new").notNull(),
    assignedTo: bigint("assigned_to", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    assignedBy: bigint("assigned_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    assignedAt: timestamp("assigned_at", { mode: "date", withTimezone: true }),
    nextContactAt: timestamp("next_contact_at", { mode: "date", withTimezone: true }),
    phoneSearchHash: char("phone_search_hash", { length: 64 }),
    idempotencyKeyHash: char("idempotency_key_hash", { length: 64 }).notNull(),
    submissionHash: char("submission_hash", { length: 64 }).notNull(),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    retentionUntil: timestamp("retention_until", { mode: "date", withTimezone: true }).notNull(),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    closedAt: timestamp("closed_at", { mode: "date", withTimezone: true }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    anonymizedAt: timestamp("anonymized_at", { mode: "date", withTimezone: true }),
    anonymizedBy: bigint("anonymized_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("consultation_request_public_id_uidx").on(table.publicId),
    uniqueIndex("consultation_request_idempotency_key_hash_uidx").on(table.idempotencyKeyHash),
    index("consultation_request_status_created_cursor_idx").on(
      table.status,
      table.createdAt.desc(),
      table.publicId.desc()
    ),
    index("consultation_request_kind_status_created_idx").on(
      table.requestKind,
      table.status,
      table.createdAt.desc(),
      table.publicId.desc()
    ),
    index("consultation_request_created_cursor_idx").on(
      table.createdAt.desc(),
      table.publicId.desc()
    ),
    index("consultation_request_assigned_status_created_idx").on(
      table.assignedTo,
      table.status,
      table.createdAt.desc()
    ),
    index("consultation_request_assigned_next_contact_idx")
      .on(table.assignedTo, table.nextContactAt)
      .where(
        sql`${table.nextContactAt} is not null and ${table.status} in ('assigned', 'contacted', 'scheduled')`
      ),
    index("consultation_request_deposit_offer_id_idx").on(table.depositOfferId),
    index("consultation_request_assigned_by_idx").on(table.assignedBy),
    index("consultation_request_anonymized_by_idx").on(table.anonymizedBy),
    index("consultation_request_phone_hash_idx")
      .on(table.phoneSearchHash)
      .where(sql`${table.phoneSearchHash} is not null and ${table.anonymizedAt} is null`),
    index("consultation_request_retention_due_idx")
      .on(table.retentionUntil)
      .where(sql`${table.anonymizedAt} is null`),
    check(
      "consultation_request_kind_chk",
      sql`${table.requestKind} in ('financial', 'financial_selection', 'legal')`
    ),
    check(
      "consultation_request_contact_method_chk",
      sql`${table.preferredContactMethod} in ('phone', 'email')`
    ),
    check(
      "consultation_request_status_chk",
      sql`${table.status} in ('new', 'assigned', 'contacted', 'scheduled', 'completed', 'declined', 'spam')`
    ),
    check(
      "consultation_request_currency_chk",
      sql`${table.currencyCode} is null or ${table.currencyCode} ~ '^[A-Z]{3}$'`
    ),
    check(
      "consultation_request_desired_amount_chk",
      sql`${table.desiredAmount} is null or ${table.desiredAmount} >= 0`
    ),
    check(
      "consultation_request_desired_term_chk",
      sql`${table.desiredTermDays} is null or ${table.desiredTermDays} > 0`
    ),
    check(
      "consultation_request_phone_hash_chk",
      sql`${table.phoneSearchHash} is null or ${table.phoneSearchHash} ~ '^[0-9a-f]{64}$'`
    ),
    check(
      "consultation_request_idempotency_hash_chk",
      sql`${table.idempotencyKeyHash} ~ '^[0-9a-f]{64}$'`
    ),
    check(
      "consultation_request_submission_hash_chk",
      sql`${table.submissionHash} ~ '^[0-9a-f]{64}$'`
    ),
    check("consultation_request_revision_chk", sql`${table.revision} > 0`),
    check(
      "consultation_request_personal_data_chk",
      sql`(${table.anonymizedAt} is null and ${table.name} is not null and ${table.phone} is not null and ${table.phoneSearchHash} is not null) or (${table.anonymizedAt} is not null and ${table.name} is null and ${table.phone} is null and ${table.email} is null and ${table.phoneSearchHash} is null)`
    )
  ]
);

export const consultationRequestTopics = consultationsSchema.table(
  "consultation_request_topic",
  {
    consultationRequestId: bigint("consultation_request_id", { mode: "bigint" })
      .notNull()
      .references(() => consultationRequests.id, { onDelete: "cascade" }),
    topicCode: text("topic_code").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    primaryKey({
      columns: [table.consultationRequestId, table.topicCode],
      name: "consultation_request_topic_pk"
    }),
    index("consultation_request_topic_code_request_idx").on(
      table.topicCode,
      table.consultationRequestId
    ),
    check(
      "consultation_request_topic_code_chk",
      sql`${table.topicCode} in ('claim_assistance', 'contract_review', 'deposit_selection', 'fees_and_charges', 'financial_plan', 'investment_products', 'portfolio_review', 'savings_strategy')`
    )
  ]
);

export const consentRecords = consultationsSchema.table(
  "consent_record",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    consultationRequestId: bigint("consultation_request_id", { mode: "bigint" })
      .notNull()
      .references(() => consultationRequests.id, { onDelete: "restrict" }),
    consentType: text("consent_type").notNull(),
    documentVersion: text("document_version").notNull(),
    documentUrl: text("document_url").notNull(),
    documentHash: char("document_hash", { length: 64 }).notNull(),
    acceptedAt: timestamp("accepted_at", { mode: "date", withTimezone: true })
      .defaultNow()
      .notNull(),
    ipAddress: inet("ip_address").notNull(),
    userAgent: text("user_agent"),
    revokedAt: timestamp("revoked_at", { mode: "date", withTimezone: true })
  },
  (table) => [
    uniqueIndex("consent_record_public_id_uidx").on(table.publicId),
    uniqueIndex("consent_record_request_type_uidx").on(
      table.consultationRequestId,
      table.consentType
    ),
    check(
      "consent_record_type_chk",
      sql`${table.consentType} in ('personal_data_processing', 'consultation_contact', 'marketing')`
    ),
    check("consent_record_version_not_blank_chk", sql`btrim(${table.documentVersion}) <> ''`),
    check("consent_record_url_not_blank_chk", sql`btrim(${table.documentUrl}) <> ''`),
    check("consent_record_hash_chk", sql`${table.documentHash} ~ '^[0-9a-f]{64}$'`)
  ]
);

export const consultationComments = consultationsSchema.table(
  "consultation_comment",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    consultationRequestId: bigint("consultation_request_id", { mode: "bigint" })
      .notNull()
      .references(() => consultationRequests.id, { onDelete: "cascade" }),
    authorUserId: bigint("author_user_id", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    body: text("body"),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    anonymizedAt: timestamp("anonymized_at", { mode: "date", withTimezone: true })
  },
  (table) => [
    uniqueIndex("consultation_comment_public_id_uidx").on(table.publicId),
    index("consultation_comment_request_created_idx").on(
      table.consultationRequestId,
      table.createdAt
    ),
    index("consultation_comment_author_user_id_idx").on(table.authorUserId),
    check(
      "consultation_comment_body_chk",
      sql`(${table.anonymizedAt} is null and ${table.body} is not null and btrim(${table.body}) <> '') or (${table.anonymizedAt} is not null and ${table.body} is null)`
    )
  ]
);
