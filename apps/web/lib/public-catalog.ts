import type { CursorPage } from "@bank-scanner/contracts/catalog";
import { publicApiBaseUrl } from "./site-settings";

export const publicDataHeaders = {
  "access-control-allow-origin": "*",
  "cache-control": "no-store"
};
export const depositQueryParameters = [
  "accrualBalance",
  "amount",
  "bank",
  "currency",
  "cursor",
  "limit",
  "sort",
  "rateFrom",
  "rateTo",
  "termDays",
  "termFromDays",
  "termToDays",
  "openingChannel",
  "productType",
  "autoRenewal",
  "capitalization",
  "earlyTerminationRule",
  "insuredOnly",
  "nonResident",
  "interestPaymentFrequency",
  "partialWithdrawal",
  "replenishment",
  "withoutSubscription",
  "withoutSpending",
  "withoutNewMoney",
  "withoutNewCustomer"
];
export function publicCatalogQuery(input: URLSearchParams, allowed = depositQueryParameters) {
  const query = new URLSearchParams({ limit: "100" });
  for (const key of allowed) {
    const values = input.getAll(key);
    if (!values.length) continue;
    query.delete(key);
    for (const value of values) query.append(key, value);
  }
  return query;
}
export class PublicCatalogError extends Error {
  constructor(public readonly status: number) {
    super("Catalog request failed");
  }
}
export async function fetchPublicCatalog<T>(path: string): Promise<T> {
  const response = await fetch(`${publicApiBaseUrl()}${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok)
    throw new PublicCatalogError([400, 404].includes(response.status) ? response.status : 503);
  return response.json() as Promise<T>;
}
export function publicCatalogError(error: unknown) {
  const status = error instanceof PublicCatalogError ? error.status : 503;
  return Response.json(
    {
      detail:
        status === 400
          ? "Invalid catalog query."
          : status === 404
            ? "Published item not found."
            : "Catalog is temporarily unavailable."
    },
    { status, headers: publicDataHeaders }
  );
}
/** A failed or truncated export must never look like a complete catalog. */
export async function fetchCompletePublicCatalog<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  const visited = new Set<string>();
  let cursor: string | null = null;
  for (let pageNumber = 0; pageNumber < 100; pageNumber++) {
    const query = new URLSearchParams({ limit: "100" });
    if (cursor) query.set("cursor", cursor);
    const page = await fetchPublicCatalog<CursorPage<T>>(`${path}?${query}`);
    if (!Array.isArray(page.items) || !page.pageInfo) throw new PublicCatalogError(503);
    items.push(...page.items);
    if (!page.pageInfo.hasNextPage) return items;
    const next = page.pageInfo.nextCursor;
    if (!next || visited.has(next) || !page.items.length) throw new PublicCatalogError(503);
    visited.add(next);
    cursor = next;
  }
  throw new PublicCatalogError(503);
}
