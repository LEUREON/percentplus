export type CrmCatalogStatus = "active" | "draft";

export interface CrmBank {
  bic: string | null;
  checkedAt: string | null;
  depositProductCount: number;
  description: string | null;
  inn: string | null;
  investmentProductCount: number;
  isDepositInsuranceMember: boolean | null;
  legalName: string | null;
  licenseNumber: string | null;
  logoUrl: string | null;
  name: string;
  publicId: string;
  rating: string | null;
  revision: string;
  shortName: string | null;
  slug: string;
  status: string;
  updatedAt: string;
  websiteUrl: string | null;
}

export interface CrmBankLogoUpload {
  height: number;
  mimeType: "image/png" | "image/webp";
  publicId: string;
  url: string;
  width: number;
}

export interface CrmDepositProduct {
  bank: {
    name: string;
    publicId: string;
  };
  description: string | null;
  externalCode: string | null;
  name: string;
  productType: "deposit" | "savings_account";
  publicId: string;
  revision: string;
  seoDescription: string | null;
  seoTitle: string | null;
  slug: string;
  status: string;
  summary: string | null;
  updatedAt: string;
}

export interface CrmInvestmentProduct {
  bank: {
    name: string;
    publicId: string;
  };
  currentPublishedVersionNumber: number | null;
  externalCode: string | null;
  latestVersion: CrmInvestmentProductVersion;
  publicId: string;
  revision: string;
  slug: string;
  status: string;
  updatedAt: string;
}

export interface CrmInvestmentProductVersion {
  capitalProtection: "full" | "none" | "partial";
  currencyCode: string;
  description: string | null;
  expectedYieldFrom: string | null;
  expectedYieldTo: string | null;
  horizonFromMonths: number;
  horizonToMonths: number;
  liquidity: "high" | "locked" | "low" | "medium";
  managementFee: string | null;
  minAmount: string;
  name: string;
  productType: "bond" | "brokerage_strategy" | "mutual_fund" | "other" | "structured_product";
  product: {
    publicId: string;
    slug: string;
  };
  publicationStatus: string;
  publishedAt: string | null;
  qualifiedInvestorRequired: boolean;
  reviewComment: string | null;
  reviewedAt: string | null;
  revision: string;
  riskLevel: "high" | "low" | "medium";
  sourceCheckedAt: string | null;
  sourceUrl: string;
  specialConditions: string | null;
  submittedAt: string | null;
  summary: string | null;
  updatedAt: string;
  validFrom: string | null;
  validTo: string | null;
  versionNumber: number;
}

export interface CrmListResponse<T> {
  items: T[];
}

export interface CrmDepositOffer {
  currentPublishedVersionNumber: number | null;
  externalCode: string | null;
  product: {
    bankName: string;
    name: string;
    publicId: string;
  };
  publicId: string;
  revision: string;
  slug: string;
  status: string;
  updatedAt: string;
}

export interface CrmInterestRateBand {
  amountFrom: string;
  amountTo: string | null;
  conditionGroup: string | null;
  currencyCode: string;
  displayPriority: number;
  effectiveRate: string | null;
  nominalRate: string;
  pensionAllClients: boolean;
  publicId: string;
  rateKind: "base" | "conditional" | "promotional" | "salary" | "pensioner" | "premium" | "custom";
  revision: string;
  termFromDays: number;
  termToDays: number;
  updatedAt: string;
}

export interface CrmDepositOfferVersion {
  allRegions: boolean;
  autoRenewalAvailable: boolean;
  capitalizationAvailable: boolean;
  currencyCode: string;
  earlyTerminationRate: string | null;
  earlyTerminationRule: string;
  extraConditions: unknown;
  interestPaymentFrequency: string;
  maxAmount: string | null;
  maxTermDays: number;
  minAmount: string;
  minTermDays: number;
  offer: {
    publicId: string;
    slug: string;
  };
  openingChannel: string;
  partialWithdrawalAvailable: boolean;
  publicationStatus: string;
  publishedAt: string | null;
  rateBands: CrmInterestRateBand[];
  replenishmentAvailable: boolean;
  residentOnly: boolean;
  reviewComment: string | null;
  reviewedAt: string | null;
  revision: string;
  sourceCheckedAt: string | null;
  sourceUrl: string | null;
  specialConditions: string | null;
  submittedAt: string | null;
  updatedAt: string;
  validFrom: string | null;
  validTo: string | null;
  versionNumber: number;
  earlyTerminationText: string | null;
  minAmountOffline: string | null;
  premium: boolean;
  premiumOnly: boolean;
  productLinks: { label: string; url: string }[];
  showEffectiveRate: boolean;
  replenishmentConditionText: string | null;
  partialWithdrawalConditionText: string | null;
  capitalizationConditionText: string | null;
  autoRenewalConditionText: string | null;
  replenishmentHasAddl: boolean;
  partialWithdrawalHasAddl: boolean;
  capitalizationHasAddl: boolean;
  autoRenewalHasAddl: boolean;
  capitalizationInterval: number | null;
  includeCapitalizationInRate: boolean;
  salaryClientsAllowed: boolean;
  pensionersAllowed: boolean;
  conditions: Array<{ title: string; description: string; displayPriority: number }>;
}
