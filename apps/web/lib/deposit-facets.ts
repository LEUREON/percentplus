import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import {
  effectiveOpeningChannel,
  rateAccrualRules,
  rateDurationMode,
  rateInterestPayment,
  matchingEditorRows,
  minimumOpeningAmount
} from "@bank-scanner/contracts/product-editor-public";
import { rateCanChange } from "@bank-scanner/contracts/product-editor-periods";
import type { DepositFilters } from "./catalog";

export const FACET_GROUPS = [
  { id: "management", label: "Управление деньгами", mode: "all" },
  { id: "balance", label: "Начисление процентов", mode: "any" },
  { id: "payment", label: "Выплата процентов", mode: "any" },
  { id: "client", label: "Для кого", mode: "any" },
  { id: "access", label: "Доступность", mode: "all" },
  { id: "rate", label: "Тип ставки", mode: "any" },
  { id: "closure", label: "Досрочное закрытие", mode: "any" },
  { id: "condition", label: "Условия банка", mode: "all" }
] as const;
export type FacetGroup = (typeof FACET_GROUPS)[number]["id"];
export interface DepositFacet {
  id: string;
  group: FacetGroup;
  label: string;
}
export interface DepositFacetEntry {
  key: string;
  bank: string;
  rate: number;
  channels: string[];
  facets: string[];
}
export interface DepositFacetCatalog {
  options: DepositFacet[];
  entries: DepositFacetEntry[];
}
export interface FacetSelection {
  ids: string[];
  banks: string[];
  opening: string;
  minRate: number;
  maxRate: number;
}

const labels: Record<string, string> = {
  "management:replenishment": "Пополнение",
  "management:partialWithdrawal": "Частичное снятие",
  "management:capitalization": "Капитализация",
  "management:autoRenewal": "Автопродление",
  "balance:daily": "На ежедневный остаток",
  "balance:minimum_monthly": "На минимальный остаток за месяц",
  "balance:principal": "На сумму вклада",
  "payment:daily": "Ежедневно",
  "payment:monthly": "Ежемесячно",
  "payment:calendar_monthly": "За календарный месяц",
  "payment:quarterly": "Ежеквартально",
  "payment:annually": "Ежегодно",
  "payment:at_maturity": "В конце срока",
  "payment:upfront": "В начале срока",
  "payment:custom": "По особому графику",
  "client:base": "Для всех клиентов",
  "client:new_customer": "Новым клиентам",
  "client:premium": "Премиум-клиентам",
  "client:salary": "Зарплатным клиентам",
  "client:pensioner": "Получающим пенсию в банке",
  "access:nonResident": "Доступно нерезидентам",
  "rate:fixed": "Фиксированная ставка",
  "rate:variable": "Ставка может меняться",
  "rate:cbr": "Привязана к ставке ЦБ",
  "rate:periods": "Меняется по периодам",
  "closure:demand_rate": "Пересчёт при закрытии",
  "closure:preferential": "Льготное закрытие",
  "closure:custom": "Особые условия закрытия"
};
export function normalizeFacetText(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase("ru-RU")
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!:;]+$/, "")
    .trim();
}
export function facetLabel(id: string): string {
  return labels[id] ?? (id.startsWith("condition:") ? id.slice(10) : "Недоступный фильтр");
}
export function variantFacetKey(item: PublicDepositOfferListItem): string {
  return `${item.publicId}:${item.offer.variantKey ?? "offer"}`;
}

/** Derive only explicit product/variant properties. Section headings are presentation, not eligibility. */
export function buildDepositFacets(
  items: PublicDepositOfferListItem[],
  amount: number
): DepositFacetCatalog {
  const options = new Map<string, DepositFacet>();
  const entries = items.map((item): DepositFacetEntry => {
    const offer = item.offer;
    const values = offer.editorValues;
    const row = values?.rates.find((r) => r.id === offer.variantKey);
    const ids = new Set<string>();
    function add(id: string, label = labels[id]) {
      if (!label) return;
      ids.add(id);
      if (!options.has(id)) options.set(id, { id, group: id.split(":")[0] as FacetGroup, label });
    }
    if (offer.replenishmentAvailable) add("management:replenishment");
    if (offer.partialWithdrawalAvailable) add("management:partialWithdrawal");
    if (offer.capitalizationAvailable) add("management:capitalization");
    if (offer.autoRenewalAvailable) add("management:autoRenewal");
    add(`client:${offer.variantRateKind}`);
    if ((values?.residentOnly ?? offer.residentOnly) === false) add("access:nonResident");
    if (row && values) {
      add(`balance:${rateAccrualRules(values, row).balance}`);
      add(`payment:${rateInterestPayment(values, row).frequency}`);
      add(`rate:${rateCanChange(row, values.productType === "deposit") ? "variable" : "fixed"}`);
      const mode = rateDurationMode(row);
      if (mode === "cbr") add("rate:cbr");
      if (mode === "intro" || mode === "periods") add("rate:periods");
    } else {
      const balance = offer.terms?.balanceBasis;
      if (balance) add(`balance:${balance === "standard" ? "principal" : balance}`);
      add(`payment:${offer.interestPaymentFrequency}`);
    }
    add(`closure:${offer.earlyTerminationRule}`);
    const conditions = values
      ? [...(values.conditions.enabled ? values.conditions.items : []), ...(row?.conditions ?? [])]
      : offer.conditions;
    for (const condition of conditions) {
      const label = condition.title.trim().replace(/\s+/g, " ");
      const normalized = normalizeFacetText(label);
      if (normalized) add(`condition:${normalized}`, label);
    }
    let channels: string[];
    if (row && values) {
      channels = ["online", "branch"].filter((channel) =>
        matchingEditorRows(values, amount, undefined, channel as "online" | "branch").some(
          (r) => r.id === row.id
        )
      );
      const effective = effectiveOpeningChannel(values, row);
      if (effective !== "any") channels = channels.filter((channel) => channel === effective);
    } else {
      const raw = offer.openingChannels.length ? offer.openingChannels : [offer.openingChannel];
      channels = raw.some((c) => c === "any" || c === "all")
        ? ["online", "branch"]
        : raw.map((c) => (c === "mobile" ? "online" : c));
      channels = channels.filter(
        (channel) =>
          amount >=
          Number(
            channel === "branch" ? (offer.branchMinAmount ?? offer.minAmount) : offer.minAmount
          )
      );
    }
    return {
      key: variantFacetKey(item),
      bank: item.bank.slug,
      rate: Number(offer.matchedRate),
      channels,
      facets: [...ids]
    };
  });
  return {
    options: [...options.values()].sort((a, b) => a.label.localeCompare(b.label, "ru")),
    entries
  };
}

