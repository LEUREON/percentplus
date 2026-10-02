import type {
  ProductRatePeriod,
  ProductRateRow,
  ProductRateTier
} from "@bank-scanner/contracts/product-editor";
import { formatCbrFormula } from "@bank-scanner/contracts/product-editor-public";
import { emptyProductRateRow } from "./product-rate-rows";
import { periodDescription, ratePeriodErrors } from "./product-rate-periods";

export type Dimensions = { amount: boolean; term: boolean; channel: boolean };
export function dimensions(rows: ProductRateRow[]): Dimensions {
  const first = rows[0];
  return {
    amount: first?.amountEnabled ?? rows.some((r) => r.amountFrom !== null || r.amountTo !== null),
    term: first?.termEnabled ?? rows.some((r) => r.termFromDays !== null || r.termToDays !== null),
    channel:
      first?.channelEnabled ?? rows.some((r) => r.openingChannel && r.openingChannel !== "any")
  };
}
export function rowTier(row: ProductRateRow): ProductRateTier {
  return {
    id: row.id,
    amountFrom: row.amountFrom,
    amountTo: row.amountTo,
    termFromDays: row.termFromDays,
    termToDays: row.termMode === "exact" ? row.termFromDays : row.termToDays,
    ratePercent: row.ratePercent,
    openingChannel: row.openingChannel ?? "any"
  };
}
export const durationMode = (row: ProductRateRow) =>
  row.durationMode ?? (row.rateMode === "periods" ? "periods" : "all");
export const inheritsBounds = (row: ProductRateRow) =>
  row.boundsMode
    ? row.boundsMode === "inherit"
    : !dimensions([row]).amount && !dimensions([row]).term && !dimensions([row]).channel;
export function newSpecialRate(id: string): ProductRateRow {
  return {
    ...emptyProductRateRow(id),
    rateKind: "new_customer",
    boundsMode: "inherit",
    durationMode: "all"
  };
}
export function defaultPeriods(
  row: ProductRateRow,
  allRows?: ProductRateRow[]
): ProductRatePeriod[] {
  const hasBase = allRows?.some((r) => r.id !== row.id && (r.rateKind === "base" || !r.rateKind));
  return [
    {
      id: `${row.id}-intro`,
      unit: "months",
      duration: null,
      ratePercent: row.ratePercent,
      countStartMonth: true,
      bankCanChange: row.rateFixed === false
    },
    {
      id: `${row.id}-following`,
      unit: "remainder",
      duration: null,
      ratePercent: null,
      rateSource: allRows ? (hasBase ? "base" : "fixed") : "base",
      countStartMonth: true,
      bankCanChange: true
    }
  ];
}
export function switchDuration(
  row: ProductRateRow,
  mode: NonNullable<ProductRateRow["durationMode"]>
): Partial<ProductRateRow> {
  let periods = row.periods && row.periods.length >= 2 ? row.periods : defaultPeriods(row);
  if (durationMode(row) === "intro" && mode === "periods")
    periods = periods.map((p, i) => (i === 0 ? { ...p, ratePercent: row.ratePercent } : p));
  return {
    durationMode: mode,
    rateMode: mode === "intro" || mode === "periods" ? "periods" : "single",
    periods,
    ...(mode === "intro" && durationMode(row) === "periods"
      ? { ratePercent: periods[0]?.ratePercent ?? row.ratePercent }
      : {})
  };
}
export function baseRateLabel(base: ProductRateRow[]): string {
  const rates = [...new Set(base.map((r) => r.ratePercent))];
  if (base.some((r) => durationMode(r) === "custom")) return "Базовая ставка — особые правила";
  if (base.some((r) => durationMode(r) === "periods")) return "Базовая ставка по периодам";
  if (!base.length || rates.every((r) => r === null)) return "Базовая ставка ещё не указана";
  return rates.length === 1 && rates[0] !== null
    ? `Базовая ставка — сейчас ${String(rates[0]).replace(".", ",")}%`
    : "Базовая ставка по таблице сумм и сроков";
}
export function variantSummary(row: ProductRateRow, base: ProductRateRow[]): string {
  if (row.periodDescription != null) return row.periodDescription;
  if (durationMode(row) === "custom")
    return row.customRateDescription || "Укажите нестандартные условия ставки.";
  const tiered = !inheritsBounds(row) && (row.tiers?.length ?? 0) > 0;
  if (durationMode(row) === "all" && tiered)
    return "Ставка на всё время размещения — по таблице сумм, сроков и способов открытия.";
  if (durationMode(row) === "cbr")
    return row.ratePercent === null
      ? "Укажите смещение от ставки ЦБ."
      : `${formatCbrFormula(row.cbrOffset)} (${String(row.ratePercent).replace(".", ",")}%) годовых.`;
  if (durationMode(row) === "all")
    return row.ratePercent === null
      ? "Укажите ставку."
      : `${String(row.ratePercent).replace(".", ",")}% годовых на всё время размещения.`;
  const periods = (row.periods ?? []).map((p, i) =>
    durationMode(row) === "intro" && i === 0 ? { ...p, ratePercent: row.ratePercent } : p
  );
  const lines = periodDescription(periods).split("\n");
  return periods
    .map((p, i) =>
      p.rateSource === "base"
        ? `${p.unit === "remainder" ? "Затем" : `Период ${i + 1}`} — ${baseRateLabel(base).toLowerCase()}.${p.bankCanChange ? " Банк может изменить эту ставку." : ""}`
        : tiered && durationMode(row) === "intro" && i === 0
          ? lines[i]?.replace(/—.*$/, "— начальная ставка по таблице.")
          : lines[i]
    )
    .join("\n");
}

