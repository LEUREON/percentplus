import { calendarPaymentRow } from "./product-editor.js";
import type { ProductAccrualRules, ProductInterestPayment, ProductRatePeriod, ProductRateRow } from "./product-editor.js";

const DAY = 86400000;
export const illustrativeOpeningDate = "2026-09-15";
export function parseOpeningDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}
export function addMonths(date: Date, months: number): Date {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), last));
  return target;
}
export function periodEnd(start: Date, period: ProductRatePeriod): Date | null {
  const n = period.duration;
  if (period.unit === "remainder" || !Number.isSafeInteger(n) || n === null || n <= 0 || n > 36500)
    return null;
  if (period.unit === "days") return new Date(start.getTime() + n * DAY);
  if (period.unit === "months") return addMonths(start, n);
  return new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n + (period.countStartMonth ? 0 : 1), 1)
  );
}
export function ratePeriodErrors(periods: ProductRatePeriod[]): string[] {
  if (!periods.length) return ["Добавьте периоды ставки."];
  const errors: string[] = [];
  periods.forEach((period, index) => {
    if (
      period.unit !== "remainder" &&
      (period.duration === null || period.duration <= 0 || !Number.isSafeInteger(period.duration))
    )
      errors.push(`Укажите длительность периода ${index + 1}: не меньше 1.`);
    if (
      period.rateSource !== "base" &&
      (period.ratePercent === null ||
        !Number.isFinite(period.ratePercent) ||
        period.ratePercent < 0 ||
        period.ratePercent > 100)
    )
      errors.push(`Укажите ставку для периода ${index + 1}.`);
    if (period.unit === "remainder" && index !== periods.length - 1)
      errors.push("Период «Всё оставшееся время» должен быть последним.");
  });
  if (periods.at(-1)?.unit !== "remainder") errors.push("Укажите ставку на оставшееся время.");
  return errors;
}
export function periodDescription(periods: ProductRatePeriod[]): string {
  const plural = (n: number | null, forms: [string, string, string]) =>
    n === null ? forms[2] : pluralRu(n, forms);
  return periods
    .map((p, i) => {
      const rate =
        p.ratePercent === null
          ? "ставка не указана"
          : `${String(p.ratePercent).replace(".", ",")}% годовых`;
      const n = p.duration ?? "…";
      const lead = i === 0 ? "Сначала" : "Затем";
      const month = i === 0 ? "открытия" : "начала периода";
      let duration: string;
      if (p.unit === "remainder") duration = "Всё оставшееся время";
      else if (p.unit === "days")
        duration = `${lead} ${n} ${plural(p.duration, ["день", "дня", "дней"])}`;
      else if (p.unit === "months")
        duration = `${lead} ${n} ${plural(p.duration, ["месяц", "месяца", "месяцев"])} с даты ${month}`;
      else if (p.countStartMonth)
        duration = `${lead} ${n} ${plural(p.duration, ["календарный месяц", "календарных месяца", "календарных месяцев"])} (месяц ${month} считается первым)`;
      else
        duration = `До конца месяца ${month} и ещё ${n} ${plural(p.duration, ["календарный месяц", "календарных месяца", "календарных месяцев"])}`;
      return `${duration} — ${rate}.${p.bankCanChange ? " Банк может изменить эту ставку." : ""}`;
    })
    .join("\n");
}
export function periodDatePreview(periods: ProductRatePeriod[], openingDate: string) {
  let start = parseOpeningDate(openingDate);
  if (!start) return [];
  const result: Array<{ id: string; from: string; through: string | null }> = [];
  const format = (date: Date) => date.toLocaleDateString("ru-RU", { timeZone: "UTC" });
  for (const period of periods) {
    const end = periodEnd(start, period);
    if (period.unit !== "remainder" && !end) break;
    result.push({
      id: period.id,
      from: format(start),
      through: end ? format(new Date(end.getTime() - DAY)) : null
    });
    if (!end) break;
    start = end;
  }
  return result;
}

