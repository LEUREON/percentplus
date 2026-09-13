import { bigint, index, primaryKey, timestamp } from "drizzle-orm/pg-core";

import { depositOffers, investmentProducts } from "./catalog.js";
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

export const customerInvestmentFavorites = identitySchema.table(
  "customer_investment_favorite",
  {
    customerId: bigint("customer_id", { mode: "bigint" })
      .notNull()
      .references(() => customerAccounts.id, { onDelete: "cascade" }),
    investmentProductId: bigint("investment_product_id", { mode: "bigint" })
      .notNull()
      .references(() => investmentProducts.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    primaryKey({
      columns: [table.customerId, table.investmentProductId],
      name: "customer_investment_favorite_pk"
    }),
    index("customer_investment_favorite_product_idx").on(table.investmentProductId)
  ]
);
