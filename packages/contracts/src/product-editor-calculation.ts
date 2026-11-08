import { calendarPaymentRow, productRateKind } from "./product-editor.js";
import type {
  ProductAccrualRules,
  ProductInterestPayment,
  ProductRatePeriod,
  ProductRateRow
} from "./product-editor.js";
import {
  addMonths,
  currentOpeningDate,
  calculationHorizon,
  calculationRateCanChange,
  parseOpeningDate,
  periodEnd,
  periodRateReturn
} from "./product-editor-periods.js";
import { normalizeDraftParameters } from "./product-editor-parameters.js";

export interface YieldCalculationResult {
  value: number | null;
  error: string;
  days: number | null;
  approximate?: boolean;
  assumptions?: string[];
}

const durationMode = (row: ProductRateRow) =>
  row.durationMode ?? (row.rateMode === "periods" ? "periods" : "all");
const DAY = 86400000;
export function tableYield(
  row: ProductRateRow,
  rows: ProductRateRow[],
  isDeposit: boolean,
  rules: ProductAccrualRules,
  openingDate = row.openingDate || currentOpeningDate(),
  fallbackFrequency?: ProductInterestPayment["frequency"]
): YieldCalculationResult {
  row = calendarPaymentRow(row, isDeposit);
  rules = row.accrualRules ?? rules;
  const horizon = calculationHorizon(row, isDeposit, openingDate, rules, fallbackFrequency);
  const days =
    horizon?.days ??
    (isDeposit && row.termMode === "exact" ? row.termFromDays : row.calculationDays);
  const unavailable = (error: string) => ({ value: null, error, days });
  if (row.manualReturn && row.openingDate && row.openingDate !== openingDate)
    return unavailable("Ручная доходность указана для другой даты открытия.");
  if (row.manualReturn && horizon && row.calculationDays !== days)
    return unavailable("Ручная доходность указана для другого срока.");
  if (row.manualReturn) return { value: row.manualReturn.value, error: "", days };
  if (horizon && days === 0) return { value: 0, error: "", days };
  if (!days || !Number.isSafeInteger(days) || days > 36500) return unavailable("");
  if (
    isDeposit &&
    ((row.termFromDays !== null && days < row.termFromDays) ||
      (row.termMode === "range" && row.termToDays !== null && days > row.termToDays))
  )
    return unavailable("Срок расчёта должен входить в диапазон.");
  if (row.parameters?.some((p) => p.affectsReturn))
    return unavailable("Свой параметр влияет на расчёт — укажите доходность вручную.");
  if (durationMode(row) === "custom")
    return unavailable("Для этих условий укажите доходность вручную.");
  const periods =
    durationMode(row) === "all" || durationMode(row) === "cbr"
      ? [
          {
            id: "all",
            unit: "remainder" as const,
            duration: null,
            ratePercent: row.ratePercent,
            countStartMonth: true,
            bankCanChange: durationMode(row) === "cbr"
          }
        ]
      : (row.periods ?? []);
  const opening = parseOpeningDate(openingDate);
  const requiresDate =
    (row.includeCapitalization && row.capitalizationFrequency !== "daily") ||
    rules.dayCount === "actual" ||
    rules.balance === "minimum_monthly" ||
    periods.some((p) => p.unit === "months" || p.unit === "calendar_months");
  if (requiresDate && !opening) return unavailable("Укажите дату открытия.");
  const origin = (requiresDate ? opening : null) ?? new Date(Date.UTC(2001, 0, 1));
  const firstAccrual = new Date(origin.getTime() + (rules.start === "next_day" ? DAY : 0));
  const end = new Date(firstAccrual.getTime() + days * DAY);
  let cursor = origin;
  const segments: { end: number; rate: number }[] = [];
  if (!periods.length) return unavailable("Заполните периоды.");
  for (const [index, p] of periods.entries()) {
    if (p.unit === "remainder" && index !== periods.length - 1)
      return unavailable("Последний период должен быть в конце.");
    const finish = p.unit === "remainder" ? end : periodEnd(cursor, p);
    if (!finish || finish <= cursor) return unavailable("Укажите продолжительность периодов.");
    let rate = p.ratePercent;
    if ("rateSource" in p && p.rateSource && p.rateSource !== "fixed") {
      const candidates =
        p.rateSource === "row"
          ? rows.filter((r) => r.id === p.sourceRowId)
          : rows.filter(
              (r) =>
                productRateKind(r) === "base" &&
                r.id !== row.id &&
                (!isDeposit ||
                  (r.termMode === "exact"
                    ? r.termFromDays === null || days === r.termFromDays
                    : (r.termFromDays === null || days >= r.termFromDays) &&
                      (r.termToDays === null || days <= r.termToDays))) &&
                (r.openingChannel === row.openingChannel ||
                  (row.openingChannel !== "atm" && (r.openingChannel ?? "any") === "any")) &&
                (r.amountFrom === null ||
                  (row.amountFrom !== null && row.amountFrom >= r.amountFrom)) &&
                (r.amountTo === null || (row.amountTo !== null && row.amountTo <= r.amountTo))
            );
      if (
        !candidates.length ||
        candidates.some(
          (r) =>
            r.id === row.id ||
            durationMode(r) !== "all" ||
            r.ratePercent === null ||
            r.ratePercent !== candidates[0]!.ratePercent ||
            r.parameters?.some((x) => x.affectsReturn)
        )
      )
        return unavailable(
          "Для связанной строки нет однозначной ставки. Укажите процент отдельно."
        );
      rate = candidates[0]!.ratePercent;
    }
    if (rate === null || !Number.isFinite(rate) || rate < 0 || rate > 100)
      return unavailable("Заполните ставки периодов.");
    segments.push({ end: finish.getTime(), rate });
    cursor = finish;
    if (cursor >= end) break;
  }
  if (cursor < end) return unavailable("Укажите ставку на оставшийся срок.");
  if (!requiresDate && row.includeCapitalization && row.capitalizationFrequency !== "daily") {
    let from = firstAccrual.getTime();
    const fixedPeriods: ProductRatePeriod[] = [];
    for (const [i, segment] of segments.entries()) {
      const length = (segment.end - from) / DAY;
      if (length > 0)
        fixedPeriods.push({
          id: String(i),
          unit: "days",
          duration: length,
          ratePercent: segment.rate,
          countStartMonth: true,
          bankCanChange: false
        });
      from = segment.end;
    }
    if (fixedPeriods.length) fixedPeriods[fixedPeriods.length - 1]!.unit = "remainder";
    return {
      value: periodRateReturn({ ...row, periods: fixedPeriods, openingDate: "" }, days),
      error: "",
      days,
      approximate: true
    };
  }
  let balance = 1,
    accrued = 0,
    monthMinimum = 1,
    segment = 0;
  const interval = { daily: 0, monthly: 1, quarterly: 3, annually: 12 }[
    row.capitalizationFrequency
  ];
  let paymentNumber = 1;
  let nextAnniversary = addMonths(origin, interval || 1).getTime();
  const skippedMonth =
    rules.balance === "minimum_monthly" &&
    rules.openingMonth === "full_only" &&
    origin.getUTCDate() !== 1
      ? origin.getUTCMonth()
      : -1;
  for (let n = 0; n < days; n++) {
    const date = new Date(firstAccrual.getTime() + n * DAY);
    const tomorrow = new Date(date.getTime() + DAY);
    while (segment < segments.length - 1 && date.getTime() >= segments[segment]!.end) segment++;
    if (date.getUTCDate() === 1) monthMinimum = balance;
    const skip =
      skippedMonth >= 0 &&
      date.getUTCFullYear() === origin.getUTCFullYear() &&
      date.getUTCMonth() === skippedMonth;
    const year = date.getUTCFullYear();
    const divisor =
      rules.dayCount === "365"
        ? 365
        : (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
          ? 366
          : 365;
    if (!skip)
      accrued +=
        ((rules.balance === "minimum_monthly" ? monthMinimum : balance) * segments[segment]!.rate) /
        100 /
        divisor;
    const monthEnd = tomorrow.getUTCDate() === 1;
    const capitalize =
      row.includeCapitalization &&
      (row.capitalizationFrequency === "daily" ||
        (rules.capitalizationTiming === "anniversary"
          ? tomorrow.getTime() >= nextAnniversary
          : monthEnd &&
            (interval === 1 ||
              (interval === 3 ? (date.getUTCMonth() + 1) % 3 === 0 : date.getUTCMonth() === 11))));
    if (capitalize) {
      balance += accrued;
      accrued = 0;
      if (rules.capitalizationTiming === "anniversary") {
        paymentNumber++;
        nextAnniversary = addMonths(origin, paymentNumber * (interval || 1)).getTime();
      }
    }
  }
  return { value: (balance + accrued - 1) * 100, error: "", days };
}

// Display estimates may assume eligibility for a known rate, but never invent a rate or formula.
// The strict calculation above remains available for validation and saved financial values.
export function estimateTableYield(
  row: ProductRateRow,
  rows: ProductRateRow[],
  isDeposit: boolean,
  rules: ProductAccrualRules,
  openingDate = row.openingDate || currentOpeningDate(),
  fallbackFrequency?: ProductInterestPayment["frequency"],
  amount?: number,
  currencyCode = "RUB"
): YieldCalculationResult {
  const copy = (item: ProductRateRow) => ({
    ...item,
    parameters: [...(item.parameters ?? [])],
    conditions: [...(item.conditions ?? [])]
  });
  const candidates = (rows.some((item) => item.id === row.id) ? rows : [...rows, row]).map(copy);
  // Use the caller's selected row, which may contain a horizon chosen in the calculator.
  const index = candidates.findIndex((item) => item.id === row.id);
  candidates[index] = copy(row);
  const selected = candidates[index]!;
  const units: Record<string, RegExp> = {
    RUB: /^(?:₽|rub|руб(?:лей|ля|ль|\.)?)$/i,
    CNY: /^(?:¥|cny|юан(?:ь|я|ей))$/i,
    USD: /^(?:\$|usd|доллар(?:ов|а)?)$/i,
    EUR: /^(?:€|eur|евро)$/i
  };
  const appliedCaps = new Set<string>();
  const exceededCaps = new Map<string, NonNullable<ProductRateRow["parameters"]>>();
  for (const candidate of candidates) {
    candidate.parameters = (candidate.parameters ?? []).filter((parameter) => {
      if (
        !parameter.affectsReturn ||
        !/^(лимит повышенной ставки|максимальная сумма для повышенной ставки)$/i.test(
          parameter.name.trim()
        )
      )
        return true;
      const value = parameter.value.replace(/[\s\u00a0\u202f]/g, "");
      const match = /^(\d+(?:[.,]\d+)?)(.+)$/.exec(value);
      if (!match || !units[currencyCode]?.test(match[2]!)) return true;
      const cap = Number(match[1]!.replace(",", "."));
      if (
        !Number.isFinite(cap) ||
        cap <= 0 ||
        amount === undefined ||
        !Number.isFinite(amount) ||
        amount < 0
      )
        return true;
      if (amount > cap) {
        exceededCaps.set(candidate.id, [...(exceededCaps.get(candidate.id) ?? []), parameter]);
        return true;
      }
      appliedCaps.add(candidate.id);
      return false;
    });
  }
  normalizeDraftParameters({ rates: candidates, currencyCode });
  // Even an encoded amount bound must not turn an over-limit estimate into a full-rate estimate.
  for (const candidate of candidates)
    for (const parameter of exceededCaps.get(candidate.id) ?? [])
      if (!candidate.parameters.some((item) => item.id === parameter.id))
        candidate.parameters.push(parameter);
  if (exceededCaps.has(selected.id))
    return {
      value: null,
      error: "Сумма превышает лимит повышенной ставки. Для превышения не задан порядок расчёта.",
      days:
        calculationHorizon(selected, isDeposit, openingDate, rules, fallbackFrequency)?.days ??
        (isDeposit && selected.termMode === "exact"
          ? selected.termFromDays
          : selected.calculationDays)
    };
  const result = tableYield(selected, candidates, isDeposit, rules, openingDate, fallbackFrequency);
  if (result.value === null) return result;
  const assumptions: string[] = [];
  if (!isDeposit) assumptions.push("При неизменной сумме, без пополнений и снятий.");
  if (calculationRateCanChange(selected, isDeposit))
    assumptions.push("По текущей ставке; она может измениться.");
  const relevantIds = new Set([
    selected.id,
    ...(selected.periods ?? []).map((period) => period.sourceRowId).filter(Boolean)
  ]);
  if (
    selected.conditions?.length ||
    productRateKind(selected) !== "base" ||
    candidates.some((item) => relevantIds.has(item.id) && item.conditions.length)
  )
    assumptions.push("При выполнении условий выбранной ставки.");
  if ([...appliedCaps].some((id) => relevantIds.has(id)))
    assumptions.push("Сумма расчёта находится в пределах лимита повышенной ставки.");
  if (result.approximate) assumptions.push("Капитализация рассчитана ориентировочно.");
  const approximate =
    result.approximate || !isDeposit || calculationRateCanChange(selected, isDeposit);
  return {
    ...result,
    ...(approximate ? { approximate: true } : {}),
    ...(assumptions.length ? { assumptions } : {})
  };
}
