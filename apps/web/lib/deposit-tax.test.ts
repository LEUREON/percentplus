import { describe, expect, it } from "vitest";

import { calculateDepositTaxEstimate } from "./deposit-tax";

describe("calculateDepositTaxEstimate", () => {
  it("does not tax income under the known tax-free limit", () => {
    expect(
      calculateDepositTaxEstimate({ currencyCode: "RUB", interestIncome: 85_000, nominalRate: 17 })
    ).toMatchObject({ isExempt: true, tax: 0 });
  });

  it("taxes only the interest above the tax-free limit", () => {
    expect(
      calculateDepositTaxEstimate({ currencyCode: "RUB", interestIncome: 250_000, nominalRate: 17 })
    ).toMatchObject({ isExempt: false, tax: 5_200, taxableInterest: 40_000 });
  });

  it("uses the 15 percent rate for interest above 2.4 million rubles", () => {
    expect(
      calculateDepositTaxEstimate({ currencyCode: "RUB", interestIncome: 2_500_000, nominalRate: 17 })
    ).toMatchObject({ isExempt: false, tax: 299_700 });
  });

  it("does not tax a ruble deposit with a rate up to one percent", () => {
    expect(
      calculateDepositTaxEstimate({ currencyCode: "RUB", interestIncome: 300_000, nominalRate: 1 })
    ).toMatchObject({ isExempt: true, reason: "low_ruble_rate", tax: 0 });
  });

  it("does not estimate tax for foreign currency without a ruble conversion", () => {
    expect(
      calculateDepositTaxEstimate({ currencyCode: "USD", interestIncome: 3_000, nominalRate: 4 })
    ).toMatchObject({ isAvailable: false, reason: "currency_conversion_required" });
  });
});
