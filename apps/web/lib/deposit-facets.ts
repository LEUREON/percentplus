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
import {
  productRateKind,
  type ProductEditorValues,
  type ProductRateRow
} from "@bank-scanner/contracts/product-editor";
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
  productId: string;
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

const clientStatuses = new Set([
  "client:base",
  "client:new_customer",
  "client:premium",
  "client:salary",
  "client:pensioner"
]);

/** A known schedule can be guaranteed while still changing its rate over time. */
function constantRate(
  values: ProductEditorValues,
  row: ProductRateRow,
  visited = new Set<string>()
): number | null {
  if (visited.has(row.id) || rateCanChange(row, values.productType === "deposit")) return null;
  const mode = rateDurationMode(row);
  if (mode === "custom" || mode === "cbr") return null;
  if (mode === "all")
    return row.ratePercent !== null && Number.isFinite(row.ratePercent) ? row.ratePercent : null;
  const periods = row.periods ?? [];
  const rates = periods.map((period) => {
    if (period.bankCanChange || period.rateSource === "base") return null;
    if (period.rateSource === "row") {
      const source = values.rates.find((candidate) => candidate.id === period.sourceRowId);
      return source ? constantRate(values, source, new Set([...visited, row.id])) : null;
    }
    return period.ratePercent !== null && Number.isFinite(period.ratePercent)
      ? period.ratePercent
      : null;
  });
  return rates.length > 0 && rates.every((rate) => rate !== null && rate === rates[0])
    ? rates[0]!
    : null;
}

/** Derive only explicit product/variant properties. Section headings are presentation, not eligibility. */
export function buildDepositFacets(
  items: PublicDepositOfferListItem[],
  amount: number
): DepositFacetCatalog {
  const options = new Map<string, DepositFacet>();
  const lookups = new WeakMap<
    ProductEditorValues,
    { rows: Map<string, ProductRateRow>; online: Set<string>; branch: Set<string>; atm: Set<string> }
  >();
  const entries = items.map((item): DepositFacetEntry => {
    const offer = item.offer;
    const values = offer.editorValues;
    let lookup = values ? lookups.get(values) : undefined;
    if (values && !lookup) {
      lookup = {
        rows: new Map(values.rates.map((row) => [row.id, row])),
        online: new Set(
          matchingEditorRows(values, amount, undefined, "online").map((row) => row.id)
        ),
        atm: new Set(matchingEditorRows(values, amount, undefined, "atm").map((row) => row.id)),
        branch: new Set(
          matchingEditorRows(values, amount, undefined, "branch").map((row) => row.id)
        )
      };
      lookups.set(values, lookup);
    }
    const row = offer.variantKey ? lookup?.rows.get(offer.variantKey) : undefined;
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
    const kind = row ? productRateKind(row) : offer.variantRateKind;
    // A new/salary/premium client can also use ordinary offers. Conditional and
    // custom rates retain their extra requirements on the card, not a fictitious status.
    add(`client:${kind === "conditional" || kind === "custom" ? "base" : kind}`);
    if ((values?.residentOnly ?? offer.residentOnly) === false) add("access:nonResident");
    if (row && values) {
      add(`balance:${rateAccrualRules(values, row).balance}`);
      add(`payment:${rateInterestPayment(values, row).frequency}`);
      add(`rate:${constantRate(values, row) !== null ? "fixed" : "variable"}`);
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
      channels = (["online", "branch", "atm"] as const).filter((channel) =>
        lookup![channel].has(row.id)
      );
      const effective = effectiveOpeningChannel(values, row);
      if (effective !== "any") channels = channels.filter((channel) => channel === effective);
    } else {
      const raw = offer.openingChannels.length ? offer.openingChannels : [offer.openingChannel];
      channels = raw.some((c) => c === "any" || c === "all")
        ? ["online", "branch", ...(raw.includes("atm") ? ["atm"] : [])]
        : raw.map((c) => (c === "mobile" ? "online" : c));
      channels = channels.filter(
        (channel) =>
          amount >=
          Number(
            channel === "branch"
              ? (offer.branchMinAmount ?? offer.minAmount)
              : channel === "atm"
                ? (offer.atmMinAmount ?? offer.minAmount)
                : offer.minAmount
          )
      );
    }
    return {
      key: variantFacetKey(item),
      productId: item.publicId,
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

export interface FacetClause {
  ids: string[];
  exclude: boolean;
}

export function facetSelectionClauses(ids: string[]): FacetClause[] | null {
  const groups = new Map(FACET_GROUPS.map((group) => [group.id as string, group]));
  const positive = new Map<string, string[]>();
  const clauses: FacetClause[] = [];
  for (const rawId of new Set(ids)) {
    const excluded = rawId.startsWith("not:");
    const id = excluded ? rawId.slice(4) : rawId;
    const groupId = id.split(":")[0]!;
    const group = groups.get(groupId);
    if (
      !group ||
      (groupId !== "condition" && !Object.hasOwn(labels, id)) ||
      (groupId === "client" && !clientStatuses.has(id))
    )
      return null;
    if (excluded || group.mode === "all") clauses.push({ ids: [id], exclude: excluded });
    else positive.set(groupId, [...(positive.get(groupId) ?? []), id]);
  }
  for (const [group, values] of positive) {
    clauses.push({
      ids: group === "client" ? [...new Set([...values, "client:base"])] : values,
      exclude: false
    });
  }
  return clauses;
}

export function compileFacetSelection(
  selection: FacetSelection
): (entry: DepositFacetEntry) => boolean {
  const clauses = facetSelectionClauses(selection.ids);
  if (
    !clauses ||
    !Number.isFinite(selection.minRate) ||
    !Number.isFinite(selection.maxRate) ||
    selection.minRate < 0 ||
    selection.maxRate > 100 ||
    selection.minRate > selection.maxRate
  )
    return () => false;
  const banks = new Set(selection.banks);
  const opening = selection.opening === "mobile" ? "online" : selection.opening;
  return (entry) =>
    (!banks.size || banks.has(entry.bank)) &&
    (!opening || entry.channels.includes(opening)) &&
    entry.rate >= selection.minRate &&
    entry.rate <= selection.maxRate &&
    clauses.every(
      (clause) => clause.exclude !== clause.ids.some((id) => entry.facets.includes(id))
    );
}

export function matchesFacetSelection(
  entry: DepositFacetEntry,
  selection: FacetSelection
): boolean {
  return compileFacetSelection(selection)(entry);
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
  selection: FacetSelection,
  matchedKeys?: Set<string>
): PublicDepositOfferListItem[] {
  const keys =
    matchedKeys ??
    new Set(catalog.entries.filter(compileFacetSelection(selection)).map((entry) => entry.key));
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

export function countDepositProducts(
  catalog: DepositFacetCatalog,
  selection: FacetSelection
): number {
  return new Set(
    catalog.entries.filter(compileFacetSelection(selection)).map((entry) => entry.productId)
  ).size;
}

/** Do not ship thousands of bank prose strings for a fixed public filter vocabulary. */
export function compactDepositFacets(
  catalog: DepositFacetCatalog,
  selectedIds: string[]
): DepositFacetCatalog {
  const selected = new Set(selectedIds.map((id) => id.replace(/^not:/, "")));
  const retain = (id: string) => !id.startsWith("condition:") || selected.has(id);
  return {
    options: catalog.options.filter((option) => retain(option.id)),
    entries: catalog.entries.map((entry) => ({ ...entry, facets: entry.facets.filter(retain) }))
  };
}
