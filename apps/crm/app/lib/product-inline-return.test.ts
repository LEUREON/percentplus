import { describe, expect, it } from "vitest";
import { inlineReturn } from "./product-inline-return";
import { emptyProductRateRow, productRateActualReturn } from "./product-rate-rows";
import { defaultPeriods } from "./product-rate-variants";
const base = { ...emptyProductRateRow("b"), ratePercent: 14, termFromDays: 180, termEnabled: true };
describe("inline rate yield", () => {
  it("uses the term of each displayed band without asking for a simulation amount", () => {
    const result = inlineReturn({ ...base, amountFrom: 100000, amountEnabled: true }, [base], true);
    expect(result.fixedDays).toBe(180);
    expect(productRateActualReturn(result.row, false)).toBeCloseTo((14 * 180) / 365);
    const next = { ...base, termFromDays: 90, ratePercent: 12 };
    expect(productRateActualReturn(inlineReturn(next, [base, next], true).row, false)).toBeCloseTo(
      (12 * 90) / 365
    );
  });
  it("ignores disabled term bounds and uses an explicit duration for accounts", () => {
    expect(
      inlineReturn({ ...base, termEnabled: false, calculationDays: 60 }, [base], true).row
        .calculationDays
    ).toBe(60);
    expect(inlineReturn(base, [base], false).fixedDays).toBeNull();
  });
  it("inherits the common term and updates the linked baseline", () => {
    const row = {
      ...emptyProductRateRow("s"),
      rateKind: "new_customer" as const,
      boundsMode: "inherit" as const,
      durationMode: "intro" as const,
      ratePercent: 18
    };
    const promo = {
      ...row,
      periods: defaultPeriods(row).map((p, i) =>
        i === 0 ? { ...p, duration: 60, unit: "days" as const } : p
      )
    };
    expect(productRateActualReturn(inlineReturn(promo, [base], true).row, false)).toBeCloseTo(
      (60 * 18 + 120 * 14) / 365
    );
    expect(
      productRateActualReturn(inlineReturn(promo, [{ ...base, ratePercent: 10 }], true).row, false)
    ).toBeCloseTo((60 * 18 + 120 * 10) / 365);
    const ambiguous = inlineReturn(promo, [base, { ...base, id: "b2", ratePercent: 10 }], true);
    expect(productRateActualReturn(ambiguous.row, false)).toBeNull();
    expect(ambiguous.reason).toBeTruthy();
    expect(
      productRateActualReturn(
        inlineReturn({ ...promo, manualReturn: { value: 7, input: "7" } }, [base], true).row,
        false
      )
    ).toBe(7);
  });
});
