import { describe, expect, it } from "vitest";
import { parseAnnualTaxFreeLimit, taxPaymentYear } from "./deposit-tax-policy";

const rows = (items: [string, string][]) =>
  items.map(([date, rate]) => `<tr><td>${date}</td><td>${rate}</td></tr>`).join("");
describe("annual tax-free limit", () => {
  it("carries the December rate over the January holiday", () => {
    expect(
      parseAnnualTaxFreeLimit(
        rows([
          ["30.12.2025", "16,00"],
          ["12.01.2026", "15,00"]
        ]),
        2026,
        "2026-01-20"
      )
    ).toBe(160_000);
  });
  it("uses only rates effective on the first of each month", () => {
    expect(
      parseAnnualTaxFreeLimit(
        rows([
          ["30.12.2025", "16,00"],
          ["10.01.2026", "20,00"],
          ["30.01.2026", "15,00"],
          ["02.02.2026", "25,00"]
        ]),
        2026,
        "2026-02-20"
      )
    ).toBe(160_000);
  });
  it("includes a rise once it is effective at the next monthly boundary", () => {
    expect(
      parseAnnualTaxFreeLimit(
        rows([
          ["30.12.2025", "16,00"],
          ["02.02.2026", "25,00"]
        ]),
        2026,
        "2026-03-10"
      )
    ).toBe(250_000);
  });
  it("does not substitute zero when January history is missing", () => {
    expect(parseAnnualTaxFreeLimit(rows([["12.01.2026", "16,00"]]), 2026, "2026-09-30")).toBeNull();
  });
});
describe("interest payment year", () => {
  it("uses the maturity year rather than the opening year", () => {
    expect(taxPaymentYear("2026-12-01", 90, "at_maturity")).toBe(2027);
  });
  it("accepts periodic payments within one year", () => {
    expect(taxPaymentYear("2026-03-01", 180, "monthly")).toBe(2026);
  });
  it("does not apply one annual exemption across multiple payout years", () => {
    expect(taxPaymentYear("2026-09-15", 180, "monthly")).toBeNull();
  });
  it("does not ignore carryover exemptions on long-term maturity deposits", () => {
    expect(taxPaymentYear("2026-01-01", 730, "at_maturity")).toBeNull();
  });
  it("rejects invalid dates and unspecified payment frequencies", () => {
    expect(taxPaymentYear("2026-02-30", 90, "at_maturity")).toBeNull();
    expect(taxPaymentYear("2026-01-01", 90, "custom")).toBeNull();
  });
});
