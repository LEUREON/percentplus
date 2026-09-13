import { sql } from "drizzle-orm";
import { bigint, check, index, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { catalogSchema, depositOffers } from "./catalog.js";

export const depositOfferDataIssues = catalogSchema.table(
  "deposit_offer_data_issue",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    depositOfferId: bigint("deposit_offer_id", { mode: "bigint" })
      .notNull()
      .references(() => depositOffers.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(),
    message: text("message").notNull(),
    pageUrl: text("page_url"),
    status: text("status").default("new").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("deposit_offer_data_issue_public_id_uidx").on(table.publicId),
    index("deposit_offer_data_issue_offer_status_created_idx").on(
      table.depositOfferId,
      table.status,
      table.createdAt.desc()
    ),
    check("deposit_offer_data_issue_kind_chk", sql`${table.kind} in ('stale', 'incorrect', 'other')`),
    check("deposit_offer_data_issue_status_chk", sql`${table.status} in ('new', 'in_review', 'resolved')`),
    check(
      "deposit_offer_data_issue_message_length_chk",
      sql`char_length(btrim(${table.message})) between 10 and 2000`
    )
  ]
);
