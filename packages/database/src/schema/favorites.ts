import { bigint, index, primaryKey, timestamp } from "drizzle-orm/pg-core";

import { depositOffers } from "./catalog.js";
import { customerAccounts, identitySchema } from "./identity.js";

export const customerDepositFavorites = identitySchema.table(
  "customer_deposit_favorite",
  {
    customerId: bigint("customer_id", { mode: "bigint" })
      .notNull()
      .references(() => customerAccounts.id, { onDelete: "cascade" }),
    depositOfferId: bigint("deposit_offer_id", { mode: "bigint" })
      .notNull()
      .references(() => depositOffers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    primaryKey({
      columns: [table.customerId, table.depositOfferId],
      name: "customer_deposit_favorite_pk"
    }),
    index("customer_deposit_favorite_offer_idx").on(table.depositOfferId)
  ]
);

