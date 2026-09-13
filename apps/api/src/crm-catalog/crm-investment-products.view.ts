import type {
  CrmInvestmentProduct,
  CrmInvestmentProductVersion
} from "@bank-scanner/contracts/crm-catalog";
import { investmentProducts, investmentProductVersions } from "@bank-scanner/database/schema";

export function investmentVersionView(
  row: typeof investmentProductVersions.$inferSelect,
  product: { publicId: string; slug: string }
): CrmInvestmentProductVersion {
  return {
    capitalProtection: row.capitalProtection as CrmInvestmentProductVersion["capitalProtection"],
    currencyCode: row.currencyCode,
    description: row.description,
    expectedYieldFrom: row.expectedYieldFrom,
    expectedYieldTo: row.expectedYieldTo,
    horizonFromMonths: row.horizonFromMonths,
    horizonToMonths: row.horizonToMonths,
    liquidity: row.liquidity as CrmInvestmentProductVersion["liquidity"],
    managementFee: row.managementFee,
    minAmount: row.minAmount,
    name: row.name,
    product,
    productType: row.productType as CrmInvestmentProductVersion["productType"],
    publicationStatus: row.publicationStatus,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    qualifiedInvestorRequired: row.qualifiedInvestorRequired,
    reviewComment: row.reviewComment,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    revision: row.revision.toString(),
    riskLevel: row.riskLevel as CrmInvestmentProductVersion["riskLevel"],
    sourceCheckedAt: row.sourceCheckedAt?.toISOString() ?? null,
    sourceUrl: row.sourceUrl,
    specialConditions: row.specialConditions,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    summary: row.summary,
    updatedAt: row.updatedAt.toISOString(),
    validFrom: row.validFrom?.toISOString() ?? null,
    validTo: row.validTo?.toISOString() ?? null,
    versionNumber: row.versionNumber
  };
}

export function investmentProductView(
  row: typeof investmentProducts.$inferSelect,
  bank: { name: string; publicId: string },
  latestVersion: typeof investmentProductVersions.$inferSelect,
  currentPublishedVersionNumber: number | null
): CrmInvestmentProduct {
  return {
    bank,
    currentPublishedVersionNumber,
    externalCode: row.externalCode,
    latestVersion: investmentVersionView(latestVersion, {
      publicId: row.publicId,
      slug: row.slug
    }),
    publicId: row.publicId,
    revision: row.revision.toString(),
    slug: row.slug,
    status: row.status,
    updatedAt: row.updatedAt.toISOString()
  };
}
