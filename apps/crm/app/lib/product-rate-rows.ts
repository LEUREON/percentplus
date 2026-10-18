import { periodRateReturn, ratePeriodErrors } from "./product-rate-periods";
export const rateVariants = {
  new_customer: {
    label: "Для новых клиентов",
    title: "Для новых клиентов",
    description: "Специальная ставка для новых клиентов банка."
  },
  base: {
    label: "Базовая",
    title: "Без дополнительных условий",
    description: "Подходит, если не хотите выполнять дополнительные требования."
  },
  pensioner: {
    label: "Для получающих пенсию",
    title: "Для получающих пенсию",
    description: "Специальная ставка для получающих пенсию."
  },
  salary: {
    label: "Для зарплатных клиентов",
    title: "Для зарплатных клиентов",
    description: "Специальная ставка для зарплатных клиентов."
  },
  premium: {
    label: "Для премиум-клиентов",
    title: "Для премиум-клиентов",
    description: "Специальная ставка для премиум-клиентов."
  },
  conditional: {
    label: "При выполнении условий",
    title: "При выполнении условий",
    description: "Ставка доступна при выполнении дополнительных условий банка."
  },
  custom: { label: "Свой вариант", title: "", description: "" }
} as const;

import type { ProductRateRow, ProductRateKind } from "@bank-scanner/contracts/product-editor";
export type { ProductRateRow, ProductRateKind } from "@bank-scanner/contracts/product-editor";

export function emptyProductRateRow(id: string): ProductRateRow {
  return {
    id,
    termMode: "exact",
    termFromDays: null,
    termToDays: null,
    amountFrom: null,
    amountTo: null,
    ratePercent: null,
    includeCapitalization: false,
    capitalizationFrequency: "monthly",
    calculationDays: 365,
    manualReturn: null,
    rateKind: "base",
    customTitle: "",
    titles: {},
    descriptions: {}
  };
}

export function productRateCalculationDays(row: ProductRateRow, isDeposit: boolean): number | null {
  if (!isDeposit) return row.calculationDays ?? null;
  if (row.termMode === "exact") return row.termFromDays;
  if (row.termFromDays === null || row.termToDays === null || row.termFromDays > row.termToDays)
    return null;
  return row.termToDays;
}

export function productRateAutomaticReturn(row: ProductRateRow, isDeposit: boolean): number | null {
  const days = productRateCalculationDays(row, isDeposit);
  if (days === null || days <= 0) return null;
  if (row.rateMode === "periods") return periodRateReturn(row, days);
  if (row.ratePercent === null) return null;
  const result = calculateEffectiveDepositRate({
    nominalRate: row.ratePercent,
    termDays: days,
    capitalizationAvailable: row.includeCapitalization ?? false,
    interestPaymentFrequency: row.capitalizationFrequency ?? "monthly",
    ...(row.capitalizationFrequency === "daily" ? { capitalizationInterval: 1 } : {})
  });
  return result !== null && Number.isFinite(result) ? result : null;
}

export function productRateActualReturn(row: ProductRateRow, isDeposit: boolean): number | null {
  return row.manualReturn ? row.manualReturn.value : productRateAutomaticReturn(row, isDeposit);
}

export function parseReturnPercent(raw: string): number | null | undefined {
  if (raw === "") return null;
  if (!/^\d+(?:[.,]\d{0,4})?$/.test(raw)) return undefined;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
    ? value
    : undefined;
}

export function productRatePresentation(row: ProductRateRow, bankName = "") {
  const preset = rateVariants[row.rateKind] ?? rateVariants.base;
  const bank = bankName.trim() ? ` в банке «${bankName.trim()}»` : "";
  const descriptions: Record<ProductRateKind, string> = {
    new_customer: `Специальная ставка для новых клиентов${bank}.`,
    base: `Базовая ставка${bank} без дополнительных требований к клиенту.`,
    pensioner: `Специальная ставка для клиентов, получающих пенсию${bank}.`,
    salary: `Специальная ставка для зарплатных клиентов${bank}.`,
    premium: `Специальная ставка для премиум-клиентов${bank}.`,
    conditional: bankName.trim()
      ? `Ставка доступна при выполнении дополнительных условий банка «${bankName.trim()}».`
      : rateVariants.conditional.description,
    custom: ""
  };
  return {
    title:
      row.titles?.[row.rateKind] ??
      (row.rateKind === "custom" ? (row.customTitle ?? "") : preset.title),
    description:
      row.descriptions?.[row.rateKind] ?? descriptions[row.rateKind] ?? preset.description
  };
}

// undefined rejects an invalid edit; null keeps an unanswered field distinct from zero.
export function parseWholeAmount(raw: string): number | null | undefined {
  if (raw === "") return null;
  if (!/^[0-9]+$/.test(raw)) return undefined;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : undefined;
}

export function parseMoneyAmount(raw: string): number | null | undefined {
  if (raw === "") return null;
  if (!/^\d+(?:[.,]\d{0,2})?$/.test(raw)) return undefined;
  const normalized = raw.replace(",", ".");
  const value = Number(normalized);
  if (!Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER) return undefined;
  const [whole = "", fraction = ""] = normalized.split(".");
  const cents = fraction.replace(/0+$/, "");
  const canonical = whole.replace(/^0+(?=\d)/, "") + (cents ? `.${cents}` : "");
  // Reject amounts that JavaScript cannot represent without changing the entered cents.
  return String(value) === canonical ? value : undefined;
}

export function parseRatePercent(raw: string): number | null | undefined {
  if (raw === "") return null;
  if (!/^\d+(?:[.,]\d{0,4})?$/.test(raw)) return undefined;
  const value = Number(raw.replace(",", "."));
  return value <= 100 ? value : undefined;
}

export function parseCbrOffset(raw: string): number | null | undefined {
  if (raw === "") return null;
  const trimmed = raw.trim();
  if (trimmed === "-" || trimmed === "+") return undefined;
  if (!/^[+-]?\d+(?:[.,]\d{0,4})?$/.test(trimmed)) return undefined;
  const value = Number(trimmed.replace(",", "."));
  return Number.isFinite(value) && value >= -100 && value <= 100 ? value : undefined;
}

export function productRateRowErrors(row: ProductRateRow, isDeposit: boolean): string[] {
  const errors: string[] = row.rateMode === "periods" ? ratePeriodErrors(row.periods ?? []) : [];
  if (isDeposit) {
    if (row.termFromDays === 0 || (row.termMode === "range" && row.termToDays === 0))
      errors.push("Срок должен быть не меньше 1 дня.");
    if (
      row.termMode === "range" &&
      row.termFromDays !== null &&
      row.termToDays !== null &&
      row.termToDays < row.termFromDays
    )
      errors.push("Срок «до» не может быть меньше срока «от».");
  }
  if (row.amountFrom !== null && row.amountTo !== null && row.amountTo < row.amountFrom)
    errors.push("Сумма «до» не может быть меньше суммы «от».");
  return errors;
}
import { calculateEffectiveDepositRate } from "@bank-scanner/contracts/deposit-rate";
