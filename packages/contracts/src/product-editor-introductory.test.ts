import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductEditorValues, ProductRateRow } from "./product-editor.js";
import { editorCalculation, publicAccrualDefaults as rules } from "./product-editor-public.js";
import {
  currentOpeningDate,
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
