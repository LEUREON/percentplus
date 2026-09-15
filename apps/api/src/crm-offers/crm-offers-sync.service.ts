import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull, inArray } from "drizzle-orm";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  banks,
  depositOffers,
  depositOfferVersions,
  depositProducts,
  interestRateBands
} from "@bank-scanner/database/schema";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { CrmOfferVersionsService } from "./crm-offer-versions.service.js";

@Injectable()
export class CrmOffersSyncService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection,
    @Inject(CrmOfferVersionsService)
    private readonly versions: CrmOfferVersionsService
  ) {}

  async exportRates() {
    // We want to export all active offers, their current published rates
    const rows = await this.connection.database
      .select({
        offerId: depositOffers.publicId,
        bankName: banks.name,
        productName: depositProducts.name,
        currency: depositOfferVersions.currencyCode,
        minAmount: depositOfferVersions.minAmount,
        minTermDays: depositOfferVersions.minTermDays,
        versionId: depositOfferVersions.id,
      })
      .from(depositOffers)
      .innerJoin(depositProducts, eq(depositProducts.id, depositOffers.depositProductId))
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .innerJoin(
        depositOfferVersions,
        eq(depositOfferVersions.id, depositOffers.currentPublishedVersionId)
      )
      .where(and(isNull(depositOffers.archivedAt), isNull(depositProducts.archivedAt)));

    if (rows.length === 0) return [];

    const versionIds = rows.map(r => r.versionId);
    
    const bands = await this.connection.database
      .select()
      .from(interestRateBands)
      .where(inArray(interestRateBands.offerVersionId, versionIds));

    const bandsByVersion = new Map<bigint, any[]>();
    for (const b of bands) {
      const list = bandsByVersion.get(b.offerVersionId) ?? [];
      list.push({
        amountFrom: b.amountFrom,
        amountTo: b.amountTo,
        termFromDays: b.termFromDays,
        termToDays: b.termToDays,
        rate: b.nominalRate
      });
      bandsByVersion.set(b.offerVersionId, list);
    }

    return rows.map(r => ({
      offerId: r.offerId,
      bankName: r.bankName,
      productName: r.productName,
      currency: r.currency,
      minAmount: r.minAmount,
      minTermDays: r.minTermDays,
      rateBands: bandsByVersion.get(r.versionId) ?? []
    }));
  }

  async importRates(data: any[], auth: any) {
    return this.connection.database.transaction(async (tx) => {
      let updatedCount = 0;
      for (const item of data) {
        if (!item.offerId || !item.rateBands) continue;

        const offerRows = await tx
          .select()
          .from(depositOffers)
          .where(eq(depositOffers.publicId, item.offerId))
          .limit(1);
        if (offerRows.length === 0) continue;
        const offer = offerRows[0];
        if (!offer.currentPublishedVersionId) continue;

        const currentVersionRows = await tx
          .select()
          .from(depositOfferVersions)
          .where(eq(depositOfferVersions.id, offer.currentPublishedVersionId))
          .limit(1);
        if (currentVersionRows.length === 0) continue;
        const currentVersion = currentVersionRows[0];

        const draftRows = await tx
          .select()
          .from(depositOfferVersions)
          .where(
            and(
              eq(depositOfferVersions.depositOfferId, offer.id),
              eq(depositOfferVersions.publicationStatus, "draft")
            )
          )
          .limit(1);

        let targetVersion = draftRows.length > 0 ? draftRows[0] : null;

        if (!targetVersion) {
          const nextVersionNumber = currentVersion.versionNumber + 1;
          const [newVersion] = await tx
            .insert(depositOfferVersions)
            .values({
              depositOfferId: currentVersion.depositOfferId,
              versionNumber: nextVersionNumber,
              publicationStatus: "draft",
              currencyCode: currentVersion.currencyCode,
              openingChannel: currentVersion.openingChannel,
              interestPaymentFrequency: currentVersion.interestPaymentFrequency,
              interestCapitalization: currentVersion.interestCapitalization,
              autoRenewal: currentVersion.autoRenewal,
              earlyTerminationRule: currentVersion.earlyTerminationRule,
              earlyTerminationRate: currentVersion.earlyTerminationRate,
              presentation: currentVersion.presentation,
              extraConditions: currentVersion.extraConditions,
              createdBy: auth.userId,
              updatedBy: auth.userId
            })
            .returning();
          targetVersion = newVersion;
        }

        // Always replace rate bands for this draft with the imported ones
        await tx.delete(interestRateBands).where(eq(interestRateBands.offerVersionId, targetVersion.id));

        if (item.rateBands.length > 0) {
          await tx.insert(interestRateBands).values(
            item.rateBands.map((band: any) => ({
              offerVersionId: targetVersion!.id,
              currencyCode: currentVersion.currencyCode,
              amountFrom: band.amountFrom,
              amountTo: band.amountTo ?? null,
              termFromDays: band.termFromDays,
              termToDays: band.termToDays ?? null,
              nominalRate: band.rate,
              rateKind: "base",
              displayPriority: 0
            }))
          );
        }
        updatedCount++;
      }
      return { success: true, updatedCount };
    });
  }
}
