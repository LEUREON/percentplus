import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  primaryKey,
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
      sql`char_length(btrim(${table.title})) between 1 and 120`
    ),
    check(
      "bank_review_body_length_chk",
      sql`char_length(btrim(${table.body})) between 1 and 10000`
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

export const bankReviewReactions = catalogSchema.table(
  "bank_review_reaction",
  {
    reviewId: bigint("review_id", { mode: "bigint" })
      .notNull()
      .references(() => bankReviews.id, { onDelete: "cascade" }),
    customerId: bigint("customer_id", { mode: "bigint" })
      .notNull()
      .references(() => customerAccounts.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // 'like' | 'dislike'
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("bank_review_reaction_uidx").on(table.reviewId, table.customerId),
    index("bank_review_reaction_customer_idx").on(table.customerId),
    check("bank_review_reaction_type_chk", sql`${table.type} in ('like', 'dislike')`)
  ]
);

export const bankReviewReads = catalogSchema.table(
  "bank_review_read",
  {
    reviewId: bigint("review_id", { mode: "bigint" }).notNull()
      .references(() => bankReviews.id, { onDelete: "cascade" }),
    crmUserId: bigint("crm_user_id", { mode: "bigint" }).notNull()
      .references(() => crmUsers.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [primaryKey({ columns: [table.crmUserId, table.reviewId] }),
    index("bank_review_read_review_idx").on(table.reviewId)]
);

export const bankReviewComments = catalogSchema.table(
  "bank_review_comment",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    reviewId: bigint("review_id", { mode: "bigint" })
      .notNull()
      .references(() => bankReviews.id, { onDelete: "cascade" }),
    customerId: bigint("customer_id", { mode: "bigint" })
      .notNull()
      .references(() => customerAccounts.id, { onDelete: "cascade" }),
    parentId: bigint("parent_id", { mode: "bigint" }),
    body: text("body").notNull(),
    status: text("status").default("published").notNull(), // 'pending', 'published', 'rejected'
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true })
  },
  (table) => [
    uniqueIndex("bank_review_comment_public_id_uidx").on(table.publicId),
    index("bank_review_comment_review_idx").on(table.reviewId, table.createdAt.asc()),
    index("bank_review_comment_customer_idx").on(table.customerId),
    index("bank_review_comment_parent_idx").on(table.parentId),
    check(
      "bank_review_comment_body_length_chk",
      sql`char_length(btrim(${table.body})) between 1 and 2000`
    ),
    check("bank_review_comment_status_chk", sql`${table.status} in ('pending', 'published', 'rejected')`),
    foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
      name: "bank_review_comment_parent_id_fk"
    }).onDelete("cascade")
  ]
);

export const bankReviewCommentReactions = catalogSchema.table(
  "bank_review_comment_reaction",
  {
    commentId: bigint("comment_id", { mode: "bigint" })
      .notNull()
      .references(() => bankReviewComments.id, { onDelete: "cascade" }),
    customerId: bigint("customer_id", { mode: "bigint" })
      .notNull()
      .references(() => customerAccounts.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // 'like' | 'dislike'
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("bank_review_comment_reaction_uidx").on(table.commentId, table.customerId),
    index("bank_review_comment_reaction_customer_idx").on(table.customerId),
    check("bank_review_comment_reaction_type_chk", sql`${table.type} in ('like', 'dislike')`)
  ]
);
