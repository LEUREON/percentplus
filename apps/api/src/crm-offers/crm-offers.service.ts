import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { CrmDepositOffer, CrmListResponse } from "@bank-scanner/contracts/crm-catalog";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  banks,
  depositOffers,
  depositOfferVersions,
  depositProducts
} from "@bank-scanner/database/schema";

import type { CrmAuthContext } from "../auth/auth.types.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type { OfferCreateInput, OfferPatchInput } from "./crm-offers.input.js";
import type { MutationMetadata } from "./crm-offers.types.js";
import { offerView } from "./crm-offers.view.js";

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Injectable()
export class CrmOffersService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async list(cursor?: string): Promise<CrmListResponse<CrmDepositOffer>> {
    const rows = await this.connection.database
      .select({
        bankName: banks.name,
        currentVersionNumber: depositOfferVersions.versionNumber,
        offer: depositOffers,
        productName: depositProducts.name,
        productPublicId: depositProducts.publicId
      })
      .from(depositOffers)
      .innerJoin(depositProducts, eq(depositProducts.id, depositOffers.depositProductId))
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .leftJoin(
        depositOfferVersions,
        eq(depositOfferVersions.id, depositOffers.currentPublishedVersionId)
      )
      .where(and(isNull(depositOffers.archivedAt), cursor ? sql`${depositOffers.publicId} > ${cursor}::uuid` : undefined))
      .orderBy(asc(depositOffers.publicId))
      .limit(101);

