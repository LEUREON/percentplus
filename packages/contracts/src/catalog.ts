import type { ProductOpeningChannel } from "./product-editor.js";
export interface PageInfo {
  hasNextPage: boolean;
  nextCursor: string | null;
}

export interface CursorPage<TItem> {
  items: TItem[];
  pageInfo: PageInfo;
}

export interface PublicBankSummary {
  hasActiveDeposits: boolean;
  isDepositInsuranceMember: boolean | null;
  logoUrl: string | null;
  name: string;
  publicId: string;
  rating: string | null;
  shortName: string | null;
  slug: string;
}

export interface PublicBankDirectoryItem extends PublicBankSummary {
  description: string | null;
  legalName: string | null;
  productCount: number;
  reviewAverageRating: string | null;
  reviewCount: number;
  websiteUrl: string | null;
}

export interface PublicBankDetails extends PublicBankSummary {
  description: string | null;
  legalName: string | null;
  websiteUrl: string | null;
}

export interface PublicRateBand {
  /** Resolved accrual rules for this variant, including legacy product defaults. */
  accrualRules?: import("./product-editor.js").ProductAccrualRules;
  interestPayment?: Pick<
    import("./product-editor.js").ProductInterestPayment,
    "frequency" | "frequencyDescription"
  >;
  /** Conditions apply only to this rate band; an empty array means no extra conditions. */
  conditions?: DepositOfferCondition[];
  variantName?: string;
  /** Editorial group heading; this is not a rate condition. */
  sectionTitle?: string;

  amountFrom: string;
  amountTo: string | null;
  conditionGroup: string | null;
  effectiveRate: string | null;
  nominalRate: string;
  rateKind: string;
  termFromDays: number;
  termToDays: number;
}

export interface DepositOfferCondition {
  affectsRate: boolean;
  description: string;
  required: boolean;
  title: string;
  buttonLabel?: string | undefined;
  buttonUrl?: string | undefined;
  actionLabel?: string | undefined;
  actionUrl?: string | undefined;
}

export type DepositCardIcon =
  "bank" | "calendar" | "cashOut" | "check" | "info" | "refresh" | "star" | "wallet" | "warning";

export type DepositCardFeatureKey =
  | "auto_renewal"
  | "capitalization"
  | "interest_payment"
  | "minimum_amount"
  | "partial_withdrawal"
  | "replenishment";

export interface DepositCardFeaturePresentation {
  borderColor: string;
  icon: DepositCardIcon;
  key: DepositCardFeatureKey;
  label: string;
}

export interface DepositCardMetricPresentation {
  borderColor: string;
  key: "income" | "rate" | "term";
  label: string;
}

export interface DepositCardPresentation {
  categoryLabel: string;
  conditionBorderColor: string;
  conditionIcon: DepositCardIcon;
  conditionLabel: string;
  features: DepositCardFeaturePresentation[];
  metrics: DepositCardMetricPresentation[];
}

export interface DepositOfferEditorialDetails {
  audiences: {
    pension: boolean;
    premium: boolean;
    salary: boolean;
  };
  showEffectiveRate: boolean;
  autoRenewalNote: string | null;
  conditions: DepositOfferCondition[];
  earlyTerminationNote: string | null;
  eligibilityNote: string | null;
  interestNote: string | null;
  nuances: string[];
  opening: {
    branchMinAmount: string | null;
    atmMinAmount?: string;
    channels: string[];
    note: string | null;
  };
  partialWithdrawalNote: string | null;
  presentation: DepositCardPresentation;
  replenishmentNote: string | null;
  schemaVersion: 1 | 2;
}

