import { describe, expect, it } from "vitest";
import { emptyProductRateRow, productRateAutomaticReturn } from "./product-rate-rows";
import {
  chooseTier,
  defaultPeriods,
  dimensions,
  newSpecialRate,
  resolveVariant,
  rowTier,
  switchDuration,
  variantSummary
} from "./product-rate-variants";
const base = { ...emptyProductRateRow("base"), ratePercent: 12 };
const promo = () => {
  const row = { ...newSpecialRate("promo"), ratePercent: 18, calculationDays: 180 };
  return {
    ...row,
    ...switchDuration(row, "intro"),
    periods: defaultPeriods(row).map((p, i) =>
      i === 0 ? { ...p, unit: "days" as const, duration: 60 } : p
    )
  };
};
describe("base and special rates", () => {
  it("uses the current linked base rate without copying it into the promotion", () => {
    const row = promo();
    expect(productRateAutomaticReturn(resolveVariant(row, [base]).row, false)).toBeCloseTo(
      (60 * 18 + 120 * 12) / 365,
      9
    );
    const updated = { ...base, ratePercent: 10 };
    expect(productRateAutomaticReturn(resolveVariant(row, [updated]).row, false)).toBeCloseTo(
      (60 * 18 + 120 * 10) / 365,
      9
    );
    expect(row.periods[1]?.ratePercent).toBeNull();
    expect(variantSummary(row, [updated])).toContain("сейчас 10%");
    expect(productRateAutomaticReturn(row, false)).toBeNull();
  });
  it("preserves historical snapshots when the current base changes", () => {
    const history = structuredClone({ base, promo: promo() });
    const current = { ...base, ratePercent: 8 };
    expect(resolveVariant(history.promo, [history.base]).row.periods?.[1]?.ratePercent).toBe(12);
    expect(resolveVariant(history.promo, [current]).row.periods?.[1]?.ratePercent).toBe(8);
  });
  it("keeps a separately specified following rate independent of the base", () => {
    const row = promo();
    row.periods[1] = { ...row.periods[1]!, rateSource: "fixed", ratePercent: 9 };
    expect(resolveVariant(row, [{ ...base, ratePercent: 1 }]).row.periods?.[1]?.ratePercent).toBe(
      9
    );
  });
  it("matches amount, total term and opening channel and refuses overlapping bands", () => {
    const lower = {
      ...base,
      amountEnabled: true,
      termEnabled: true,
      channelEnabled: true,
      amountFrom: 10000,
      amountTo: 99999,
      termMode: "range" as const,
      termFromDays: 90,
      termToDays: 180,
      openingChannel: "online" as const
    };
    const higher = { ...lower, id: "higher", amountFrom: 100000, amountTo: null, ratePercent: 14 };
    const row = { ...promo(), checkAmount: 100000, checkChannel: "online" as const };
    expect(resolveVariant(row, [lower, higher]).row.periods?.[1]?.ratePercent).toBe(14);
    expect(resolveVariant({ ...row, checkChannel: "branch" }, [lower, higher]).error).toContain(
      "не задана"
    );
    expect(resolveVariant({ ...row, checkAmount: null }, [lower, higher]).error).toContain("сумму");
    expect(
      resolveVariant(row, [lower, { ...higher, amountFrom: 10000 }, { ...higher, id: "overlap" }])
        .error
    ).toContain("несколько строк");
    expect(
      resolveVariant(
        { ...lower, checkAmount: 100000, calculationDays: 180, checkChannel: "online" },
        [lower, higher]
      ).row.ratePercent
    ).toBe(14);
  });
  it("inherits bounds but permits independent custom bands", () => {
    const row = { ...newSpecialRate("s"), ratePercent: 18, calculationDays: 90, checkAmount: 50 };
    const restricted = { ...base, amountEnabled: true, amountFrom: 1000 };
    expect(resolveVariant(row, [restricted]).error).toBeTruthy();
    expect(
      resolveVariant({ ...row, boundsMode: "custom", amountEnabled: false }, [restricted]).row
        .ratePercent
    ).toBe(18);
    const tiered = {
      ...row,
      boundsMode: "custom" as const,
      amountEnabled: true,
      amountFrom: 1000,
      amountTo: null,
      tiers: [{ ...rowTier(row), id: "small", amountFrom: 0, amountTo: 999, ratePercent: 10 }]
    };
    expect(resolveVariant(tiered, [restricted]).row.ratePercent).toBe(10);
  });
  it("retains hidden data, exact legacy terms, manual copy and mode transitions", () => {
    expect(rowTier({ ...base, termFromDays: 90 }).termToDays).toBe(90);
    expect(dimensions([{ ...base, amountFrom: 100, amountEnabled: false }]).amount).toBe(false);
    const row = promo();
    row.ratePercent = 20;
    expect(switchDuration(row, "periods").periods?.[0]?.ratePercent).toBe(20);
    expect(variantSummary({ ...row, periodDescription: "Мой текст" }, [base])).toBe("Мой текст");
    const legacy = {
      ...base,
      rateKind: "salary" as const,
      rateMode: "periods" as const,
      periods: row.periods
    };
    expect(switchDuration(legacy, "intro").ratePercent).toBe(18);
  });
  it("does not invent returns for custom conditions or nested base schedules", () => {
    expect(
      productRateAutomaticReturn(
        resolveVariant({ ...promo(), durationMode: "custom" }, [base]).row,
        false
      )
    ).toBeNull();
    expect(
      resolveVariant(promo(), [{ ...base, rateMode: "periods", periods: promo().periods }]).error
    ).toContain("особые правила");
  });
  it("rejects linked custom base rules but ignores dormant links for all-time rates", () => {
    const customBase = { ...base, durationMode: "custom" as const };
    expect(resolveVariant(promo(), [customBase]).error).toContain("особые правила");
    const all = { ...promo(), durationMode: "all" as const };
    expect(resolveVariant(all, [customBase]).row.ratePercent).toBe(18);
    expect(resolveVariant(all, [customBase]).error).toBeUndefined();
  });
  it("keeps disabled dimensions out of rate selection", () => {
    expect(
      chooseTier(
        [rowTier({ ...base, amountFrom: 5000 })],
        { amount: false, term: false, channel: false },
        null,
        90,
        "any"
      ).tier?.ratePercent
    ).toBe(12);
  });
});
