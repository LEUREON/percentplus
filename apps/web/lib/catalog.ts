import type {
  CursorPage,
  DepositEarlyTerminationRule,
  DepositInterestPaymentFrequency,
  DepositProductType,
  DepositSort,
  InvestmentCapitalProtection,
  InvestmentSort,
  PublicBankDirectoryItem,
  PublicBankDetails,
  PublicDepositOfferDetails,
  PublicDepositOfferListItem,
  PublicInvestmentProduct
} from "@bank-scanner/contracts/catalog";
import type { BankReviewsResponse } from "@bank-scanner/contracts/reviews";
import { cache } from "react";

const apiBaseUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000/api/v1";

export interface DepositFilters {
  amount: string;
  autoRenewal: boolean;
  bankSlugs: string[];
  capitalization: boolean;
  currency: string;
  earlyTerminationRule: DepositEarlyTerminationRule | "";
  interestPaymentFrequency: DepositInterestPaymentFrequency | "";
  openingChannel: string;
  partialWithdrawal: boolean;
  productType: DepositProductType | "";
  rateFrom: string;
  rateTo: string;
  nonResident: boolean;
  replenishment: boolean;
  sort: DepositSort;
  termDays: string;
  termFromDays: string;
  termToDays: string;
}

export interface InvestmentFilters {
  amount: string;
  availableWithoutQualification: boolean;
  bankSlugs: string[];
  capitalProtection: InvestmentCapitalProtection | "";
  horizonMonths: string;
  liquidity: string;
  productType: string;
  riskLevel: string;
  sort: InvestmentSort;
  yieldFrom: string;
}

export async function getDeposits(
  filters: DepositFilters,
  cursor?: string
): Promise<CursorPage<PublicDepositOfferListItem> | null> {
  const query = new URLSearchParams({
    currency: filters.currency,
    limit: "100",
    sort: filters.sort
  });
  if (/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(filters.amount)) {
    query.set("amount", filters.amount);
  }
  if (/^[1-9][0-9]*(?:,[1-9][0-9]*)*$/.test(filters.termDays)) {
    query.set("termDays", filters.termDays);
  }
  if (/^[1-9][0-9]*$/.test(filters.termFromDays)) {
    query.set("termFromDays", filters.termFromDays);
  }
  if (/^[1-9][0-9]*$/.test(filters.termToDays)) {
    query.set("termToDays", filters.termToDays);
  }
  if (filters.bankSlugs.length > 0) query.set("bank", filters.bankSlugs.join(","));
  if (filters.autoRenewal) query.set("autoRenewal", "true");
  if (filters.capitalization) query.set("capitalization", "true");
  if (filters.partialWithdrawal) query.set("partialWithdrawal", "true");
  if (filters.productType !== "") query.set("productType", filters.productType);
  if (filters.replenishment) query.set("replenishment", "true");
  if (filters.nonResident) query.set("nonResident", "true");
  if (filters.interestPaymentFrequency !== "") {
    query.set("interestPaymentFrequency", filters.interestPaymentFrequency);
  }
  if (filters.earlyTerminationRule !== "") {
    query.set("earlyTerminationRule", filters.earlyTerminationRule);
  }
  if (/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,4})?$/.test(filters.rateFrom)) {
    query.set("rateFrom", filters.rateFrom);
  }
  if (/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,4})?$/.test(filters.rateTo)) {
    query.set("rateTo", filters.rateTo);
  }
  if (cursor !== undefined) query.set("cursor", cursor);
  if (["any", "branch", "mobile", "online"].includes(filters.openingChannel)) {
    query.set("openingChannel", filters.openingChannel);
  }

  try {
    const response = await fetch(`${apiBaseUrl}/deposits?${query}`, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as CursorPage<PublicDepositOfferListItem>;
  } catch {
    return null;
  }
}

