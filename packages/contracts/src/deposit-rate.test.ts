import { describe, expect, it } from "vitest";

import { calculateEffectiveDepositRate, effectiveDepositRateDecimal } from "./deposit-rate.js";

describe("deposit effective rate", () => {
  it("calculates annual yield for monthly capitalization", () => {
    expect(
      calculateEffectiveDepositRate({
        capitalizationAvailable: true,
        interestPaymentFrequency: "monthly",
        nominalRate: "16.53"
      })
    ).toBeCloseTo(17.8417, 4);
  });

  it("keeps the nominal rate when interest is not capitalized", () => {
    expect(
      effectiveDepositRateDecimal({
        capitalizationAvailable: false,
        interestPaymentFrequency: "monthly",
        nominalRate: "16.53"
      })
    ).toBe("16.5300");
  });

  it("calculates the yield for the displayed short deposit term", () => {
    expect(
      calculateEffectiveDepositRate({
        capitalizationAvailable: false,
        interestPaymentFrequency: "at_maturity",
        nominalRate: "12.8",
        termDays: 61
      })
    ).toBeCloseTo(2.1333, 4);
  });

  it("keeps a 12-month yield equal to the nominal rate across the day range", () => {
    for (const termDays of [365, 366, 367]) {
      expect(
        calculateEffectiveDepositRate({
          capitalizationAvailable: false,
          interestPaymentFrequency: "at_maturity",
          nominalRate: "12.9",
          termDays
        })
      ).toBeCloseTo(12.9, 8);
    }
  });

  it.each([
    [91, 13.4, 3.35],
    [181, 13.3, 6.65],
    [548, 11.25, 16.875],
    [731, 11.5, 23]
  ])("calculates the period yield for a %i-day tariff", (termDays, nominalRate, expected) => {
    expect(
      calculateEffectiveDepositRate({
        capitalizationAvailable: false,
        interestPaymentFrequency: "at_maturity",
        nominalRate,
        termDays
      })
    ).toBeCloseTo(expected, 8);
  });

  it("calculates the yield for the displayed multi-year deposit term", () => {
    expect(
      calculateEffectiveDepositRate({
        capitalizationAvailable: false,
        interestPaymentFrequency: "at_maturity",
        nominalRate: "17",
        termDays: 1095
      })
    ).toBeCloseTo(51, 4);
  });

  it("calculates monthly capitalization for the displayed deposit term", () => {
    expect(
      calculateEffectiveDepositRate({
        capitalizationAvailable: true,
        interestPaymentFrequency: "monthly",
        nominalRate: "12",
        termDays: 181
      })
    ).toBeCloseTo(6.152, 4);
  });

  it("uses simple yield when interest is paid only at maturity", () => {
    expect(
      calculateEffectiveDepositRate({
        capitalizationAvailable: true,
        interestPaymentFrequency: "at_maturity",
        nominalRate: "12.9",
        termDays: 367
      })
    ).toBeCloseTo(12.9, 8);
  });

  it("capitalizes completed annual periods and accrues the remaining months simply", () => {
    expect(
      calculateEffectiveDepositRate({
        capitalizationAvailable: true,
        interestPaymentFrequency: "annually",
        nominalRate: "12",
        termDays: 548
      })
    ).toBeCloseTo(18.72, 4);
  });

  it("returns null for an unusable rate", () => {
    expect(
      calculateEffectiveDepositRate({
        capitalizationAvailable: true,
        interestPaymentFrequency: "monthly",
        nominalRate: "not-a-rate"
      })
    ).toBeNull();
  });
});