    return {
      nextCursor: rows.length > 100 ? rows[99]!.offer.publicId : null,
      items: rows.slice(0, 100).map((row) =>
        offerView(
          row.offer,
          {
            bankName: row.bankName,
            name: row.productName,
            publicId: row.productPublicId
          },
          row.currentVersionNumber
        )
      )
    };
  }

  async get(publicId: string): Promise<CrmDepositOffer> {
    const row = await this.find(publicId);

    if (row === undefined) {
      throw new NotFoundException("Deposit offer was not found.");
    }

    return this.toView(row);
  }

  async create(
    input: OfferCreateInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOffer> {
    const products = await this.connection.database
      .select({
        bankName: banks.name,
        id: depositProducts.id,
        name: depositProducts.name,
        publicId: depositProducts.publicId
      })
      .from(depositProducts)
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .where(
        and(
          eq(depositProducts.publicId, input.depositProductPublicId),
          isNull(depositProducts.archivedAt),
          isNull(banks.archivedAt)
        )
      )
      .limit(1);
    const product = products[0];

    if (product === undefined) {
      throw new NotFoundException("The selected deposit product was not found.");
    }

    try {
      return await this.connection.database.transaction(async (transaction) => {
        const inserted = await transaction
          .insert(depositOffers)
          .values({
            createdBy: auth.user.id,
            depositProductId: product.id,
            externalCode: input.externalCode,
            slug: input.slug,
            status: "draft",
            updatedBy: auth.user.id
          })
          .returning();
        const row = inserted[0];

        if (row === undefined) {
          throw new Error("Deposit offer insert did not return a record.");
        }

        const view = offerView(
          row,
          {
            bankName: product.bankName,
            name: product.name,
            publicId: product.publicId
          },
          null
        );
        await transaction.insert(auditLogs).values({
          action: "catalog.offer.created",
          actorUserId: auth.user.id,
          afterState: view,
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "catalog.deposit_offer",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });

        return view;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          "This deposit product already has an offer with that identifier."
        );
      }

      throw error;
    }
  }

  async update(
    publicId: string,
    input: OfferPatchInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOffer> {
    const before = await this.find(publicId);

    if (before === undefined) {
      throw new NotFoundException("Deposit offer was not found.");
    }

    const { revision, ...changes } = input;

    try {
      const updated = await this.connection.database.transaction(async (transaction) => {
        const rows = await transaction
          .update(depositOffers)
          .set({
            ...changes,
            revision: sql`${depositOffers.revision} + 1`,
            updatedAt: new Date(),
            updatedBy: auth.user.id
          })
          .where(
            and(
              eq(depositOffers.publicId, publicId),
              eq(depositOffers.revision, revision),
              isNull(depositOffers.archivedAt)
            )
          )
          .returning();
        const row = rows[0];

        if (row === undefined) {
          return undefined;
        }

        const beforeView = this.toView(before);
        const afterView = offerView(
          row,
          beforeView.product,
          beforeView.currentPublishedVersionNumber
        );
        await transaction.insert(auditLogs).values({
          action: "catalog.offer.updated",
          actorUserId: auth.user.id,
          afterState: afterView,
          beforeState: beforeView,
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "catalog.deposit_offer",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });

        return afterView;
      });

      if (updated === undefined) {
        throw new ConflictException(
          "The deposit offer was changed by another user. Reload and try again."
        );
      }

      return updated;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          "This deposit product already has an offer with that identifier."
        );
      }

      throw error;
    }
  }

  async archive(
    publicId: string,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositOffer> {
    const before = await this.find(publicId);

    if (before === undefined) {
      throw new NotFoundException("Deposit offer was not found.");
    }

    const updated = await this.connection.database.transaction(async (transaction) => {
      await transaction.execute(
        sql`select id from catalog.deposit_offer where id = ${before.offer.id} for update`
      );
      const lockedOffers = await transaction
        .select({ currentPublishedVersionId: depositOffers.currentPublishedVersionId })
        .from(depositOffers)
        .where(eq(depositOffers.id, before.offer.id))
        .limit(1);

      if (lockedOffers[0]?.currentPublishedVersionId !== null) {
        throw new ConflictException("Archive the current published version before the offer.");
      }

      const openVersions = await transaction
        .select({ id: depositOfferVersions.id })
        .from(depositOfferVersions)
        .where(
          and(
            eq(depositOfferVersions.depositOfferId, before.offer.id),
            sql`${depositOfferVersions.publicationStatus} <> 'archived'`
          )
        )
        .limit(1);

      if (openVersions[0] !== undefined) {
        throw new ConflictException("Archive all offer versions before the offer.");
      }

      const rows = await transaction
        .update(depositOffers)
        .set({
          archivedAt: new Date(),
          revision: sql`${depositOffers.revision} + 1`,
          status: "archived",
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(depositOffers.publicId, publicId),
            eq(depositOffers.revision, revision),
            isNull(depositOffers.archivedAt),
            isNull(depositOffers.currentPublishedVersionId)
          )
        )
        .returning();
      const row = rows[0];

      if (row === undefined) {
        return undefined;
      }

      const beforeView = this.toView(before);
      const afterView = offerView(row, beforeView.product, null);
      await transaction.insert(auditLogs).values({
        action: "catalog.offer.archived",
        actorUserId: auth.user.id,
        afterState: afterView,
        beforeState: beforeView,
        entityId: row.id,
        entityPublicId: row.publicId,
        entityType: "catalog.deposit_offer",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });

      return afterView;
    });

    if (updated === undefined) {
      throw new ConflictException(
        "The deposit offer was changed by another user. Reload and try again."
      );
    }

    return updated;
  }

  private async find(publicId: string): Promise<
    | {
        bankName: string;
        currentVersionNumber: number | null;
        offer: typeof depositOffers.$inferSelect;
        productName: string;
        productPublicId: string;
      }
    | undefined
  > {
    const rows = await this.connection.database
      .select({
        bankName: banks.name,
        currentVersionNumber: depositOfferVersions.versionNumber,
        offer: depositOffers,
        productName: depositProducts.name,
        productPublicId: depositProducts.publicId
      })
      .from(depositOffers)
      .innerJoin(depositProducts, eq(depositProducts.id, depositOffers.depositProductId))
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .leftJoin(
        depositOfferVersions,
        eq(depositOfferVersions.id, depositOffers.currentPublishedVersionId)
      )
      .where(and(eq(depositOffers.publicId, publicId), isNull(depositOffers.archivedAt)))
      .limit(1);

    return rows[0];
  }

  private toView(row: {
    bankName: string;
    currentVersionNumber: number | null;
    offer: typeof depositOffers.$inferSelect;
    productName: string;
    productPublicId: string;
  }): CrmDepositOffer {
    return offerView(
      row.offer,
      {
        bankName: row.bankName,
        name: row.productName,
        publicId: row.productPublicId
      },
      row.currentVersionNumber
    );
  }
}
