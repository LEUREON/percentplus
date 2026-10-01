import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";

export const PREMIUM_DEPOSIT_THRESHOLD = 3_000_000;

export function isPremiumDepositOffer(item: PublicDepositOfferListItem): boolean {
  if (item.offer.variantRateKind) return item.offer.variantRateKind === "premium";
  const offerText = [
    item.product.name,
    item.product.seoDescription,
    item.offer.conditionTitle,
    item.offer.specialConditions,
    ...item.offer.conditions.flatMap((condition) => [condition.title, condition.description])
  ]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLocaleLowerCase("ru-RU");

  const hasPremiumRates = item.offer.rates?.some((r) => r.rateKind === "premium") ?? false;
  return (
    item.offer.premium === true ||
    hasPremiumRates ||
    /преми|premium|привилег|а-клуб/.test(offerText)
  );
}
