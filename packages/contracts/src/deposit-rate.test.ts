import { describe, expect, it } from "vitest";
import { calculateEffectiveDepositRate as calculate, effectiveDepositRateDecimal, readDepositTerms, depositTermsError } from "./deposit-rate.js";

const basic = { capitalizationAvailable: false, interestPaymentFrequency: "at_maturity", nominalRate: 12 };
describe("indicative Actual/365 deposit income", () => {
  it.each([30, 61, 91, 181, 365, 366, 548, 1095])("uses the selected %i days, not rounded calendar months", termDays => {
    expect(calculate({ ...basic, termDays })).toBeCloseTo(12 * termDays / 365, 8);
  });
  it("defaults to an annual horizon", () => expect(effectiveDepositRateDecimal(basic)).toBe("12.0000"));
  it.each(["at_maturity", "upfront"])("does not invent monthly capitalization for %s", interestPaymentFrequency => {
    expect(calculate({ ...basic, capitalizationAvailable: true, interestPaymentFrequency, termDays: 365 })).toBeCloseTo(12);
  });
  it.each([["monthly", 12], ["quarterly", 4], ["annually", 1]] as const)("capitalizes completed %s periods", (interestPaymentFrequency, periods) => {
    expect(calculate({ ...basic, capitalizationAvailable: true, interestPaymentFrequency, termDays: 365 })).toBeCloseTo(((1 + .12 / periods) ** periods - 1) * 100, 8);
  });
  it("accrues a partial annual period without reinvesting it", () => {
    expect(calculate({ ...basic, capitalizationAvailable: true, interestPaymentFrequency: "annually", termDays: 548 })).toBeCloseTo((1.12 * (1 + .12 * 183 / 365) - 1) * 100, 8);
  });
  it("honours a custom capitalization interval", () => {
    expect(calculate({ ...basic, capitalizationAvailable: true, capitalizationInterval: 30, termDays: 65 })).toBeCloseTo(((1 + .12 * 30 / 365) ** 2 * (1 + .12 * 5 / 365) - 1) * 100, 8);
  });
  it.each([0, -1, NaN, Infinity])("rejects unusable term %s", termDays => expect(calculate({ ...basic, termDays })).toBeNull());
  it("rejects unusable rate", () => expect(calculate({ ...basic, nominalRate: "no-rate" })).toBeNull());
  it("calculates sequential rates for the requested part of the term", () => {
    const terms = readDepositTerms({ rateModel: "stepped", periods: [{ fromDay: 1, toDay: 30, rate: 20 }, { fromDay: 31, toDay: 90, rate: 10 }] });
    expect(depositTermsError(terms, 90)).toBeNull();
    expect(calculate({ ...basic, terms, termDays: 60 })).toBeCloseTo((30 * 20 + 30 * 10) / 365, 8);
    expect(calculate({ ...basic, terms, termDays: 91 })).toBeNull();
    expect(calculate({ ...basic, terms, termDays: 60, capitalizationAvailable: true })).toBeNull();
  });
  it("does not promise income without future rates, dates or monthly balances", () => {
    for (const raw of [{ manualCalculation: true }, { rateModel: "indexed", indexFormula: "Key + 1%", indexReview: "Next day" }, { balanceBasis: "minimum_monthly" }, { balanceBasis: "unknown" }, { calendarTerm: "6 months" }]) {
      expect(calculate({ ...basic, terms: readDepositTerms(raw) })).toBeNull();
    }
  });
  it("keeps ordinary legacy products calculable when no manual override exists", () => {
    expect(readDepositTerms({}).manualCalculation).toBe(false);
    expect(calculate({ ...basic, terms: readDepositTerms({}), termDays: 365 })).toBe(12);
  });
  it("continues with the explicit post-promo rate on an open-ended account", () => {
    const terms = readDepositTerms({ rateModel: "stepped", balanceBasis: "daily", followingRate: "8", periods: [{ fromDay: 1, toDay: 90, rate: 15 }] });
    expect(depositTermsError(terms, 36500)).toBeNull();
    expect(calculate({ ...basic, terms, termDays: 120 })).toBeCloseTo((90 * 15 + 30 * 8) / 365, 8);
  });
  it("validates dates, gaps and rate schedule coverage", () => {
    expect(depositTermsError(readDepositTerms({ validFrom: "2026-02-30" }))).not.toBeNull();
    expect(depositTermsError(readDepositTerms({ validFrom: "2026-03-01", validTo: "2026-01-01" }))).not.toBeNull();
    expect(depositTermsError(readDepositTerms({ rateModel: "stepped", periods: [{ fromDay: 2, toDay: 90, rate: 15 }] }))).not.toBeNull();
    expect(depositTermsError(readDepositTerms({ rateModel: "stepped", periods: [{ fromDay: 1, toDay: 30, rate: 15 }] }), 90)).not.toBeNull();
  });
});
