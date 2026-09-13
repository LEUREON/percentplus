import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  check,
  index,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";

import { banks, catalogSchema } from "./catalog.js";

export const bankComplaints = catalogSchema.table(
  "bank_complaint",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    bankId: bigint("bank_id", { mode: "bigint" })
      .notNull()
      .references(() => banks.id, { onDelete: "restrict" }),
    fullName: text("full_name").notNull(),
    birthDate: text("birth_date").notNull(),
    phone: text("phone").notNull(),
    phoneSearchHash: char("phone_search_hash", { length: 64 }).notNull(),
    body: text("body").notNull(),
    consentAcceptedAt: timestamp("consent_accepted_at", { mode: "date", withTimezone: true })
      .defaultNow()
      .notNull(),
    status: text("status").default("new").notNull(),
    idempotencyKeyHash: char("idempotency_key_hash", { length: 64 }).notNull(),
    submissionHash: char("submission_hash", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("bank_complaint_public_id_uidx").on(table.publicId),
    uniqueIndex("bank_complaint_idempotency_key_hash_uidx").on(table.idempotencyKeyHash),
    index("bank_complaint_bank_status_created_idx").on(
      table.bankId,
      table.status,
      table.createdAt.desc()
    ),
    index("bank_complaint_phone_hash_idx").on(table.phoneSearchHash, table.createdAt.desc()),
    check(
      "bank_complaint_full_name_length_chk",
      sql`char_length(btrim(${table.fullName})) between 5 and 200`
    ),
    check(
      "bank_complaint_birth_date_format_chk",
      sql`${table.birthDate} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`
    ),
    check("bank_complaint_phone_format_chk", sql`${table.phone} ~ '^\\+7[0-9]{10}$'`),
    check("bank_complaint_phone_hash_chk", sql`${table.phoneSearchHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "bank_complaint_body_length_chk",
      sql`char_length(btrim(${table.body})) between 30 and 4000`
    ),
    check(
      "bank_complaint_status_chk",
      sql`${table.status} in ('new', 'sent_to_bank', 'resolved', 'rejected')`
    ),
    check(
      "bank_complaint_idempotency_hash_chk",
      sql`${table.idempotencyKeyHash} ~ '^[0-9a-f]{64}$'`
    ),
    check("bank_complaint_submission_hash_chk", sql`${table.submissionHash} ~ '^[0-9a-f]{64}$'`)
  ]
);
