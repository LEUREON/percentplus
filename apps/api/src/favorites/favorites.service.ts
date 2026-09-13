import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type {
  CustomerFavoritesResponse,
  FavoriteItem,
  FavoriteItemReference,
  FavoriteKind
} from "@bank-scanner/contracts/favorites";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  banks,
  customerDepositFavorites,
  customerInvestmentFavorites,
  depositOffers,
  depositProducts,
  investmentProducts,
  investmentProductVersions
} from "@bank-scanner/database/schema";

import { DATABASE_CONNECTION } from "../database/database.tokens.js";

@Injectable()
export class FavoritesService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async list(customerId: bigint): Promise<CustomerFavoritesResponse> {
    const [depositRows, investmentRows] = await Promise.all([
      this.connection.database
        .select({
          bankName: banks.name,
          createdAt: customerDepositFavorites.createdAt,
          name: depositProducts.name,
          publicId: depositOffers.publicId
        })
        .from(customerDepositFavorites)
        .innerJoin(depositOffers, eq(depositOffers.id, customerDepositFavorites.depositOfferId))
        .innerJoin(depositProducts, eq(depositProducts.id, depositOffers.depositProductId))
        .innerJoin(banks, eq(banks.id, depositProducts.bankId))
        .where(
          and(
            eq(customerDepositFavorites.customerId, customerId),
            eq(depositOffers.status, "active"),
            isNull(depositOffers.archivedAt),
            eq(depositProducts.status, "active"),
            isNull(depositProducts.archivedAt)
          )
        )
        .orderBy(desc(customerDepositFavorites.createdAt)),
      this.connection.database
        .select({
          bankName: banks.name,
          createdAt: customerInvestmentFavorites.createdAt,
          name: investmentProductVersions.name,
          publicId: investmentProducts.publicId
        })
        .from(customerInvestmentFavorites)
        .innerJoin(
          investmentProducts,
          eq(investmentProducts.id, customerInvestmentFavorites.investmentProductId)
        )
        .innerJoin(
          investmentProductVersions,
          eq(investmentProductVersions.id, investmentProducts.currentPublishedVersionId)
        )
        .innerJoin(banks, eq(banks.id, investmentProducts.bankId))
        .where(
          and(
            eq(customerInvestmentFavorites.customerId, customerId),
            eq(investmentProducts.status, "active"),
            isNull(investmentProducts.archivedAt)
          )
        )
        .orderBy(desc(customerInvestmentFavorites.createdAt))
    ]);

    const favorites: Array<FavoriteItem & { createdAt: Date }> = [
      ...depositRows.map((row) => ({
        bankName: row.bankName,
        createdAt: row.createdAt,
        href: `/deposits/${row.publicId}`,
        kind: "deposit" as const,
        name: row.name,
        publicId: row.publicId
      })),
      ...investmentRows.map((row) => ({
        bankName: row.bankName,
        createdAt: row.createdAt,
        href: `/investments/${row.publicId}`,
        kind: "investment" as const,
        name: row.name,
        publicId: row.publicId
      }))
    ];

    return {
      favorites: favorites
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
        .map(({ bankName, href, kind, name, publicId }) => ({
          bankName,
          href,
          kind,
          name,
          publicId
        }))
    };
  }

  async add(
    customerId: bigint,
    kind: FavoriteKind,
    publicId: string
  ): Promise<CustomerFavoritesResponse> {
    if (kind === "deposit") {
      const offerId = await this.depositId(publicId);
      await this.connection.database
        .insert(customerDepositFavorites)
        .values({ customerId, depositOfferId: offerId })
        .onConflictDoNothing();
    } else {
      const productId = await this.investmentId(publicId);
      await this.connection.database
        .insert(customerInvestmentFavorites)
        .values({ customerId, investmentProductId: productId })
        .onConflictDoNothing();
    }
    return this.list(customerId);
  }

  async remove(
    customerId: bigint,
    kind: FavoriteKind,
    publicId: string
  ): Promise<CustomerFavoritesResponse> {
    if (kind === "deposit") {
      const rows = await this.connection.database
        .select({ id: depositOffers.id })
        .from(depositOffers)
        .where(eq(depositOffers.publicId, publicId))
        .limit(1);
      if (rows[0] !== undefined) {
        await this.connection.database
          .delete(customerDepositFavorites)
          .where(
            and(
              eq(customerDepositFavorites.customerId, customerId),
              eq(customerDepositFavorites.depositOfferId, rows[0].id)
            )
          );
      }
    } else {
      const rows = await this.connection.database
        .select({ id: investmentProducts.id })
        .from(investmentProducts)
        .where(eq(investmentProducts.publicId, publicId))
        .limit(1);
      if (rows[0] !== undefined) {
        await this.connection.database
          .delete(customerInvestmentFavorites)
          .where(
            and(
              eq(customerInvestmentFavorites.customerId, customerId),
              eq(customerInvestmentFavorites.investmentProductId, rows[0].id)
            )
          );
      }
    }
    return this.list(customerId);
  }

  async merge(
    customerId: bigint,
    references: FavoriteItemReference[]
  ): Promise<CustomerFavoritesResponse> {
    const depositIds = [
      ...new Set(
        references.filter(({ kind }) => kind === "deposit").map(({ publicId }) => publicId)
      )
    ];
    const investmentIds = [
      ...new Set(
        references.filter(({ kind }) => kind === "investment").map(({ publicId }) => publicId)
      )
    ];

    await this.connection.database.transaction(async (transaction) => {
      if (depositIds.length > 0) {
        const rows = await transaction
          .select({ id: depositOffers.id })
          .from(depositOffers)
          .where(
            and(
              inArray(depositOffers.publicId, depositIds),
              eq(depositOffers.status, "active"),
              isNull(depositOffers.archivedAt)
            )
          );
        if (rows.length > 0) {
          await transaction
            .insert(customerDepositFavorites)
            .values(rows.map(({ id }) => ({ customerId, depositOfferId: id })))
            .onConflictDoNothing();
        }
      }
      if (investmentIds.length > 0) {
        const rows = await transaction
          .select({ id: investmentProducts.id })
          .from(investmentProducts)
          .where(
            and(
              inArray(investmentProducts.publicId, investmentIds),
              eq(investmentProducts.status, "active"),
              isNull(investmentProducts.archivedAt)
            )
          );
        if (rows.length > 0) {
          await transaction
            .insert(customerInvestmentFavorites)
            .values(rows.map(({ id }) => ({ customerId, investmentProductId: id })))
            .onConflictDoNothing();
        }
      }
    });
    return this.list(customerId);
  }

  private async depositId(publicId: string): Promise<bigint> {
    const rows = await this.connection.database
      .select({ id: depositOffers.id })
      .from(depositOffers)
      .where(
        and(
          eq(depositOffers.publicId, publicId),
          eq(depositOffers.status, "active"),
          isNull(depositOffers.archivedAt)
        )
      )
      .limit(1);
    if (rows[0] === undefined) throw new NotFoundException("Deposit offer was not found.");
    return rows[0].id;
  }

  private async investmentId(publicId: string): Promise<bigint> {
    const rows = await this.connection.database
      .select({ id: investmentProducts.id })
      .from(investmentProducts)
      .where(
        and(
          eq(investmentProducts.publicId, publicId),
          eq(investmentProducts.status, "active"),
          isNull(investmentProducts.archivedAt)
        )
      )
      .limit(1);
    if (rows[0] === undefined) throw new NotFoundException("Investment product was not found.");
    return rows[0].id;
  }
}
