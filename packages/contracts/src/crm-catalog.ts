export type CrmCatalogStatus = "active" | "draft";

export interface CrmBank {
  checkedAt: string | null;
  depositProductCount: number;
  description: string | null;
  isDepositInsuranceMember: boolean | null;
  legalName: string | null;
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
  updatedAt: string;
}

export interface CrmListResponse<T> {
  items: T[];
  nextCursor?: string | null;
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
  productLinks: { label: string; url: string; isPrimary?: boolean; showOnCard?: boolean }[];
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
  conditions: Array<{ title: string; description: string; displayPriority: number; required?: boolean; affectsRate?: boolean }>;
}

export interface CrmBankLogoFile {
  publicId: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  createdAt: string;
  relatedBanks: string[];
}

export interface CrmCommonFile {
  publicId: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
}

export interface CrmCommonFileUpload {
  publicId: string;
  url: string;
}
