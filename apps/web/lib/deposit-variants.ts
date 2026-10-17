import { currentOpeningDate } from "@bank-scanner/contracts/product-editor-periods";
import type { PublicDepositOfferListItem, PublicRateBand } from "@bank-scanner/contracts/catalog";
import { productRateKind, productRateKindLabels } from "@bank-scanner/contracts/product-editor";
import {
  editorEstimate as editorCalculation,
  effectiveOpeningChannel,
  headlineRate,
  matchingEditorRows,
  minimumOpeningAmount,
  rowTitle,
  rateAccrualRules
} from "@bank-scanner/contracts/product-editor-public";
import { calculateNominalIncome } from "./deposit-income";
import { readDepositTerms } from "@bank-scanner/contracts/deposit-rate";
import { rateInterestPayment } from "@bank-scanner/contracts/product-editor-public";
import type { DepositFilters } from "./catalog";

type Item = PublicDepositOfferListItem;
const termRange = (days: number) =>
  days < 28
    ? [days, days]
    : [
        Math.max(1, Math.ceil((Math.max(1, Math.round(days / 30.4)) - 0.5) * 30.4)),
        Math.ceil((Math.max(1, Math.round(days / 30.4)) + 0.5) * 30.4) - 1
      ];
function selectedDays(band: PublicRateBand, filters: DepositFilters, fallback: number): number {
  const exact = filters.termDays
    .split(",")
    .map(Number)
    .filter((days) => days > 0)
    .find((days) => {
      const [from, to] = termRange(days);
      return band.termFromDays <= to! && band.termToDays >= from!;
    });
  return Math.min(
    band.termToDays,
    Math.max(band.termFromDays, exact ?? (Number(filters.termFromDays) || fallback))
  );
}
function audienceMatches(kind: string, filters: DepositFilters) {
  const selected = [
    filters.premium && "premium",
    filters.salary && "salary",
    filters.pension && "pensioner"
  ].filter(Boolean);
  // Multiple client categories are alternatives; features, amount and term still intersect.
  return !selected.length || selected.includes(kind);
}
export function depositCardKey(item: Item): string {
  return `${item.publicId}:${item.offer.variantKey ?? "offer"}`;
}
export function expandDepositVariants(items: Item[], filters: DepositFilters): Item[] {
  const variants = items.flatMap<Item>((item) => {
    const values = item.offer.editorValues;
    const channel: "any" | "online" | "branch" =
      filters.openingChannel === "branch"
        ? "branch"
        : ["online", "mobile"].includes(filters.openingChannel)
          ? "online"
          : "any";
    const amount = filters.amount ? Number(filters.amount) : undefined;
    if (values) {
      const eligible = new Set(
        matchingEditorRows(values, amount, undefined, channel).map((row) => row.id)
      );
      return values.rates.flatMap((row) => {
        const band = item.offer.rates.find((rate) => rate.conditionGroup === row.id);
        if (
          !band ||
          !eligible.has(row.id) ||
          (item.offer.editorRateIds && !item.offer.editorRateIds.includes(row.id))
        )
          return [];
        const kind = productRateKind(row);
        if (
          !audienceMatches(kind, filters) ||
          (filters.accrualBalance &&
            rateAccrualRules(values, row).balance !== filters.accrualBalance) ||
          (filters.interestPaymentFrequency &&
            rateInterestPayment(values, row).frequency !== filters.interestPaymentFrequency &&
            !(
              filters.interestPaymentFrequency === "monthly" &&
              rateInterestPayment(values, row).frequency === "calendar_monthly"
            )) ||
          (filters.capitalization && !row.includeCapitalization)
        )
          return [];
        const fallback =
          values.productType === "deposit" ? (row.termFromDays ?? 30) : (row.calculationDays ?? 30);
        const days =
          values.productType === "savings_account"
            ? Number(filters.termDays.split(",")[0]) || Number(filters.termFromDays) || fallback
            : selectedDays(band, filters, fallback);
        const calculated = editorCalculation(
          values,
          row,
          days,
          currentOpeningDate(),
          amount ?? 500000
        );
        const min = Math.max(
          minimumOpeningAmount(
            values,
            channel === "any" ? effectiveOpeningChannel(values, row) : channel
          ),
          row.amountEnabled === false ? 0 : (row.amountFrom ?? 0)
        );
        return [
          {
            ...item,
            offer: {
              ...item.offer,
              variantKey: row.id,
              variantName: rowTitle(row),
              variantRateKind: kind,
              interestPaymentFrequency: rateInterestPayment(values, row).frequency,
              terms: readDepositTerms({
                ...item.offer.terms,
                balanceBasis:
                  rateAccrualRules(values, row).balance === "principal"
                    ? "standard"
                    : rateAccrualRules(values, row).balance
              }),
              editorRateIds: [row.id],
              editorTermDays: calculated.days ?? days,
              editorChannel: channel,
              matchedRate: String(headlineRate(row) ?? 0),
              matchedTermDays: calculated.days ?? days,
              effectiveRate: calculated.value === null ? null : String(calculated.value),
              minAmount: String(min),
              maxAmount:
                row.amountEnabled === false || row.amountTo === null ? null : String(row.amountTo),
              minTermDays: row.termFromDays ?? band.termFromDays,
              maxTermDays:
                row.termMode === "exact"
                  ? (row.termFromDays ?? band.termToDays)
                  : (row.termToDays ?? band.termToDays),
              premium: kind === "premium",
              premiumOnly: kind === "premium",
              capitalizationAvailable: row.includeCapitalization,
              includeCapitalizationInRate: row.includeCapitalization,
              audiences: {
                premium: kind === "premium",
                salary: kind === "salary",
                pension: kind === "pensioner"
              }
            }
          }
        ];
      });
    }
    return item.offer.rates.flatMap((band, index) => {
      if (filters.accrualBalance && item.offer.terms?.balanceBasis !== filters.accrualBalance)
        return [];
      const kind = band.rateKind === "promotional" ? "new_customer" : band.rateKind;
      if (!audienceMatches(kind, filters)) return [];
      const days = selectedDays(
        band,
        filters,
        item.product.productType === "savings_account" ? 30 : band.termFromDays
      );
      return [
        {
          ...item,
          offer: {
            ...item.offer,
            variantKey: `${band.conditionGroup ?? kind}:${band.termFromDays}:${band.termToDays}:${band.amountFrom}:${band.amountTo}:${band.nominalRate}:${index}`,
            variantName:
              productRateKindLabels[kind as keyof typeof productRateKindLabels] ??
              item.offer.conditionTitle ??
              "Свой вариант",
            variantRateKind: kind,
            rates: [band],
            matchedRate: band.nominalRate,
            effectiveRate: band.effectiveRate,
            matchedTermDays: days,
            minTermDays: band.termFromDays,
            maxTermDays: band.termToDays,
            minAmount: String(Math.max(Number(item.offer.minAmount), Number(band.amountFrom))),
            maxAmount: band.amountTo,
            premium: kind === "premium",
            premiumOnly: kind === "premium",
            audiences: {
              premium: kind === "premium",
              salary: kind === "salary",
              pension: kind === "pensioner"
            }
          }
        }
      ];
    });
  });
  return sortDepositVariants(variants, filters);
}

