import { describe, expect, it } from "vitest";
import type { ProductRatePeriod } from "@bank-scanner/contracts/product-editor";
import {
  emptyProductRateRow,
  productRateAutomaticReturn,
  productRateActualReturn
} from "./product-rate-rows";
import {
  parseOpeningDate,
  periodDatePreview,
  periodDescription,
  ratePeriodErrors
} from "./product-rate-periods";

const period = (patch: Partial<ProductRatePeriod> = {}): ProductRatePeriod => ({
  id: "first",
  unit: "days",
  duration: 60,
  ratePercent: 18,
  countStartMonth: true,
  bankCanChange: false,
  ...patch
});
const rest = period({ id: "rest", unit: "remainder", duration: null, ratePercent: 12 });
const row = () => ({
  ...emptyProductRateRow("row"),
  rateMode: "periods" as const,
  periods: [period(), rest],
  calculationDays: 180,
  termFromDays: 180
});
describe("period rates", () => {
  it("weights the rates by days and truncates at the selected term", () => {
    expect(productRateAutomaticReturn(row(), false)).toBeCloseTo((60 * 18 + 120 * 12) / 365, 10);
    expect(productRateAutomaticReturn({ ...row(), calculationDays: 30 }, false)).toBeCloseTo(
      (30 * 18) / 365,
      10
    );
    expect(productRateAutomaticReturn({ ...row(), calculationDays: 60 }, false)).toBeCloseTo(
      (60 * 18) / 365,
      10
    );
  });
  it("starts each period immediately after the previous one, including the tail", () => {
    expect(periodDatePreview([period({ duration: 2 }), rest], "2026-09-15")).toEqual([
      { id: "first", from: "15.09.2026", through: "16.09.2026" },
      { id: "rest", from: "17.09.2026", through: null }
    ]);
  });
  it("distinguishes calendar months including the opening month from additional full months", () => {
    const first = period({ unit: "calendar_months", duration: 2 });
    expect(periodDatePreview([first, rest], "2026-09-15")[0]?.through).toBe("31.10.2026");
    expect(
      periodDatePreview([{ ...first, countStartMonth: false }, rest], "2026-09-15")[0]?.through
    ).toBe("30.11.2026");
    expect(periodDatePreview([first, rest], "2026-09-01")[0]?.through).toBe("31.10.2026");
    expect(periodDatePreview([{ ...first, duration: 1 }, rest], "2026-09-30")[1]?.from).toBe(
      "01.10.2026"
    );
  });
  it("uses actual anniversary dates and handles leap years and month ends", () => {
    const first = period({ unit: "months", duration: 1 });
    expect(periodDatePreview([first, rest], "2024-01-31")[1]?.from).toBe("29.02.2024");
    expect(periodDatePreview([first, rest], "2025-01-31")[1]?.from).toBe("28.02.2025");
    expect(periodDatePreview([{ ...first, duration: 2 }, rest], "2026-09-15")[1]?.from).toBe(
      "15.11.2026"
    );
    expect(parseOpeningDate("2026-02-30")).toBeNull();
  });
  it("requires a real opening date for months instead of silently assuming 30 days", () => {
    const monthly = { ...row(), periods: [period({ unit: "months", duration: 2 }), rest] };
    expect(productRateAutomaticReturn(monthly, false)).toBeNull();
    expect(
      productRateAutomaticReturn({ ...monthly, openingDate: "2026-09-15" }, false)
    ).toBeCloseTo((61 * 18 + 119 * 12) / 365, 10);
    expect(productRateAutomaticReturn({ ...monthly, openingDate: "2026-02-30" }, false)).toBeNull();
  });
  it("capitalizes on payment boundaries, never merely because the rate changes", () => {
    const changing = {
      ...row(),
      periods: [period({ duration: 10 }), rest],
      includeCapitalization: true,
      capitalizationFrequency: "annually" as const,
      calculationDays: 30
    };
    expect(productRateAutomaticReturn(changing, false)).toBeCloseTo((10 * 18 + 20 * 12) / 365, 10);
    const daily = { ...changing, capitalizationFrequency: "daily" as const };
    expect(productRateAutomaticReturn(daily, false)).toBeCloseTo(
      ((1 + 0.18 / 365) ** 10 * (1 + 0.12 / 365) ** 20 - 1) * 100,
      10
    );
  });
  it("matches the existing single-rate calculator when all periods have the same rate", () => {
    for (const frequency of ["daily", "monthly", "quarterly", "annually"] as const) {
      const single = {
        ...emptyProductRateRow("s"),
        ratePercent: 12,
        calculationDays: 400,
        includeCapitalization: true,
        capitalizationFrequency: frequency
      };
      expect(
        productRateAutomaticReturn(
          {
            ...single,
            rateMode: "periods",
            periods: [period({ duration: 17, ratePercent: 12 }), rest]
          },
          false
        )
      ).toBeCloseTo(productRateAutomaticReturn(single, false)!, 9);
    }
  });
  it("retains manual return overrides and single rate values when changing modes", () => {
    const r = { ...row(), ratePercent: 10, manualReturn: { value: 0, input: "0" } };
    expect(productRateActualReturn(r, false)).toBe(0);
    expect(productRateAutomaticReturn({ ...r, rateMode: "single" }, false)).toBeCloseTo(
      (10 * 180) / 365
    );
    expect(productRateAutomaticReturn({ ...r, periodDescription: "Мой текст" }, false)).toBe(
      productRateAutomaticReturn(r, false)
    );
  });
  it("does not calculate incomplete, zero-length or uncovered schedules; zero rate is valid", () => {
    for (const periods of [
      [],
      [period({ duration: null }), rest],
      [period({ duration: 0 }), rest],
      [period({ ratePercent: null }), rest],
      [rest, period()],
      [period()]
    ]) {
      expect(ratePeriodErrors(periods).length).toBeGreaterThan(0);
      expect(productRateAutomaticReturn({ ...row(), periods }, false)).toBeNull();
    }
    expect(
      productRateAutomaticReturn(
        { ...row(), periods: [period({ ratePercent: 0 }), { ...rest, ratePercent: 0 }] },
        false
      )
    ).toBe(0);
    expect(periodDescription([{ ...rest, bankCanChange: true }])).toContain(
      "Банк может изменить эту ставку"
    );
  });
});
