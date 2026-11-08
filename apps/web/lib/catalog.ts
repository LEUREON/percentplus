import type {
  CursorPage,
  DepositEarlyTerminationRule,
  DepositInterestPaymentFrequency,
  DepositProductType,
  DepositSort,
  PublicBankDirectoryItem,
  PublicBankDetails,
  PublicDepositOfferDetails,
  PublicDepositOfferListItem
} from "@bank-scanner/contracts/catalog";
import type { BankReviewSort, BankReviewsResponse } from "@bank-scanner/contracts/reviews";
import { expandDepositVariants } from "./deposit-variants";
import { getPublicApiJson } from "./server-diagnostics";
import { cache } from "react";

const apiBaseUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000/api/v1";

export interface DepositFilters {
  accrualBalance?: "" | "daily" | "minimum_monthly" | "principal";
  premium?: boolean;
  salary?: boolean;
  pension?: boolean;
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

export async function getDeposits(
  filters: DepositFilters,
  cursor?: string
): Promise<CursorPage<PublicDepositOfferListItem> | null> {
  const query = new URLSearchParams({
    limit: "100",
    sort: filters.sort
  });
  if (filters.currency) query.set("currency", filters.currency);
  if (filters.accrualBalance) query.set("accrualBalance", filters.accrualBalance);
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
  if (["any", "atm", "branch", "mobile", "online"].includes(filters.openingChannel)) {
    query.set("openingChannel", filters.openingChannel);
  }

  try {
    const items: PublicDepositOfferListItem[] = [];
    const visited = new Set<string>();
    do {
      const page = await getPublicApiJson<CursorPage<PublicDepositOfferListItem>>(
        `${apiBaseUrl}/deposits?${query}`, "/api/v1/deposits"
      );
      if (!page) return null;
      items.push(...page.items);
      if (!page.pageInfo.hasNextPage) break;
      if (!page.pageInfo.nextCursor) return null;
      if (visited.has(page.pageInfo.nextCursor)) return null;
      visited.add(page.pageInfo.nextCursor);
      query.set("cursor", page.pageInfo.nextCursor);
    } while (true);
    return {
      items: expandDepositVariants(items, filters),
      pageInfo: { hasNextPage: false, nextCursor: null }
    };
  } catch {
    return null;
  }
}

export async function getDepositCurrencies(): Promise<string[]> {
  try {
    const currencies = await getPublicApiJson<unknown>(
      `${apiBaseUrl}/deposit-currencies`, "/api/v1/deposit-currencies"
    );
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
    const items: PublicBankDirectoryItem[] = [];
    const visited = new Set<string>();
    do {
      const page = await getPublicApiJson<CursorPage<PublicBankDirectoryItem>>(
        `${apiBaseUrl}/banks?${params}`, "/api/v1/banks"
      );
      if (!page) return [];
      items.push(...page.items);
      if (!page.pageInfo.hasNextPage) break;
      if (!page.pageInfo.nextCursor || visited.has(page.pageInfo.nextCursor)) return [];
      visited.add(page.pageInfo.nextCursor);
      params.set("cursor", page.pageInfo.nextCursor);
    } while (true);
    return items;
  } catch {
    return [];
  }
}

export const getBank = cache(async function getBank(
  slug: string
): Promise<PublicBankDetails | null> {
  return getPublicApiJson<PublicBankDetails>(
    `${apiBaseUrl}/banks/${encodeURIComponent(slug)}`, "/api/v1/banks/[slug]"
  );
});

export async function getBankReviews(
  slug: string,
  sort: BankReviewSort = "newest",
  page = 1
): Promise<BankReviewsResponse | null> {
  return getPublicApiJson<BankReviewsResponse>(
    `${apiBaseUrl}/banks/${encodeURIComponent(slug)}/reviews?${new URLSearchParams({ sort, page: String(page) })}`,
    "/api/v1/banks/[slug]/reviews"
  );
}

export const getDeposit = cache(async function getDeposit(
  publicId: string
): Promise<PublicDepositOfferDetails | null> {
  return getPublicApiJson<PublicDepositOfferDetails>(
    `${apiBaseUrl}/deposit-offers/${publicId}`, "/api/v1/deposit-offers/[publicId]"
  );
});