export function selectedDepositFacets(filters: DepositFilters, extra: string[] = []): string[] {
  const ids = new Set(extra.filter((id) => id.length <= 600).slice(0, 100));
  for (const key of [
    "replenishment",
    "partialWithdrawal",
    "capitalization",
    "autoRenewal"
  ] as const)
    if (filters[key]) ids.add(`management:${key}`);
  for (const [key, kind] of [
    ["premium", "premium"],
    ["salary", "salary"],
    ["pension", "pensioner"]
  ] as const)
    if (filters[key]) ids.add(`client:${kind}`);
  if (filters.nonResident) ids.add("access:nonResident");
  if (filters.accrualBalance) ids.add(`balance:${filters.accrualBalance}`);
  if (filters.interestPaymentFrequency) {
    ids.add(`payment:${filters.interestPaymentFrequency}`);
    // Existing links used monthly as a family of both monthly schedules.
    if (filters.interestPaymentFrequency === "monthly") ids.add("payment:calendar_monthly");
  }
  if (filters.earlyTerminationRule) ids.add(`closure:${filters.earlyTerminationRule}`);
  return [...ids];
}

export function matchesFacetSelection(
  entry: DepositFacetEntry,
  selection: FacetSelection
): boolean {
  if (
    !Number.isFinite(selection.minRate) ||
    !Number.isFinite(selection.maxRate) ||
    selection.minRate < 0 ||
    selection.maxRate > 100 ||
    selection.minRate > selection.maxRate
  )
    return false;
  if (selection.banks.length && !selection.banks.includes(entry.bank)) return false;
  if (
    selection.opening &&
    !entry.channels.includes(selection.opening === "mobile" ? "online" : selection.opening)
  )
    return false;
  if (entry.rate < selection.minRate || entry.rate > selection.maxRate) return false;
  const remaining = new Set(selection.ids);
  for (const group of FACET_GROUPS) {
    const ids = selection.ids.filter((id) => id.startsWith(`${group.id}:`));
    ids.forEach((id) => remaining.delete(id));
    if (!ids.length) continue;
    if (
      group.mode === "any"
        ? !ids.some((id) => entry.facets.includes(id))
        : !ids.every((id) => entry.facets.includes(id))
    )
      return false;
  }
  return remaining.size === 0;
}

export function countDepositFacets(
  catalog: DepositFacetCatalog,
  selection: FacetSelection
): Map<string, number> {
  return new Map(
    catalog.options.map((option) => {
      const any = FACET_GROUPS.find((group) => group.id === option.group)?.mode === "any";
      const ids = any
        ? selection.ids.filter((id) => !id.startsWith(`${option.group}:`))
        : selection.ids;
      const next = { ...selection, ids: [...new Set([...ids, option.id])] };
      return [
        option.id,
        catalog.entries.filter((entry) => matchesFacetSelection(entry, next)).length
      ];
    })
  );
}

export function filterDepositFacets(
  items: PublicDepositOfferListItem[],
  catalog: DepositFacetCatalog,
  selection: FacetSelection
): PublicDepositOfferListItem[] {
  const keys = new Set(
    catalog.entries
      .filter((entry) => matchesFacetSelection(entry, selection))
      .map((entry) => entry.key)
  );
  const primary = new Set<string>();
  return items
    .filter((item) => keys.has(variantFacetKey(item)))
    .map((item) => {
      const primaryVariant = !primary.has(item.publicId);
      primary.add(item.publicId);
      const values = item.offer.editorValues;
      const row = values?.rates.find((r) => r.id === item.offer.variantKey);
      const channel =
        selection.opening === "branch" ? "branch" : selection.opening ? "online" : "any";
      const minAmount =
        values && row && channel !== "any"
          ? String(
              Math.max(
                minimumOpeningAmount(values, channel),
                row.amountEnabled === false ? 0 : (row.amountFrom ?? 0)
              )
            )
          : item.offer.minAmount;
      return {
        ...item,
        offer: { ...item.offer, primaryVariant, minAmount, editorChannel: channel }
      };
    });
}
