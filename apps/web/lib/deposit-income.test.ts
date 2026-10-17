import { describe, expect, it } from "vitest";

import { calculateNominalIncome, nominalIncomeIsApproximate } from "./deposit-income";

describe("calculateNominalIncome", () => {
  it("uses quarterly capitalization instead of monthly", () => {
    expect(
      calculateNominalIncome({
        amount: 100_000,
        nominalRate: 12,
        termDays: 365,
        includeCapitalization: true,
        interestPaymentFrequency: "quarterly"
      })
    ).toBe(12551);
  });
  it("ignores stale stored yield and calculates for the requested term", () => {
    expect(
      calculateNominalIncome({
        amount: 100_000,
        nominalRate: 15,
        termDays: 30,
        effectiveRate: 56.3944
      })
    ).toBe(1233);
  });
  it("calculates simple nominal income for the selected amount and term", () => {
    expect(calculateNominalIncome({ amount: 500_000, nominalRate: 16.53, termDays: 365 })).toBe(
      82_650
    );
  });

  it("rounds the displayed result to whole rubles", () => {
    expect(calculateNominalIncome({ amount: 50_000, nominalRate: 13.6, termDays: 120 })).toBe(
      2_236
    );
  });

  it("returns zero for an unusable calculation input", () => {
    expect(calculateNominalIncome({ amount: 0, nominalRate: 13, termDays: 365 })).toBe(0);
    expect(calculateNominalIncome({ amount: 100_000, nominalRate: -1, termDays: 365 })).toBe(0);
  });
});

describe("income approximation labels", () => {
  it("keeps ordinary fixed deposits exact and marks savings and assumed capitalization calendars", () => {
    expect(nominalIncomeIsApproximate({ productType: "deposit" })).toBe(false);
    expect(nominalIncomeIsApproximate({ productType: "savings_account" })).toBe(true);
    expect(
      nominalIncomeIsApproximate({
        productType: "deposit",
        includeCapitalization: true,
        interestPaymentFrequency: "monthly"
      })
    ).toBe(true);
    expect(
      nominalIncomeIsApproximate({
        productType: "deposit",
        includeCapitalization: true,
        capitalizationInterval: 30,
        interestPaymentFrequency: "monthly"
      })
    ).toBe(false);
  });
});
