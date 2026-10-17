import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
export function groupDepositProducts(items: PublicDepositOfferListItem[]) {
  const groups = new Map<
    string,
    { best: PublicDepositOfferListItem; variants: PublicDepositOfferListItem[] }
  >();
  for (const item of items) {
    const group = groups.get(item.publicId);
    if (group) group.variants.push(item);
    else groups.set(item.publicId, { best: item, variants: [item] });
  }
  return [...groups.values()];
}
export function paginationWindow(current: number, total: number): (number | "gap")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = [
    1,
    ...Array.from({ length: 5 }, (_, i) => current - 2 + i).filter((p) => p > 1 && p < total),
    total
  ];
  const result: (number | "gap")[] = [];
  for (const page of pages) {
    const previous = result.at(-1);
    if (typeof previous === "number" && page - previous > 1) result.push("gap");
    result.push(page);
  }
  return result;
}
