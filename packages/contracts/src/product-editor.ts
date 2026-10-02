export type ProductRateKind =
  "base" | "new_customer" | "pensioner" | "salary" | "premium" | "conditional" | "custom";
export interface ProductRatePeriod {
  id: string;
  unit: "days" | "months" | "calendar_months" | "remainder";
  duration: number | null;
  ratePercent: number | null;
  countStartMonth: boolean;
  bankCanChange: boolean;
  rateSource?: "fixed" | "base" | "row";
  sourceRowId?: string;
}
export interface ProductRateTier {
  id: string;
  amountFrom: number | null;
  amountTo: number | null;
  termFromDays: number | null;
  termToDays: number | null;
  ratePercent: number | null;
  openingChannel: "any" | "online" | "branch";
}
export interface ProductRateParameter {
  id: string;
  name: string;
  value: string;
  affectsReturn: boolean;
}
export interface ProductAccrualRules {
  balance: "daily" | "minimum_monthly";
  dayCount: "365" | "actual";
  openingMonth: "partial" | "full_only";
  start: "opening" | "next_day";
  capitalizationTiming: "anniversary" | "month_end";
}
export interface ProductRateRow {
  tableVersion?: 1;
  variantName?: string;
  conditions?: ProductConditionItem[] | undefined;
  parameters?: ProductRateParameter[];
  id: string;
  termMode: "exact" | "range";
  termFromDays: number | null;
  termToDays: number | null;
  amountFrom: number | null;
  amountTo: number | null;
  ratePercent: number | null;
  rateFixed?: boolean;
  rateMode?: "single" | "periods";
  durationMode?: "all" | "intro" | "periods" | "custom" | "cbr";
  cbrOffset?: number | null;
  boundsMode?: "inherit" | "custom";
  amountEnabled?: boolean;
  termEnabled?: boolean;
  channelEnabled?: boolean;
  openingChannel?: "any" | "online" | "branch";
  tiers?: ProductRateTier[];
  customRateDescription?: string;
  checkAmount?: number | null;
  checkChannel?: "any" | "online" | "branch";
  periods?: ProductRatePeriod[];
  openingDate?: string;
  periodDescription?: string | null;
  includeCapitalization: boolean;
  capitalizationFrequency: "daily" | "monthly" | "quarterly" | "annually";
  calculationDays: number | null;
  manualReturn: { value: number | null; input: string } | null;
  rateKind: ProductRateKind;
  customTitle: string;
  titles: Partial<Record<ProductRateKind, string>>;
  descriptions: Partial<Record<ProductRateKind, string>>;
}
export interface ProductOperation {
  enabled: boolean;
  text: string;
  hasConditions: boolean;
  conditions: string;
}
export type ProductClosureKind = "recalculate" | "keep" | "conditional" | "custom";
export interface ProductEarlyClosureValue {
  kind: ProductClosureKind;
  rate: number | null;
  rateInput: string;
  descriptions: Partial<Record<ProductClosureKind, string>>;
}
export interface ProductConditionItem {
  id: string;
  title: string;
  description: string;
  buttonLabel?: string | undefined;
  buttonUrl?: string | undefined;
  actionLabel?: string | undefined;
  actionUrl?: string | undefined;
}
export interface ProductConditionsValue {
  enabled: boolean;
  items: ProductConditionItem[];
}
export interface ProductInterestPayment {
  frequency: "" | "at_maturity" | "monthly" | "quarterly" | "annually" | "daily" | "custom";
  frequencyDescription: string;
  destination: "" | "separate_account" | "capitalize" | "choice" | "custom";
  destinationDescription: string;
}
export interface ProductActionLink {
  id: string;
  label: string;
  url: string;
  showOnCard: boolean;
}
export interface ProductEditorValues {
  schemaVersion: 1;
  residentOnly?: boolean;
  accrualRules?: ProductAccrualRules;
  bankPublicId: string;
  productType: "deposit" | "savings_account";
  name: string;
  openingChannel: "any" | "online" | "branch";
  minAmountOnline: number | null;
  minAmountBranch: number | null;
  rates: ProductRateRow[];
  operations: Record<"replenishment" | "withdrawal" | "renewal", ProductOperation>;
  earlyClosure: ProductEarlyClosureValue;
  conditions: ProductConditionsValue;
  currencyCode: string;
  interestPayment: ProductInterestPayment;
  actionLinks: ProductActionLink[];
}
export interface CrmProductDraft {
  publishedRevision?: string | null;
  publishedAt?: string | null;
  offerPublicId?: string | null;
  publicId: string;
  productPublicId: string | null;
  revision: string;
  status: "draft" | "archived" | "deleted";
  values: ProductEditorValues;
  updatedAt: string;
}

