import type {
  CrmDepositOffer,
  CrmDepositOfferVersion,
  CrmInterestRateBand
} from "@bank-scanner/contracts/crm-catalog";
import { effectiveDepositRateDecimal, readDepositTerms } from "@bank-scanner/contracts/deposit-rate";
import {
  depositOffers,
  depositOfferVersions,
  interestRateBands
} from "@bank-scanner/database/schema";

export function offerView(
  row: typeof depositOffers.$inferSelect,
  product: { bankName: string; name: string; publicId: string },
  currentPublishedVersionNumber: number | null
): CrmDepositOffer {
  return {
    currentPublishedVersionNumber,
    externalCode: row.externalCode,
    product,
    publicId: row.publicId,
    revision: row.revision.toString(),
    slug: row.slug,
    status: row.status,
    updatedAt: row.updatedAt.toISOString()
  };
}

export function rateBandView(row: typeof interestRateBands.$inferSelect): CrmInterestRateBand {
  return {
    amountFrom: row.amountFrom,
    amountTo: row.amountTo,
    conditionGroup: row.conditionGroup,
    currencyCode: row.currencyCode,
    displayPriority: row.displayPriority,
    effectiveRate: row.effectiveRate,
    nominalRate: row.nominalRate,
    pensionAllClients: row.pensionAllClients,
    publicId: row.publicId,
    rateKind: row.rateKind as CrmInterestRateBand["rateKind"],
    revision: row.revision.toString(),
    termFromDays: row.termFromDays,
    termToDays: row.termToDays,
    updatedAt: row.updatedAt.toISOString()
  };
}

export function versionView(
  row: typeof depositOfferVersions.$inferSelect,
  offer: { publicId: string; slug: string },
  rateBands: CrmInterestRateBand[],
  conditions: Array<{ title: string; description: string; displayPriority: number }>
): CrmDepositOfferVersion {
  return {
    allRegions: row.allRegions,
    autoRenewalAvailable: row.autoRenewalAvailable,
    capitalizationAvailable: row.capitalizationAvailable,
    currencyCode: row.currencyCode,
    earlyTerminationRate: row.earlyTerminationRate,
    earlyTerminationRule: row.earlyTerminationRule,
    extraConditions: row.extraConditions,
    interestPaymentFrequency: row.interestPaymentFrequency,
    maxAmount: row.maxAmount,
    maxTermDays: row.maxTermDays,
    minAmount: row.minAmount,
    minTermDays: row.minTermDays,
    offer,
    openingChannel: row.openingChannel,
    partialWithdrawalAvailable: row.partialWithdrawalAvailable,
    publicationStatus: row.publicationStatus,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    rateBands: rateBands.map((rateBand) => ({
      ...rateBand,
      effectiveRate:
        effectiveDepositRateDecimal({
          capitalizationAvailable: row.capitalizationAvailable && row.includeCapitalizationInRate,
          capitalizationInterval: row.capitalizationInterval,
          terms: readDepositTerms((row.extraConditions as Record<string, unknown> | null)?.terms),
          interestPaymentFrequency: row.interestPaymentFrequency,
          nominalRate: rateBand.nominalRate,
          termDays: rateBand.termToDays
        })
    })),
    replenishmentAvailable: row.replenishmentAvailable,
    residentOnly: row.residentOnly,
    reviewComment: row.reviewComment,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    revision: row.revision.toString(),
    sourceCheckedAt: row.sourceCheckedAt?.toISOString() ?? null,
    sourceUrl: row.sourceUrl,
    specialConditions: row.specialConditions,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    validFrom: row.validFrom?.toISOString() ?? null,
    validTo: row.validTo?.toISOString() ?? null,
    versionNumber: row.versionNumber,
    earlyTerminationText: row.earlyTerminationText,
    minAmountOffline: row.minAmountOffline,
    premium: row.premium,
    premiumOnly: row.premiumOnly,
    productLinks: Array.isArray(row.productLinks) ? row.productLinks as { label: string; url: string }[] : [],
    showEffectiveRate: row.showEffectiveRate,
    replenishmentConditionText: row.replenishmentConditionText,
    partialWithdrawalConditionText: row.partialWithdrawalConditionText,
    capitalizationConditionText: row.capitalizationConditionText,
    autoRenewalConditionText: row.autoRenewalConditionText,
    replenishmentHasAddl: row.replenishmentHasAddl,
    partialWithdrawalHasAddl: row.partialWithdrawalHasAddl,
    capitalizationHasAddl: row.capitalizationHasAddl,
    autoRenewalHasAddl: row.autoRenewalHasAddl,
    capitalizationInterval: row.capitalizationInterval,
    includeCapitalizationInRate: row.includeCapitalizationInRate,
    salaryClientsAllowed: row.salaryClientsAllowed,
    pensionersAllowed: row.pensionersAllowed,
    conditions: conditions.map((c) => ({
      title: c.title,
      description: c.description,
      displayPriority: c.displayPriority,
      required: conditionFlag(row.extraConditions, c, "required"),
      affectsRate: conditionFlag(row.extraConditions, c, "affectsRate")
    }))
  };
}

function conditionFlag(extra: unknown, condition: { title: string; description: string; displayPriority: number }, key: "required" | "affectsRate"): boolean {
  if (!extra || typeof extra !== "object" || !("conditions" in extra) || !Array.isArray(extra.conditions)) return true;
  const saved = extra.conditions.find((item, index) => item?.title === condition.title && item?.description === condition.description && (item?.displayPriority ?? index) === condition.displayPriority);
  return saved?.[key] !== false;
}