// Indicative Actual/365 model. Rate changes do not themselves capitalize interest.
// Capitalization uses the same fixed intervals as the existing single-rate calculator.
export function periodRateReturn(row: ProductRateRow, days: number): number | null {
  const periods = row.periods ?? [];
  if (periods.some((p) => p.rateSource === "base")) return null;
  if (!Number.isSafeInteger(days) || days <= 0 || days > 36500 || ratePeriodErrors(periods).length)
    return null;
  const needsDate = periods.some((p) => p.unit === "months" || p.unit === "calendar_months");
  const opening = parseOpeningDate(row.openingDate ?? "");
  if (needsDate && !opening) return null;
  const startDate = opening ?? new Date(Date.UTC(2000, 0, 1));
  let currentDate = startDate;
  let cursor = 0;
  const segments: Array<{ from: number; to: number; rate: number }> = [];
  for (const period of periods) {
    if (cursor >= days) break;
    const end = periodEnd(currentDate, period);
    const to =
      period.unit === "remainder"
        ? days
        : end
          ? Math.min(days, (end.getTime() - startDate.getTime()) / DAY)
          : NaN;
    if (!Number.isFinite(to) || to <= cursor) return null;
    segments.push({ from: cursor, to, rate: period.ratePercent! });
    cursor = to;
    if (end) currentDate = end;
  }
  if (cursor < days) return null;
  const interval = row.includeCapitalization
    ? { daily: 1, monthly: 365 / 12, quarterly: 365 / 4, annually: 365 }[
        row.capitalizationFrequency
      ]
    : Infinity;
  let balance = 1,
    accrued = 0,
    nextPayment = interval;
  for (const segment of segments) {
    let from = segment.from;
    while (from < segment.to - 1e-9) {
      const to = Math.min(segment.to, nextPayment);
      accrued += (((balance * segment.rate) / 100) * (to - from)) / 365;
      if (to >= nextPayment - 1e-9) {
        balance += accrued;
        accrued = 0;
        nextPayment += interval;
      }
      from = to;
    }
  }
  const result = (balance + accrued - 1) * 100;
  return Number.isFinite(result) ? result : null;
}

// A simulation starts today, never at the date saved in an old product revision.
export function currentOpeningDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function introductoryHorizon(
  row: ProductRateRow,
  isDeposit: boolean,
  openingDate: string,
  rules: Pick<ProductAccrualRules, "start">
): { days: number; label: string; from: string; through: string } | null {
  row = calendarPaymentRow(row, isDeposit);
  rules = row.accrualRules ?? rules;
  const mode = row.durationMode ?? (row.rateMode === "periods" ? "periods" : "all");
  const periods = row.periods ?? [];
  const following = periods.at(-1);
  if (
    isDeposit ||
    mode !== "periods" ||
    periods.length < 2 ||
    following?.unit !== "remainder" ||
    (following.rateSource !== "base" && !following.bankCanChange)
  )
    return null;
  const opening = parseOpeningDate(openingDate);
  if (!opening) return null;
  let end = opening;
  for (const period of periods.slice(0, -1)) {
    const next = periodEnd(end, period);
    if (!next || next <= end) return null;
    end = next;
  }
  const days = (end.getTime() - opening.getTime()) / DAY - (rules.start === "next_day" ? 1 : 0);
  if (days < 0 || days > 36500) return null;
  const first = periods[0]!;
  const n = first.duration!;
  const units =
    first.unit === "calendar_months"
      ? pluralNumber(n, ["календарный месяц", "календарных месяца", "календарных месяцев"])
      : first.unit === "months"
        ? pluralNumber(n, ["месяц", "месяца", "месяцев"])
        : pluralNumber(n, ["день", "дня", "дней"]);
  const label =
    first.unit === "calendar_months" && !first.countStartMonth
      ? `Остаток месяца + ${n} ${units}`
      : `${n === 1 ? "Первый" : "Первые"} ${n === 1 ? "" : `${n} `}${units}`;
  const from = new Date(opening.getTime() + (rules.start === "next_day" ? DAY : 0));
  return {
    days,
    label,
    from: from.toISOString().slice(0, 10),
    through: new Date(end.getTime() - DAY).toISOString().slice(0, 10)
  };
}
export function calculationHorizon(
  row: ProductRateRow,
  isDeposit: boolean,
  openingDate: string,
  rules: Pick<ProductAccrualRules, "start">,
  fallbackFrequency?: ProductInterestPayment["frequency"]
): { days: number; label: string; from: string; through: string; isIntroductory: boolean } | null {
  row = calendarPaymentRow(row, isDeposit, fallbackFrequency);
  const intro = introductoryHorizon(row, isDeposit, openingDate, rules);
  if (intro) return { ...intro, isIntroductory: true };
  const mode = row.durationMode ?? (row.rateMode === "periods" ? "periods" : "all");
  if (
    isDeposit ||
    (mode !== "all" && mode !== "cbr") ||
    (row.interestPayment?.frequency ?? fallbackFrequency) !== "calendar_monthly"
  ) return null;
  const opening = parseOpeningDate(openingDate);
  if (!opening) return null;
  rules = row.accrualRules ?? rules;
  const from = new Date(opening.getTime() + (rules.start === "next_day" ? DAY : 0));
  const end = new Date(Date.UTC(opening.getUTCFullYear(), opening.getUTCMonth() + 1, 1));
  return {
    days: Math.max(0, (end.getTime() - from.getTime()) / DAY),
    label: "1 календарный месяц",
    from: from.toISOString().slice(0, 10),
    through: new Date(end.getTime() - DAY).toISOString().slice(0, 10),
    isIntroductory: false
  };
}