export function chooseTier(
  tiers: ProductRateTier[],
  dims: Dimensions,
  amount: number | null,
  days: number | null,
  channel: string
) {
  if (dims.amount && amount === null) return { error: "Укажите сумму для выбора ставки." };
  if (dims.term && (days === null || days <= 0))
    return { error: "Укажите срок для выбора ставки." };
  if (dims.channel && channel === "any") return { error: "Выберите способ открытия для расчёта." };
  if (
    tiers.some(
      (t) =>
        (dims.amount &&
          t.amountFrom !== null &&
          t.amountTo !== null &&
          t.amountFrom > t.amountTo) ||
        (dims.term &&
          t.termFromDays !== null &&
          t.termToDays !== null &&
          t.termFromDays > t.termToDays)
    )
  )
    return { error: "Исправьте границы диапазонов в таблице." };
  const matches = tiers.filter(
    (t) =>
      (!dims.amount ||
        ((t.amountFrom === null || amount! >= t.amountFrom) &&
          (t.amountTo === null || amount! <= t.amountTo))) &&
      (!dims.term ||
        ((t.termFromDays === null || days! >= t.termFromDays) &&
          (t.termToDays === null || days! <= t.termToDays))) &&
      (!dims.channel || t.openingChannel === "any" || t.openingChannel === channel)
  );
  if (matches.length > 1)
    return { error: "Для этих параметров подходят несколько строк. Уточните диапазоны." };
  if (!matches.length)
    return { error: "Для этой суммы, срока и способа открытия ставка не задана." };
  return { tier: matches[0]! };
}
export function resolveVariant(
  row: ProductRateRow,
  base: ProductRateRow[]
): { row: ProductRateRow; error?: string } {
  if (row.rateKind === "base" && base.length) {
    const selection = chooseTier(
      base.map(rowTier),
      dimensions(base),
      row.checkAmount ?? null,
      row.calculationDays,
      row.checkChannel ?? "any"
    );
    if (!selection.tier)
      return { row: { ...row, ratePercent: null, periods: [] }, error: selection.error! };
    const chosen = base.find((r) => r.id === selection.tier!.id)!;
    // Keep simulation inputs and manual override while resolving the matching base band.
    row = {
      ...chosen,
      checkAmount: row.checkAmount ?? null,
      calculationDays: row.calculationDays,
      checkChannel: row.checkChannel ?? "any",
      openingDate: row.openingDate ?? "",
      manualReturn: row.manualReturn,
      includeCapitalization: row.includeCapitalization,
      capitalizationFrequency: row.capitalizationFrequency
    };
  }
  const unavailable = (error: string) => ({
    row: { ...row, ratePercent: null, periods: [], manualReturn: row.manualReturn },
    error
  });
  if (durationMode(row) === "custom")
    return unavailable("Для этих условий автоматический расчёт недоступен.");
  const needsBase =
    row.rateKind !== "base" &&
    (inheritsBounds(row) ||
      (row.periods?.some((p) => p.rateSource === "base") && durationMode(row) !== "all"));
  let baseRate: number | null = null;
  if (needsBase) {
    if (!base.length) return unavailable("Добавьте базовую ставку.");
    const selected = chooseTier(
      base.map(rowTier),
      dimensions(base),
      row.checkAmount ?? null,
      row.calculationDays,
      row.checkChannel ?? "any"
    );
    if (!selected.tier) return unavailable(selected.error!);
    const baseRow = base.find((r) => r.id === selected.tier!.id)!;
    if (
      durationMode(row) !== "all" &&
      row.periods?.some((p) => p.rateSource === "base") &&
      durationMode(baseRow) !== "all"
    )
      return unavailable(
        "У базовой ставки особые правила. Для такой комбинации укажите доходность вручную."
      );
    baseRate = selected.tier.ratePercent;
  }
  let nominal = row.ratePercent;
  if (row.rateKind !== "base" && !inheritsBounds(row)) {
    const selected = chooseTier(
      [rowTier(row), ...(row.tiers ?? [])],
      dimensions([row]),
      row.checkAmount ?? null,
      row.calculationDays,
      row.checkChannel ?? "any"
    );
    if (!selected.tier) return unavailable(selected.error!);
    nominal = selected.tier.ratePercent;
  }
  const mode = durationMode(row);
  const periods = (row.periods ?? []).map((p, i) => ({
    ...p,
    rateSource: "fixed" as const,
    ratePercent:
      p.rateSource === "base" ? baseRate : mode === "intro" && i === 0 ? nominal : p.ratePercent
  }));
  return {
    ...((mode === "intro" || mode === "periods") && ratePeriodErrors(periods).length
      ? { error: ratePeriodErrors(periods).join(" ") }
      : {}),
    row: {
      ...row,
      ratePercent: nominal,
      rateMode: mode === "intro" || mode === "periods" ? "periods" : "single",
      periods
    }
  };
}
