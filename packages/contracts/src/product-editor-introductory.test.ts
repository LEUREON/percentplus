import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductEditorValues, ProductRateRow } from "./product-editor.js";
import { calendarPaymentRow, normalizeProductEditorValues } from "./product-editor.js";
import { editorCalculation, publicAccrualDefaults as rules } from "./product-editor-public.js";
import {
  currentOpeningDate,
  calculationHorizon,
  introductoryHorizon,
  calculationRateCanChange,
  rateCanChange
} from "./product-editor-periods.js";
const row = (): ProductRateRow => ({
  id: "intro",
  termMode: "exact",
  termFromDays: null,
  termToDays: null,
  amountFrom: null,
  amountTo: null,
  ratePercent: 18,
  calculationDays: 180,
  durationMode: "periods",
  rateKind: "new_customer",
  customTitle: "",
  titles: {},
  descriptions: {},
  includeCapitalization: false,
  capitalizationFrequency: "monthly",
  manualReturn: null,
  openingDate: "2026-09-15",
  periods: [
    {
      id: "first",
      unit: "calendar_months",
      duration: 2,
      ratePercent: 18,
      countStartMonth: true,
      bankCanChange: true
    },
    {
      id: "tail",
      unit: "remainder",
      duration: null,
      ratePercent: null,
      countStartMonth: true,
      bankCanChange: true,
      rateSource: "base"
    }
  ]
});
const values = (r: ProductRateRow, isDeposit = false) =>
  ({
    productType: isDeposit ? "deposit" : "savings_account",
    rates: [r],
    accrualRules: rules
  }) as ProductEditorValues;
