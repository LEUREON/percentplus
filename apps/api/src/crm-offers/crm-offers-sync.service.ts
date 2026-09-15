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
        rate: b.nominalRate,
        rateKind: b.rateKind,
        conditionGroup: b.conditionGroup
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
        const offer = offerRows[0];
        if (!offer || !offer.currentPublishedVersionId) continue;

        const currentVersionRows = await tx
          .select()
          .from(depositOfferVersions)
          .where(eq(depositOfferVersions.id, offer.currentPublishedVersionId))
          .limit(1);
        const currentVersion = currentVersionRows[0];
        if (!currentVersion) continue;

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

        let targetVersion = draftRows[0];

        if (!targetVersion) {
          const nextVersionNumber = currentVersion.versionNumber + 1;
          const { id, createdAt, updatedAt, checkedAt, publishedAt, publishedBy, submittedAt, submittedBy, reviewedAt, reviewedBy, reviewComment, ...rest } = currentVersion as any;
          const inserted = await tx
            .insert(depositOfferVersions)
            .values({
              ...rest,
              versionNumber: nextVersionNumber,
              publicationStatus: "draft",
              revision: 1n,
              createdBy: auth.user.id,
              updatedBy: auth.user.id
            })
            .returning();
          targetVersion = inserted[0];
        }

        if (!targetVersion) continue;

        // Always replace rate bands for this draft with the imported ones
        await tx.delete(interestRateBands).where(eq(interestRateBands.offerVersionId, targetVersion.id));

        if (item.rateBands.length > 0) {
          // Filter out identical ranges in case user provides duplicates
          const seen = new Set<string>();
          const uniqueBands = item.rateBands.filter((band: any) => {
            const kind = band.rateKind ?? "base";
            const cond = band.conditionGroup ?? null;
            const key = `${band.amountFrom}-${band.amountTo}-${band.termFromDays}-${band.termToDays}-${kind}-${cond}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });

          await tx.insert(interestRateBands).values(
            uniqueBands.map((band: any) => ({
              offerVersionId: targetVersion!.id,
              currencyCode: currentVersion.currencyCode,
              amountFrom: band.amountFrom,
              amountTo: band.amountTo ?? null,
              termFromDays: band.termFromDays,
              termToDays: band.termToDays ?? null,
              nominalRate: band.rate,
              rateKind: band.rateKind ?? "base",
              conditionGroup: band.conditionGroup ?? null,
              displayPriority: 0
            }))
          );
        }

        // Archive the old version
        if (currentVersion.id !== targetVersion.id) {
          await tx
            .update(depositOfferVersions)
            .set({
              publicationStatus: "archived",
              validTo: new Date(),
              updatedAt: new Date(),
              updatedBy: auth.user.id
            })
            .where(eq(depositOfferVersions.id, currentVersion.id));
        }

        // Publish the draft
        const updatedRows = await tx
          .update(depositOfferVersions)
          .set({ 
             publicationStatus: "published", 
             validFrom: new Date(),
             validTo: null,
             publishedAt: new Date(),
             publishedBy: auth.user.id,
             updatedAt: new Date(), 
             updatedBy: auth.user.id 
          })
          .where(eq(depositOfferVersions.id, targetVersion.id))
          .returning();
          
        const updatedVersion = updatedRows[0];
        if (!updatedVersion) continue;

        // Make it active on the offer
        await tx
          .update(depositOffers)
          .set({ currentPublishedVersionId: updatedVersion.id, updatedAt: new Date(), updatedBy: auth.user.id })
          .where(eq(depositOffers.id, currentVersion.depositOfferId));
        updatedCount++;
      }
      return { success: true, updatedCount };
    });
  }
}