export async function getDepositCurrencies(): Promise<string[]> {
  try {
    const response = await fetch(`${apiBaseUrl}/deposit-currencies`, { cache: "no-store" });
    if (!response.ok) return [];
    const currencies = (await response.json()) as unknown;
    return Array.isArray(currencies)
      ? currencies.filter(
          (currency): currency is string =>
            typeof currency === "string" && /^[A-Z]{3}$/.test(currency)
        )
      : [];
  } catch {
    return [];
  }
}

export async function getBanks(query?: string): Promise<PublicBankDirectoryItem[]> {
  try {
    const params = new URLSearchParams({ limit: "100" });
    if (query !== undefined && query.trim().length > 0) params.set("query", query.trim());
    const response = await fetch(`${apiBaseUrl}/banks?${params}`, { cache: "no-store" });
    if (!response.ok) return [];
    const page = (await response.json()) as CursorPage<PublicBankDirectoryItem>;
    return page.items;
  } catch {
    return [];
  }
}

export const getBank = cache(async function getBank(
  slug: string
): Promise<PublicBankDetails | null> {
  try {
    const response = await fetch(`${apiBaseUrl}/banks/${encodeURIComponent(slug)}`, {
      cache: "no-store"
    });
    if (!response.ok) return null;
    return (await response.json()) as PublicBankDetails;
  } catch {
    return null;
  }
});

export async function getBankReviews(slug: string): Promise<BankReviewsResponse | null> {
  try {
    const response = await fetch(`${apiBaseUrl}/banks/${encodeURIComponent(slug)}/reviews`, {
      cache: "no-store"
    });
    if (!response.ok) return null;
    return (await response.json()) as BankReviewsResponse;
  } catch {
    return null;
  }
}

export const getDeposit = cache(async function getDeposit(
  publicId: string
): Promise<PublicDepositOfferDetails | null> {
  try {
    const response = await fetch(`${apiBaseUrl}/deposit-offers/${publicId}`, {
      cache: "no-store"
    });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as PublicDepositOfferDetails;
  } catch {
    return null;
  }
});

export async function getInvestments(
  filters: InvestmentFilters,
  cursor?: string
): Promise<CursorPage<PublicInvestmentProduct> | null> {
  const query = new URLSearchParams({ limit: "100", sort: filters.sort });
  if (/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(filters.amount)) {
    query.set("amount", filters.amount);
  }
  if (/^[1-9][0-9]*$/.test(filters.horizonMonths)) {
    query.set("horizonMonths", filters.horizonMonths);
  }
  if (filters.bankSlugs.length > 0) query.set("bank", filters.bankSlugs.join(","));
  if (filters.capitalProtection !== "") {
    query.set("capitalProtection", filters.capitalProtection);
  }
  if (["low", "medium", "high"].includes(filters.riskLevel)) {
    query.set("riskLevel", filters.riskLevel);
  }
  if (["high", "medium", "low", "locked"].includes(filters.liquidity)) {
    query.set("liquidity", filters.liquidity);
  }
  if (
    ["bond", "mutual_fund", "brokerage_strategy", "structured_product", "other"].includes(
      filters.productType
    )
  ) {
    query.set("productType", filters.productType);
  }
  if (filters.availableWithoutQualification) query.set("qualifiedInvestor", "false");
  if (/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,4})?$/.test(filters.yieldFrom)) {
    query.set("yieldFrom", filters.yieldFrom);
  }
  if (cursor !== undefined) query.set("cursor", cursor);

  try {
    const response = await fetch(`${apiBaseUrl}/investments?${query}`, { cache: "no-store" });
    if (!response.ok) return null;
    return (await response.json()) as CursorPage<PublicInvestmentProduct>;
  } catch {
    return null;
  }
}

export async function getInvestment(publicId: string): Promise<PublicInvestmentProduct | null> {
  try {
    const response = await fetch(`${apiBaseUrl}/investments/${publicId}`, { cache: "no-store" });
    if (!response.ok) return null;
    return (await response.json()) as PublicInvestmentProduct;
  } catch {
    return null;
  }
}
