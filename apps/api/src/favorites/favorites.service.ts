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
  depositOffers,
  depositProducts,
} from "@bank-scanner/database/schema";

import { DATABASE_CONNECTION } from "../database/database.tokens.js";

@Injectable()
export class FavoritesService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async list(customerId: bigint): Promise<CustomerFavoritesResponse> {
    const depositRows = await this.connection.database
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
      .orderBy(desc(customerDepositFavorites.createdAt));

    const favorites: Array<FavoriteItem & { createdAt: Date }> = [
      ...depositRows.map((row) => ({
        bankName: row.bankName,
        createdAt: row.createdAt,
        href: `/deposits/${row.publicId}`,
        kind: "deposit" as const,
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
    const offerId = await this.depositId(publicId);
    await this.connection.database
      .insert(customerDepositFavorites)
      .values({ customerId, depositOfferId: offerId })
      .onConflictDoNothing();
    return this.list(customerId);
  }
  
  async remove(
    customerId: bigint,
    kind: FavoriteKind,
    publicId: string
  ): Promise<CustomerFavoritesResponse> {
    const offerId = await this.depositId(publicId);
    await this.connection.database
      .delete(customerDepositFavorites)
      .where(
        and(
          eq(customerDepositFavorites.customerId, customerId),
          eq(customerDepositFavorites.depositOfferId, offerId)
        )
      );
    return this.list(customerId);
  }

  async merge(
    customerId: bigint,
    references: FavoriteItemReference[]
  ): Promise<CustomerFavoritesResponse> {
    const depositIds = [
      ...new Set(
        references.map(({ publicId }) => publicId)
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
    });
    return this.list(customerId);
  }
  
  async getFavoritesIds(customerId: bigint): Promise<{ depositOfferIds: string[] }> {
    const rows = await this.connection.database
      .select({ id: customerDepositFavorites.depositOfferId })
      .from(customerDepositFavorites)
      .where(eq(customerDepositFavorites.customerId, customerId));
    return {
      depositOfferIds: rows.map(r => r.id.toString())
    };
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
}