// Additive defaults keep saved drafts from older editor versions readable.
export function normalizeProductEditorValues(values: ProductEditorValues): ProductEditorValues {
  return {
    ...values,
    conditions: values.conditions
      ? {
          ...values.conditions,
          items: (values.conditions.items ?? []).map((item) => {
            const buttonLabel = item.buttonLabel ?? item.actionLabel;
            const buttonUrl = item.buttonUrl ?? item.actionUrl;
            return {
              ...item,
              ...(buttonLabel ? { buttonLabel, actionLabel: buttonLabel } : {}),
              ...(buttonUrl ? { buttonUrl, actionUrl: buttonUrl } : {})
            };
          })
        }
      : { enabled: false, items: [] },
    currencyCode: values.currencyCode ?? "RUB",
    interestPayment: values.interestPayment ?? {
      frequency: "",
      frequencyDescription: "",
      destination: "",
      destinationDescription: ""
    },
    actionLinks: values.actionLinks ?? [
      { id: "main", label: "На сайт банка", url: "", showOnCard: true }
    ],
    rates: (values.rates ?? []).map((r) => ({
      ...r,
      ...(r.conditions
        ? {
            conditions: r.conditions.map((item) => {
              const buttonLabel = item.buttonLabel ?? item.actionLabel;
              const buttonUrl = item.buttonUrl ?? item.actionUrl;
              return {
                ...item,
                ...(buttonLabel ? { buttonLabel, actionLabel: buttonLabel } : {}),
                ...(buttonUrl ? { buttonUrl, actionUrl: buttonUrl } : {})
              };
            })
          }
        : {})
    }))
  };
}
// Catalog links open product details as an overlay, preserving the chosen rate and calculation.
export function productModalPath(
  publicId: string,
  selection: {
    variantId?: string;
    amount?: number;
    termDays?: number;
    currency?: string;
    bankSlug?: string;
  } = {}
): string {
  const query = new URLSearchParams({ modal: publicId });
  if (selection.variantId) query.set("variant", selection.variantId);
  if (selection.amount !== undefined && Number.isFinite(selection.amount) && selection.amount > 0)
    query.set("amount", String(selection.amount));
  if (
    selection.termDays !== undefined &&
    Number.isInteger(selection.termDays) &&
    selection.termDays > 0
  )
    query.set("termDays", String(selection.termDays));
  if (selection.currency) query.set("currency", selection.currency);
  if (selection.bankSlug) query.set("bank", selection.bankSlug);
  return `/deposits?${query}#banks`;
}
export function productActionUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
export function visibleProductActionLinks<
  T extends { label: string; url: string; showOnCard?: boolean; isPrimary?: boolean }
>(links: T[], surface: "card" | "details"): T[] {
  const complete = links.filter((link) => link.label.trim() && productActionUrl(link.url));
  if (surface === "details") return complete;
  if (links.some((link) => link.showOnCard !== undefined))
    return complete.filter((link) => link.showOnCard);
  const primary = complete.find((link) => link.isPrimary) ?? complete[0];
  return primary ? [primary] : [];
}

// The saved category drives filters; infer only old table rows whose kind stayed at base.
export const productRateKindLabels: Record<ProductRateKind, string> = {
  base: "Базовая",
  premium: "Premium",
  salary: "Зарплатным клиентам",
  pensioner: "Получающим пенсию в банке",
  new_customer: "Новым клиентам",
  conditional: "При выполнении условий",
  custom: "Свой вариант"
};
export function productRateKind(row: ProductRateRow): ProductRateKind {
  if (row.rateKind !== "base" || row.tableVersion !== 1) return row.rateKind;
  const name = (row.variantName || row.customTitle || row.titles.base || "Базовая").trim();
  if (/^(основная|базовая)( ставка)?$|^без дополнительных условий$/i.test(name)) return "base";
  if (/premium|премиум/i.test(name)) return "premium";
  if (/зарплат|^зп\b|^зп\s/i.test(name)) return "salary";
  if (/пенси/i.test(name)) return "pensioner";
  if (/нов.*клиент/i.test(name)) return "new_customer";
  if (/выполнени.*услов/i.test(name)) return "conditional";
  return "custom";
}
