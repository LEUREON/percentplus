export { normalizeDraftParameters } from "./product-editor-parameters.js";
export const PRODUCT_OPENING_CHANNELS = ["any", "online", "branch", "atm"] as const;
export type ProductOpeningChannel = (typeof PRODUCT_OPENING_CHANNELS)[number];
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
  openingChannel: ProductOpeningChannel;
}
export interface ProductRateParameter {
  id: string;
  name: string;
  value: string;
  affectsReturn: boolean;
}
export interface ProductAccrualRules {
  balance: "daily" | "minimum_monthly" | "principal";
  dayCount: "365" | "actual";
  openingMonth: "partial" | "full_only";
  start: "opening" | "next_day";
  capitalizationTiming: "anniversary" | "month_end";
}
export interface ProductRateRow {
  /** Payment schedule of this variant; destination remains common to the product. */
  interestPayment?: Pick<ProductInterestPayment, "frequency" | "frequencyDescription">;
  /** Per-variant rules; legacy products retain their common rules as a fallback. */
  accrualRules?: ProductAccrualRules;
  tableVersion?: 1;
  variantName?: string;
  variantDescription?: string;
  /** Editorial heading before this row; applies until the next heading. */
  sectionTitle?: string | undefined;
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
  openingChannel?: ProductOpeningChannel;
  tiers?: ProductRateTier[];
  customRateDescription?: string;
  checkAmount?: number | null;
  checkChannel?: ProductOpeningChannel;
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
export function groupProductRates(rows: ProductRateRow[], visibleRows = rows) {
  const visible = new Set(visibleRows.map((row) => row.id));
  const groups: { id: string; title: string; rows: ProductRateRow[] }[] = [];
  let group: (typeof groups)[number] | undefined;
  for (const row of rows) {
    const title = row.sectionTitle?.trim() ?? "";
    if (!group || title) {
      group = { id: row.id, title, rows: [] };
      groups.push(group);
    }
    if (visible.has(row.id)) group.rows.push(row);
  }
  return groups.filter((group) => group.rows.length);
}

export function rateSectionTitles(rows: ProductRateRow[]): Map<string, string> {
  return new Map(
    groupProductRates(rows).flatMap((group) =>
      group.rows.map((row) => [row.id, group.title] as const)
    )
  );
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
  frequency:
    | ""
    | "at_maturity"
    | "monthly"
    | "calendar_monthly"
    | "quarterly"
    | "annually"
    | "daily"
    | "custom";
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
  openingChannel: ProductOpeningChannel;
  minAmountOnline: number | null;
  minAmountBranch: number | null;
  minAmountAtm?: number | null;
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

export interface AiProductDraftRequest {
  values: ProductEditorValues;
  sourceUrl: string;
  instructions: string;
  useExamples: boolean;
  sourceText?: string;
  attachment?: { name: string; mimeType: string; base64: string };
}
export interface AiProductDraftEvidence {
  section: string;
  sourceId: string;
  quote: string;
}
export interface AiProductDraftResponse {
  values: ProductEditorValues;
  warnings: string[];
  evidence: AiProductDraftEvidence[];
  sources: Array<{ id: string; title: string; url: string; kind: "url" | "file" }>;
  styleExamples: Array<{ bankName: string; productName: string }>;
  usage?: { inputTokens: number; outputTokens: number; weightedTokens: number };
}
export interface AiProductDraftJob {
  jobId: string;
  status: "sources" | "model" | "completed" | "failed" | "cancelled";
  result?: AiProductDraftResponse;
  error?: string;
  errorCode?: string;
}

// A calendar-month account schedule also counts monthly rate periods by calendar boundaries.
export function calendarPaymentRow(
  row: ProductRateRow,
  isDeposit: boolean,
  fallbackFrequency?: ProductInterestPayment["frequency"]
): ProductRateRow {
  if (
    isDeposit ||
    (row.interestPayment?.frequency ?? fallbackFrequency) !== "calendar_monthly" ||
    !row.periods?.some((period) => period.unit === "months")
  )
    return row;
  return {
    ...row,
    periods: row.periods.map((period) =>
      period.unit === "months" ? { ...period, unit: "calendar_months" } : period
    )
  };
}

// Additive defaults keep saved drafts from older editor versions readable.
export function normalizeProductEditorValues(values: ProductEditorValues): ProductEditorValues {
  const hasConditionalRate = values.rates?.some((row) => productRateKind(row) !== "base");
  const receivesLegacyConditions = (row: ProductRateRow) =>
    values.conditions?.enabled && (!hasConditionalRate || productRateKind(row) !== "base");
  return {
    ...values,
    // Keep legacy conditions until a rate exists to receive them.
    conditions: values.rates?.length
      ? { enabled: false, items: [] }
      : (values.conditions ?? { enabled: false, items: [] }),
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
      ...calendarPaymentRow(r, values.productType === "deposit", values.interestPayment?.frequency),
      ...(r.conditions || receivesLegacyConditions(r)
        ? {
            conditions: [
              ...(receivesLegacyConditions(r)
                ? values.conditions.items.filter(
                    (item) => !r.conditions?.some((existing) => existing.id === item.id)
                  )
                : []),
              ...(r.conditions ?? [])
            ].map((item) => {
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