export function rateCanChange(row: ProductRateRow, isDeposit: boolean): boolean {
  const mode = row.durationMode ?? (row.rateMode === "periods" ? "periods" : "all");
  if (mode === "cbr") return true;
  if (mode !== "periods") return !(row.rateFixed ?? isDeposit);
  return (row.periods ?? []).some(
    (p) => p.bankCanChange || (!isDeposit && p.rateSource === "base")
  );
}
export function calculationRateCanChange(row: ProductRateRow, isDeposit: boolean): boolean {
  const mode = row.durationMode ?? (row.rateMode === "periods" ? "periods" : "all");
  if (mode === "cbr") return true;
  if (mode !== "periods") return rateCanChange(row, isDeposit);
  const periods = row.periods ?? [];
  const following = periods.at(-1);
  const intro =
    !isDeposit &&
    following?.unit === "remainder" &&
    (following.rateSource === "base" || following.bankCanChange);
  return (intro ? periods.slice(0, -1) : periods).some((p) => p.bankCanChange);
}

export function pluralRu(n: number, forms: [string, string, string]): string {
  const abs = Math.abs(Math.round(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  return mod100 >= 11 && mod100 <= 19
    ? forms[2]
    : mod10 === 1
      ? forms[0]
      : mod10 >= 2 && mod10 <= 4
        ? forms[1]
        : forms[2];
}

export function formatPeriodDurationText(
  duration: number | null,
  unit: ProductRatePeriod["unit"],
  index = 0
): string {
  if (unit === "remainder") return "Далее";
  const num = duration ?? "—";
  if (duration === null || !Number.isFinite(duration)) {
    if (unit === "days") return "— дней";
    if (unit === "months") {
      return index === 0 ? "— месяцев с даты открытия" : "— месяцев с начала периода";
    }
    return "— календарных месяцев";
  }
  if (unit === "days") {
    return `${num} ${pluralRu(duration, ["день", "дня", "дней"])}`;
  }
  if (unit === "months") {
    const monthSuffix = index === 0 ? "с даты открытия" : "с начала периода";
    return `${num} ${pluralRu(duration, ["месяц", "месяца", "месяцев"])} ${monthSuffix}`;
  }
  return `${num} ${pluralRu(duration, [
    "календарный месяц",
    "календарных месяца",
    "календарных месяцев"
  ])}`;
}

export function pluralNumber(n: number, forms: [string, string, string]): string {
  return pluralRu(n, forms);
}

export function calculationDayLabel(days: number): string {
  return `${days} ${pluralRu(days, ["день", "дня", "дней"])}`;
}
