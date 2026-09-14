import { describe, expect, it } from "vitest";
import {
  decimal,
  mergeEditorialDetails,
  rateBandsError,
  rateBounds,
  validHttpUrl
} from "./catalog-editor";

const band = (changes = {}) => ({
  amountFrom: "10 000,50",
  amountTo: "",
  termFromDays: "91",
  termToDays: "91",
  nominalRate: "14,5",
  rateKind: "base",
  conditionGroup: "",
  ...changes
});

describe("deposit editor", () => {
  it("normalizes Russian amounts and accepts a zero interest rate", () => {
    expect(decimal(" 1\u00a0000,50 ")).toBe("1000.50");
    expect(rateBandsError([band()])).toBeNull();
    expect(rateBandsError([band({ nominalRate: "0" })])).toBeNull();
  });
  it.each([
    { amountFrom: "" },
    { amountFrom: "-1" },
    { amountFrom: "1e6" },
    { amountFrom: "1,001" },
    { amountTo: "2" },
    { nominalRate: "" },
    { nominalRate: "101" },
    { nominalRate: "1,00001" },
    { termFromDays: "" },
    { termFromDays: "1.5" },
    { termToDays: "90" },
    { termToDays: "36501" }
  ])("rejects invalid row before any save: %j", (changes) => {
    expect(rateBandsError([band(changes)])).not.toBeNull();
  });
  it("detects inclusive overlaps but allows different conditions and disjoint ranges", () => {
    expect(rateBandsError([band(), band()])).toContain("пересекаются");
    expect(rateBandsError([band(), band({ conditionGroup: "Премиум" })])).toBeNull();
    expect(rateBandsError([band(), band({ termFromDays: "92", termToDays: "181" })])).toBeNull();
    expect(
      rateBandsError([band({ amountTo: "20000" }), band({ amountFrom: "20000,01" })])
    ).toBeNull();
  });
  it("compares money without floating point precision loss", () => {
    expect(
      rateBandsError([band({ amountFrom: "9999999999999999.99", amountTo: "9999999999999999.98" })])
    ).not.toBeNull();
  });
  it("derives overall limits including unlimited amounts", () => {
    expect(
      rateBounds([
        band({ amountTo: "100000" }),
        band({ amountFrom: "5000", termFromDays: "181", termToDays: "365" })
      ])
    ).toEqual({ minAmount: "5000", maxAmount: "", minTermDays: "91", maxTermDays: "365" });
    expect(rateBounds([band({ amountTo: "20000" })])?.maxAmount).toBe("20000");
    expect(rateBounds([band({ amountFrom: "" })])).toBeNull();
    expect(rateBounds([])).toBeNull();
  });
  it("preserves unedited JSON extensions and nested opening metadata", () => {
    expect(
      mergeEditorialDetails(
        {
          audience: "premium",
          opening: { channels: ["online", "branch"], unknown: true },
          presentation: { badge: "custom" }
        },
        { opening: { note: "Updated" }, presentation: { categoryLabel: "Вклад" } }
      )
    ).toEqual({
      audience: "premium",
      opening: { channels: ["online", "branch"], unknown: true, note: "Updated" },
      presentation: { badge: "custom", categoryLabel: "Вклад" }
    });
  });
  it("requires a real HTTP source URL", () => {
    expect(validHttpUrl("https://")).toBe(false);
    expect(validHttpUrl("javascript:alert(1)")).toBe(false);
    expect(validHttpUrl("https://example.test/deposit")).toBe(true);
  });
});
