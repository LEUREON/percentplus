import { describe, expect, it } from "vitest";

import { calculateDepositTaxEstimate, DEPOSIT_TAX_FREE_LIMIT_2025 } from "./deposit-tax";

describe("calculateDepositTaxEstimate", () => {
  it("does not tax income under the known tax-free limit", () => {
    expect(
      calculateDepositTaxEstimate({
        taxFreeLimit: DEPOSIT_TAX_FREE_LIMIT_2025,
        currencyCode: "RUB",
        interestIncome: 85_000,
        nominalRate: 17
      })
    ).toMatchObject({ isExempt: true, tax: 0 });
  });

  it("taxes only the interest above the tax-free limit", () => {
    expect(
      calculateDepositTaxEstimate({
        taxFreeLimit: DEPOSIT_TAX_FREE_LIMIT_2025,
        currencyCode: "RUB",
        interestIncome: 250_000,
        nominalRate: 17
      })
    ).toMatchObject({ isExempt: false, tax: 5_200, taxableInterest: 40_000 });
  });

  it("applies the 2.4 million threshold to the taxable base after the exemption", () => {
    expect(
      calculateDepositTaxEstimate({
        taxFreeLimit: DEPOSIT_TAX_FREE_LIMIT_2025,
        currencyCode: "RUB",
        interestIncome: 2_500_000,
        nominalRate: 17
      })
    ).toMatchObject({ isExempt: false, tax: 297_700 });
  });

  it("does not tax a ruble deposit with a rate up to one percent", () => {
    expect(
      calculateDepositTaxEstimate({
        taxFreeLimit: DEPOSIT_TAX_FREE_LIMIT_2025,
        currencyCode: "RUB",
        interestIncome: 300_000,
        nominalRate: 1
      })
    ).toMatchObject({ isExempt: true, reason: "low_ruble_rate", tax: 0 });
  });

  it("does not estimate tax for foreign currency without a ruble conversion", () => {
    expect(
      calculateDepositTaxEstimate({
        taxFreeLimit: DEPOSIT_TAX_FREE_LIMIT_2025,
        currencyCode: "USD",
        interestIncome: 3_000,
        nominalRate: 4
      })
    ).toMatchObject({ isAvailable: false, reason: "currency_conversion_required" });
  });
  it("taxes the excess taxable base at 15 percent", () => {
    expect(
      calculateDepositTaxEstimate({
        currencyCode: "RUB",
        interestIncome: 2_710_000,
        nominalRate: 12,
        taxFreeLimit: 210_000
      })
    ).toMatchObject({ tax: 327_000 });
  });
  it("uses the supplied annual exemption instead of a previous year's limit", () => {
    expect(
      calculateDepositTaxEstimate({
        currencyCode: "RUB",
        interestIncome: 250_000,
        nominalRate: 12,
        taxFreeLimit: 160_000
      })
    ).toMatchObject({ tax: 11_700 });
  });
});
