import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  numeric,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";

import { banks, catalogSchema } from "./catalog.js";
import { customerAccounts, crmUsers } from "./identity.js";

export const bankReviews = catalogSchema.table(
  "bank_review",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    bankId: bigint("bank_id", { mode: "bigint" })
      .notNull()
      .references(() => banks.id, { onDelete: "restrict" }),
    customerId: bigint("customer_id", { mode: "bigint" })
      .notNull()
      .references(() => customerAccounts.id, { onDelete: "cascade" }),
    rating: numeric("rating", { precision: 3, scale: 2 }).notNull(),
    openingRating: integer("opening_rating").notNull(),
    productRating: integer("product_rating").notNull(),
    serviceRating: integer("service_rating").notNull(),
    digitalRating: integer("digital_rating").notNull(),
    transparencyRating: integer("transparency_rating").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    pros: text("pros"),
    cons: text("cons"),
    status: text("status").default("pending").notNull(),
    moderationNote: text("moderation_note"),
    moderatedBy: bigint("moderated_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    moderatedAt: timestamp("moderated_at", { mode: "date", withTimezone: true }),
    publishedAt: timestamp("published_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true })
  },
  (table) => [
    uniqueIndex("bank_review_public_id_uidx").on(table.publicId),
    uniqueIndex("bank_review_active_bank_customer_uidx")
      .on(table.bankId, table.customerId)
      .where(sql`${table.archivedAt} is null`),
    index("bank_review_bank_status_published_idx")
      .on(table.bankId, table.status, table.publishedAt.desc(), table.publicId.desc())
      .where(sql`${table.archivedAt} is null`),
    index("bank_review_customer_created_idx").on(table.customerId, table.createdAt.desc()),
    index("bank_review_moderated_by_idx").on(table.moderatedBy),
    check("bank_review_rating_chk", sql`${table.rating} between 1 and 5`),
    check("bank_review_opening_rating_chk", sql`${table.openingRating} between 1 and 5`),
    check("bank_review_product_rating_chk", sql`${table.productRating} between 1 and 5`),
    check("bank_review_service_rating_chk", sql`${table.serviceRating} between 1 and 5`),
    check("bank_review_digital_rating_chk", sql`${table.digitalRating} between 1 and 5`),
    check("bank_review_transparency_rating_chk", sql`${table.transparencyRating} between 1 and 5`),
    check(
      "bank_review_title_length_chk",
      sql`char_length(btrim(${table.title})) between 5 and 120`
    ),
    check(
      "bank_review_body_length_chk",
      sql`char_length(btrim(${table.body})) between 30 and 3000`
    ),
    check(
      "bank_review_pros_length_chk",
      sql`${table.pros} is null or char_length(btrim(${table.pros})) between 3 and 1000`
    ),
    check(
      "bank_review_cons_length_chk",
      sql`${table.cons} is null or char_length(btrim(${table.cons})) between 3 and 1000`
    ),
    check("bank_review_status_chk", sql`${table.status} in ('pending', 'published', 'rejected')`),
    check(
      "bank_review_publication_state_chk",
      sql`(${table.status} = 'published' and ${table.publishedAt} is not null)
        or (${table.status} <> 'published' and ${table.publishedAt} is null)`
    )
  ]
);