afterEach(() => vi.useRealTimers());
describe("welcome period and rate stability", () => {
  it("calculates a base calendar schedule from today through the end of the month", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-09T10:00:00Z"));
    const r = { ...row(), durationMode: "all" as const, periods: [], ratePercent: 11.75 };
    const v = values(r);
    v.interestPayment = {
      frequency: "calendar_monthly", frequencyDescription: "", destination: "capitalize",
      destinationDescription: ""
    };
    expect(calculationHorizon(r, false, currentOpeningDate(), rules, "calendar_monthly"))
      .toMatchObject({ days: 23, label: "1 календарный месяц", from: "2026-10-09",
        through: "2026-10-31", isIntroductory: false });
    expect(editorCalculation(v, r, 30).days).toBe(23);
    expect(editorCalculation(v, r, 30).value).toBeCloseTo(11.75 * 23 / 365, 9);
    r.accrualRules = { ...rules, start: "next_day" };
    expect(editorCalculation(v, r, 30).days).toBe(22);
    expect(editorCalculation(v, r, 30).value).toBeCloseTo(11.75 * 22 / 365, 9);
    r.accrualRules.start = "opening";
    expect(editorCalculation(v, r, 30, "2024-02-01").days).toBe(29);
    expect(editorCalculation(v, r, 30, "2026-02-01").days).toBe(28);
    expect(editorCalculation(v, r, 30, "2026-10-31").days).toBe(1);
    r.accrualRules.start = "next_day";
    expect(editorCalculation(v, r, 30, "2026-10-31")).toMatchObject({ days: 0, value: 0 });
    expect(calculationHorizon(r, true, "2026-10-09", rules, "calendar_monthly")).toBeNull();
    v.interestPayment.frequency = "monthly";
    expect(editorCalculation(v, r, 30).days).toBe(30);
  });
  it("resolves calendar payment into calendar rate periods and calculates from today's date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-09T10:00:00Z"));
    const r = row();
    r.periods![0]!.unit = "months";
    r.interestPayment = { frequency: "calendar_monthly", frequencyDescription: "" };
    const v = values(r);
    const normalized = normalizeProductEditorValues(v);
    expect(normalized.rates[0]!.periods![0]!.unit).toBe("calendar_months");
    expect(r.periods![0]!.unit).toBe("months");
    expect(introductoryHorizon(r, false, currentOpeningDate(), rules)).toMatchObject({
      label: "Первые 2 календарных месяца",
      days: 53,
      from: "2026-10-09",
      through: "2026-11-30"
    });
    const calc = editorCalculation(v, r, 180);
    expect(calc.days).toBe(53);
    expect(calc.value).toBeCloseTo((18 * 53) / 365, 9);
    vi.setSystemTime(new Date("2026-10-10T10:00:00Z"));
    expect(editorCalculation(v, r, 180).days).toBe(52);
    r.accrualRules = { ...rules, start: "next_day" };
    expect(editorCalculation(v, r, 180).days).toBe(51);
    r.periods![0]!.countStartMonth = false;
    expect(editorCalculation(v, r, 180).days).toBe(82);
    expect(calendarPaymentRow(r, true).periods![0]!.unit).toBe("months");
    r.interestPayment.frequency = "monthly";
    expect(calendarPaymentRow(r, false).periods![0]!.unit).toBe("months");
  });
  it("inherits a common calendar schedule while respecting a row's ordinary schedule", () => {
    const r = row();
    r.periods![0]!.unit = "months";
    const v = values(r);
    v.interestPayment = {
      frequency: "calendar_monthly", frequencyDescription: "", destination: "capitalize",
      destinationDescription: ""
    };
    expect(editorCalculation(v, r, 180, "2026-10-09").days).toBe(53);
    r.interestPayment = { frequency: "monthly", frequencyDescription: "" };
    expect(editorCalculation(v, r, 180, "2026-10-09").days).toBe(61);
  });
  it("keeps a two-calendar-month schedule while applying each variant's accrual rules", () => {
    const daily = row();
    daily.accrualRules = { ...rules, balance: "daily" };
    const minimum = {
      ...row(),
      id: "minimum",
      accrualRules: {
        ...rules,
        balance: "minimum_monthly" as const,
        openingMonth: "full_only" as const
      }
    };
    const v = values(daily);
    v.rates.push(minimum);
    v.accrualRules = { ...rules, balance: "minimum_monthly", openingMonth: "full_only" };
    const a = editorCalculation(v, daily, 180, "2026-09-15");
    const b = editorCalculation(v, minimum, 180, "2026-09-15");
    // September 15–30 inclusive, then all 31 days of October.
    expect(a.days).toBe(47);
    expect(b.days).toBe(47);
    expect(a.value).toBeCloseTo((47 * 18) / 365, 9);
    expect(b.value).toBeCloseTo((31 * 18) / 365, 9);
    expect(daily.periods).toEqual(minimum.periods);
    minimum.accrualRules.start = "next_day";
    expect(introductoryHorizon(minimum, false, "2026-09-15", rules)?.days).toBe(46);
  });
  it("uses today's Moscow date, including the local midnight boundary", () => {
    expect(currentOpeningDate(new Date("2026-09-30T20:59:59Z"))).toBe("2026-09-30");
    expect(currentOpeningDate(new Date("2026-09-30T21:00:00Z"))).toBe("2026-10-01");
  });
  it.each([
    ["2026-09-30", 32],
    ["2024-01-31", 30],
    ["2024-02-29", 32],
    ["2026-01-01", 59]
  ])("only calculates the two opening calendar months from %s", (date, days) => {
    const r = row();
    const calc = editorCalculation(values(r), r, 180, date as string);
    expect(calc.days).toBe(days);
    expect(calc.value).toBeCloseTo((18 * Number(days)) / 365, 9);
    // A base row is unnecessary: its future return is intentionally excluded.
    expect(calc.error).toBe("");
    expect(editorCalculation(values(r), r, 1000, date as string)).toEqual(calc);
  });
  it("resolves today's date even if an old date is stored, and refreshes after midnight", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-30T10:00:00Z"));
    const r = row();
    expect(editorCalculation(values(r), r, 180).days).toBe(32);
    vi.setSystemTime(new Date("2026-10-01T10:00:00Z"));
    expect(editorCalculation(values(r), r, 180).days).toBe(61);
  });
  it("respects an extra opening month and next-day accrual without crossing into the base rate", () => {
    const r = row();
    r.periods![0]!.countStartMonth = false;
    expect(introductoryHorizon(r, false, "2026-09-30", rules)?.days).toBe(62);
    const v = values(r);
    v.accrualRules = { ...rules, start: "next_day" };
    const calc = editorCalculation(v, r, 180, "2026-09-30");
    expect(calc.days).toBe(61);
    expect(calc.value).toBeCloseTo((61 * 18) / 365, 9);
  });
  it("does not forecast the base rate when next-day accrual leaves zero promotional days", () => {
    const r = row();
    r.periods![0]!.duration = 1;
    const v = values(r);
    v.accrualRules = { ...rules, start: "next_day" };
    expect(editorCalculation(v, r, 180, "2026-09-30")).toMatchObject({
      value: 0,
      days: 0,
      error: ""
    });
  });
  it("separates a fixed welcome rate from a variable following rate", () => {
    const r = row();
    expect(calculationRateCanChange(r, false)).toBe(true);
    r.periods![0]!.bankCanChange = false;
    expect(calculationRateCanChange(r, false)).toBe(false);
    expect(rateCanChange(r, false)).toBe(true);
    const single = { ...r, durationMode: "all" as const };
    expect(rateCanChange(single, false)).toBe(true);
    expect(rateCanChange({ ...single, rateFixed: true }, false)).toBe(false);
    expect(rateCanChange(single, true)).toBe(false);
    expect(rateCanChange({ ...single, rateFixed: false }, true)).toBe(true);
  });
  it("preserves full stepped-deposit calculations and explicitly fixed account continuation", () => {
    const r = row();
    r.termFromDays = 180;
    r.periods![1] = {
      ...r.periods![1]!,
      rateSource: "fixed",
      ratePercent: 10,
      bankCanChange: false
    };
    expect(editorCalculation(values(r, true), r, 180, "2026-09-30").value).toBeCloseTo(
      (32 * 18 + 148 * 10) / 365,
      9
    );
    expect(editorCalculation(values(r), r, 180, "2026-09-30").days).toBe(180);
  });
  it("does not reuse a manual six-month yield for a shorter welcome period or another date", () => {
    const r = row();
    r.manualReturn = { value: 7, input: "7" };
    expect(editorCalculation(values(r), r, 180, "2026-09-30").value).toBeNull();
    r.calculationDays = 32;
    r.openingDate = "2026-09-30";
    expect(editorCalculation(values(r), r, 180, "2026-09-30").value).toBe(7);
    expect(editorCalculation(values(r), r, 180, "2026-10-01").value).toBeNull();
  });
});