export function sortDepositVariants(items: Item[], filters: DepositFilters): Item[] {
  const variants = items.slice();
  const income = (item: Item) =>
    item.offer.editorValues
      ? ((Number(filters.amount) || 500000) * Number(item.offer.effectiveRate ?? 0)) / 100
      : calculateNominalIncome({
          amount: Number(filters.amount) || 500000,
          nominalRate: Number(item.offer.matchedRate),
          termDays: item.offer.matchedTermDays,
          includeCapitalization:
            item.offer.capitalizationAvailable && item.offer.includeCapitalizationInRate,
          interestPaymentFrequency: item.offer.interestPaymentFrequency,
          capitalizationInterval: item.offer.capitalizationInterval,
          terms: item.offer.terms
        });
  variants.sort((a, b) => {
    const difference =
      filters.sort === "income_desc"
        ? income(b) - income(a)
        : filters.sort === "rate_asc"
          ? Number(a.offer.matchedRate) - Number(b.offer.matchedRate)
          : filters.sort === "amount_asc"
            ? Number(a.offer.minAmount) - Number(b.offer.minAmount)
            : filters.sort === "term_asc"
              ? a.offer.matchedTermDays - b.offer.matchedTermDays
              : Number(b.offer.matchedRate) - Number(a.offer.matchedRate);
    return difference || depositCardKey(a).localeCompare(depositCardKey(b));
  });
  const primary = new Set<string>();
  return variants.map((item) => {
    const isPrimary = !primary.has(item.publicId);
    primary.add(item.publicId);
    return { ...item, offer: { ...item.offer, primaryVariant: isPrimary } };
  });
}

// Direct product links also work when their card is outside the current filters or page.
export function productModalTarget(
  item: Item,
  selection: {
    variantId?: string;
    termDays?: number;
  }
): Item | null {
  const variants = expandDepositVariants([item], {
    amount: "",
    autoRenewal: false,
    bankSlugs: [],
    capitalization: false,
    currency: "",
    earlyTerminationRule: "",
    interestPaymentFrequency: "",
    nonResident: false,
    openingChannel: "",
    partialWithdrawal: false,
    productType: "",
    rateFrom: "",
    rateTo: "",
    replenishment: false,
    sort: "rate_desc",
    termDays: "",
    termFromDays: "",
    termToDays: ""
  });
  const selected = selection.variantId
    ? variants.find((variant) => variant.offer.variantKey === selection.variantId)
    : variants[0];
  if (!selected) return null;
  const days =
    selection.termDays && selection.termDays > 0
      ? selection.termDays
      : selected.offer.matchedTermDays;
  return { ...selected, offer: { ...selected.offer, primaryVariant: true, editorTermDays: days } };
}