export interface PublicDepositOfferListItem {
  bank: {
    isDepositInsuranceMember: boolean | null;
    logoUrl: string | null;
    name: string;
    rating: string | null;
    slug: string;
  };
  offer: {
    variantKey?: string;
    residentOnly?: boolean;
    variantName?: string;
    variantRateKind?: string;
    primaryVariant?: boolean;
    editorValues?: import("./product-editor.js").ProductEditorValues;
    editorRateIds?: string[];
    editorChannel?: ProductOpeningChannel;
    editorTermDays?: number;
    matchedRateId?: string;
    /** Total return for the selected term, in percent; not an annual rate. */
    termReturnPercent?: string | null;
    terms?: import("./deposit-terms.js").DepositTerms;
    productLinks?: { label: string; url: string; isPrimary?: boolean; showOnCard?: boolean }[];
    audiences: { pension: boolean; premium: boolean; salary: boolean };
    showEffectiveRate: boolean;
    autoRenewalAvailable: boolean;
    branchMinAmount: string | null;
    atmMinAmount?: string;
    capitalizationAvailable: boolean;
    checkedAt: string;
    conditionTitle: string | null;
    conditions: DepositOfferCondition[];
    currencyCode: string;
    earlyTerminationRule: string;
    effectiveRate: string | null;
    interestPaymentFrequency: string;
    matchedRate: string;
    matchedTermDays: number;
    maxAmount: string | null;
    maxTermDays: number;
    minAmount: string;
    minTermDays: number;
    openingChannel: string;
    openingChannels: string[];
    partialWithdrawalAvailable: boolean;
    presentation: DepositCardPresentation;
    rates: PublicRateBand[];
    replenishmentAvailable: boolean;
    sourceNeedsReview: boolean;
    sourceUrl: string;
    specialConditions: string | null;
    premium: boolean;
    premiumOnly: boolean;
    minAmountOffline: string | null;
    earlyTerminationText: string | null;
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
  };
  product: {
    name: string;
    productType: DepositProductType;
    slug: string;
    seoDescription: string | null;
  };
  publicId: string;
  slug: string;
}

export interface PublicDepositOfferDetails extends PublicDepositOfferListItem {
  offer: PublicDepositOfferListItem["offer"] & {
    allRegions: boolean;
    autoRenewalAvailable: boolean;
    details: DepositOfferEditorialDetails;
    earlyTerminationRate: string | null;
    rateBands: PublicRateBand[];
    rateHistory: PublicDepositRateHistoryPoint[];
    residentOnly: boolean;
    specialConditions: string | null;
    validFrom: string;
  };
  product: PublicDepositOfferListItem["product"] & {
    description: string | null;
    seoDescription: string | null;
    seoTitle: string | null;
  };
}

export interface PublicDepositRateHistoryPoint {
  effectiveFrom: string;
  nominalRate: string;
}

export interface PublicDepositProductDetails {
  bank: PublicBankSummary;
  description: string | null;
  name: string;
  offers: PublicDepositOfferDetails[];
  publicId: string;
  slug: string;
  seoDescription: string | null;
}

export interface PublicDepositListQuery {
  accrualBalance?: "daily" | "minimum_monthly" | "principal";
  amount?: string;
  autoRenewal?: boolean;
  bankSlugs?: string[];
  capitalization?: boolean;
  currency?: string;
  cursor?: string;
  earlyTerminationRule?: DepositEarlyTerminationRule;
  insuredOnly?: boolean;
  nonResident?: boolean;
  interestPaymentFrequency?: DepositInterestPaymentFrequency;
  limit: number;
  openingChannel?: string;
  partialWithdrawal?: boolean;
  productType?: DepositProductType;
  rateFrom?: string;
  rateTo?: string;
  replenishment?: boolean;
  sort: DepositSort;
  termDays?: number[];
  termFromDays?: number;
  termToDays?: number;
  withoutSubscription?: boolean;
  withoutSpending?: boolean;
  withoutNewMoney?: boolean;
  withoutNewCustomer?: boolean;
}

export type DepositProductType = "deposit" | "savings_account";
export type DepositEarlyTerminationRule = "custom" | "demand_rate" | "preferential";
export type DepositInterestPaymentFrequency =
  "annually" | "at_maturity" | "daily" | "monthly" | "calendar_monthly" | "quarterly" | "upfront";
export type DepositSort = "amount_asc" | "income_desc" | "rate_asc" | "rate_desc" | "term_asc";

export type InvestmentProductType =
  "bond" | "brokerage_strategy" | "mutual_fund" | "other" | "structured_product";
export type InvestmentRiskLevel = "high" | "low" | "medium";
export type InvestmentLiquidity = "high" | "locked" | "low" | "medium";
export type InvestmentCapitalProtection = "full" | "none" | "partial";
export type InvestmentSort = "amount_asc" | "horizon_asc" | "yield_desc";

export interface PublicInvestmentListQuery {
  amount?: string;
  bankSlugs?: string[];
  capitalProtection?: InvestmentCapitalProtection;
  cursor?: string;
  horizonMonths?: number;
  limit: number;
  liquidity?: InvestmentLiquidity;
  productType?: InvestmentProductType;
  qualifiedInvestor?: boolean;
  riskLevel?: InvestmentRiskLevel;
  sort: InvestmentSort;
  yieldFrom?: string;
}
