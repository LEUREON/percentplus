import { currentOpeningDate } from "@bank-scanner/contracts/product-editor-periods";
import { describe, expect, it } from "vitest";
import { defaultAccrualRules as rules, newTableRow, tableRows } from "./rate-table-model";
import { tableYield } from "./rate-table-calculation";
import { emptyProductRateRow } from "./product-rate-rows";
import { defaultPeriods } from "./product-rate-variants";
const basic = () => ({ ...newTableRow("a"), ratePercent: 14, termFromDays: 180 });
const tail = {
  id: "tail",
  unit: "remainder" as const,
  duration: null,
  ratePercent: 12,
  countStartMonth: true,
  bankCanChange: false
};
describe("unified rates", () => {
  it("keeps short text separate and makes older full descriptions editable as conditions", () => {
    const old = {
      ...basic(),
      variantName: "Зависит от ставки ЦБ.",
      variantDescription: "Мой короткий текст",
      customRateDescription: "Полное условие по ключевой ставке.",
      durationMode: "cbr" as const
    };
    const migrated = tableRows([old], "Банк")[0]!;
    expect(migrated.variantDescription).toBe(old.variantDescription);
    expect(migrated.conditions).toEqual([
      { id: "a-legacy-description", title: old.variantName, description: old.customRateDescription }
    ]);
    expect(migrated.customRateDescription).toBe("");
    expect(tableRows([migrated], "Банк")[0]).toEqual(migrated);
    expect(tableRows([{ ...migrated, conditions: [] }], "Банк")[0]?.conditions).toEqual([]);
    expect(
      tableRows([{ ...old, conditions: migrated.conditions }], "Банк")[0]?.conditions
    ).toHaveLength(1);
    expect(tableRows([{ ...old, durationMode: "custom" }], "Банк")[0]?.customRateDescription).toBe(
      old.customRateDescription
    );
    expect(old.customRateDescription).toBe("Полное условие по ключевой ставке.");
  });
  it("calculates only an explicit term and keeps manual values", () => {
    expect(tableYield(basic(), [], true, rules).value).toBeCloseTo((14 * 180) / 365, 9);
    expect(
      tableYield({ ...basic(), termMode: "range", termToDays: 365 }, [], true, rules).value
    ).toBeNull();
    expect(
      tableYield({ ...basic(), termMode: "range", calculationDays: 90 }, [], true, rules).error
    ).toContain("диапазон");
    expect(
      tableYield({ ...basic(), manualReturn: { value: 7, input: "7" } }, [], true, rules).value
    ).toBe(7);
    expect(tableYield(basic(), [], false, rules).value).toBeNull();
  });
  it("uses real calendar capitalization dates, including month end and leap years", () => {
    const row = {
      ...basic(),
      openingDate: "2024-01-31",
      termFromDays: 60,
      includeCapitalization: true,
      capitalizationFrequency: "monthly" as const
    };
    const expected = (1 + (0.14 * 29) / 366) * (1 + (0.14 * 31) / 366) - 1;
    expect(tableYield(row, [], true, { ...rules, dayCount: "actual" }).value).toBeCloseTo(
      expected * 100,
      9
    );
    expect(
      tableYield({ ...row, openingDate: "" }, [], true, { ...rules, dayCount: "actual" })
    ).toEqual(
      tableYield({ ...row, openingDate: currentOpeningDate() }, [], true, {
        ...rules,
        dayCount: "actual"
      })
    );
    const withoutDate = tableYield({ ...row, openingDate: "", termFromDays: 180 }, [], true, rules);
    expect(withoutDate.value).toBeGreaterThan((14 * 180) / 365);
    expect(withoutDate.approximate).toBeUndefined();
    expect(
      tableYield({ ...row, openingDate: currentOpeningDate(), termFromDays: 180 }, [], true, rules)
        .value
    ).toBe(withoutDate.value);
    const oneDay = { ...basic(), openingDate: "2024-12-31", termFromDays: 2 };
    expect(tableYield(oneDay, [], true, { ...rules, dayCount: "actual" }).value).toBeCloseTo(
      14 / 366 + 14 / 365,
      9
    );
  });
  it("links a following rate without copying it and stops on deleted or complex sources", () => {
    const base = basic();
    const promo = {
      ...basic(),
      id: "promo",
      durationMode: "periods" as const,
      periods: [
        { ...tail, id: "intro", unit: "days" as const, duration: 60, ratePercent: 18 },
        { ...tail, rateSource: "row" as const, sourceRowId: "a", ratePercent: null }
      ]
    };
    expect(tableYield(promo, [base, promo], true, rules).value).toBeCloseTo(
      (60 * 18 + 120 * 14) / 365,
      9
    );
    expect(tableYield(promo, [{ ...base, ratePercent: 10 }, promo], true, rules).value).toBeCloseTo(
      (60 * 18 + 120 * 10) / 365,
      9
    );
    expect(tableYield(promo, [promo], true, rules).error).toContain("связанной");
    expect(
      tableYield(promo, [{ ...base, durationMode: "periods" }, promo], true, rules).value
    ).toBeNull();
  });
  it("defaults the following period to the base rate and allows an explicit percentage", () => {
    const base = basic();
    const promo = {
      ...basic(),
      id: "promo",
      variantName: "Новые деньги",
      durationMode: "periods" as const,
      periods: defaultPeriods({ ...basic(), id: "promo" }).map((p, i) =>
        i === 0 ? { ...p, unit: "days" as const, duration: 60, ratePercent: 18 } : p
      )
    };
    const another = {
      ...basic(),
      id: "salary",
      variantName: "Для зарплатных клиентов",
      ratePercent: 16
    };
    expect(promo.periods[1]?.rateSource).toBe("base");
    expect(tableYield(promo, [base, promo, another], true, rules).value).toBeCloseTo(
      (60 * 18 + 120 * 14) / 365,
      9
    );
    expect(tableYield(promo, [{ ...base, ratePercent: 10 }, promo], true, rules).value).toBeCloseTo(
      (60 * 18 + 120 * 10) / 365,
      9
    );
    const explicit = {
      ...promo,
      periods: promo.periods.map((p, i) =>
        i === 1 ? { ...p, rateSource: "fixed" as const, ratePercent: 12 } : p
      )
    };
    expect(tableYield(explicit, [base, explicit], true, rules).value).toBeCloseTo(
      (60 * 18 + 120 * 12) / 365,
      9
    );
    const blank = {
      ...promo,
      periods: promo.periods.map((p, i) => (i === 1 ? { ...tail, ratePercent: null } : p))
    };
    expect(tableRows([blank], "")[0]?.periods?.[1]?.rateSource).toBe("base");
    expect(tableRows([explicit], "")[0]?.periods?.[1]?.ratePercent).toBe(12);
  });
  it("distinguishes calendar months, anniversary months and opening-month eligibility", () => {
    const row = {
      ...basic(),
      openingDate: "2026-09-15",
      durationMode: "periods" as const,
      periods: [
        { ...tail, id: "intro", unit: "calendar_months" as const, duration: 2, ratePercent: 18 },
        tail
      ]
    };
    expect(tableYield(row, [], true, rules).value).toBeCloseTo((47 * 18 + 133 * 12) / 365, 9);
    expect(
      tableYield(
        { ...row, periods: [{ ...row.periods[0]!, unit: "months" }, tail] },
        [],
        true,
        rules
      ).value
    ).toBeCloseTo((61 * 18 + 119 * 12) / 365, 9);
    expect(
      tableYield({ ...basic(), openingDate: "2026-09-15", termFromDays: 16 }, [], true, {
        ...rules,
        balance: "minimum_monthly",
        openingMonth: "full_only"
      }).value
    ).toBeCloseTo(0, 9);
  });
  it("uses the monthly minimum rather than daily capitalized balances", () => {
    const row = {
      ...basic(),
      openingDate: "2026-01-01",
      termFromDays: 31,
      includeCapitalization: true,
      capitalizationFrequency: "daily" as const
    };
    const min = tableYield(row, [], true, { ...rules, balance: "minimum_monthly" }).value!;
    expect(min).toBeCloseTo((14 * 31) / 365, 9);
    expect(tableYield(row, [], true, rules).value!).toBeGreaterThan(min);
  });
  it("preserves legacy inherited bounds, custom text and tier rates without changing input", () => {
    const base = { ...emptyProductRateRow("base"), termFromDays: 90, ratePercent: 12 };
    const special = {
      ...emptyProductRateRow("s"),
      rateKind: "salary" as const,
      boundsMode: "inherit" as const,
      ratePercent: 14,
      descriptions: { salary: "Мой текст" }
    };
    const result = tableRows([base, special], "Банк");
    expect(result[1]?.termFromDays).toBe(90);
    expect(result[1]?.conditions?.[0]?.description).toBe("Мой текст");
    expect(special.termFromDays).toBeNull();
    expect(tableRows(result, "Банк")).toEqual(result);
    const tiered = {
      ...special,
      boundsMode: "custom" as const,
      tiers: [
        {
          id: "t",
          amountFrom: 100,
          amountTo: null,
          termFromDays: 30,
          termToDays: 90,
          openingChannel: "online" as const,
          ratePercent: 15
        }
      ]
    };
    expect(tableRows([tiered], "Банк")[1]).toMatchObject({
      ratePercent: 15,
      termFromDays: 30,
      amountFrom: 100
    });
  });
  it("does not silently calculate custom rules or incomplete periods", () => {
    const row = {
      ...basic(),
      parameters: [{ id: "x", name: "Особая формула", value: "", affectsReturn: true }]
    };
    expect(tableYield(row, [], true, rules).value).toBeNull();
    expect(
      tableYield(
        {
          ...basic(),
          durationMode: "periods",
          periods: [{ ...tail, unit: "days", duration: null }]
        },
        [],
        true,
        rules
      ).value
    ).toBeNull();
  });
  it("matches the automatic base rate to an exact term and opening channel", () => {
    const base = { ...basic(), openingChannel: "online" as const };
    const office = { ...base, id: "office", openingChannel: "branch" as const, ratePercent: 10 };
    const short = { ...base, id: "short", termFromDays: 90, ratePercent: 11 };
    const promo = {
      ...base,
      id: "promo",
      variantName: "Новые деньги",
      durationMode: "periods" as const,
      periods: [
        { ...tail, id: "intro", unit: "days" as const, duration: 60, ratePercent: 18 },
        { ...tail, rateSource: "base" as const, ratePercent: null }
      ]
    };
    expect(tableYield(promo, [base, office, short, promo], true, rules).value).toBeCloseTo(
      (60 * 18 + 120 * 14) / 365,
      9
    );
    const conflict = { ...base, id: "conflict", ratePercent: 13 };
    expect(tableYield(promo, [base, conflict, promo], true, rules).value).toBeNull();
    const anyChannel = { ...promo, openingChannel: "any" as const };
    expect(tableYield(anyChannel, [base, office, anyChannel], true, rules).value).toBeNull();
  });
  it("calculates the demo savings account against an independent monthly formula", () => {
    const base = {
      ...newTableRow("demo-base"),
      calculationDays: 180,
      openingDate: "2026-09-15",
      ratePercent: 10,
      includeCapitalization: true,
      capitalizationFrequency: "monthly" as const
    };
    const promo = {
      ...base,
      id: "demo-promo",
      variantName: "Для новых клиентов",
      durationMode: "periods" as const,
      periods: [
        { ...tail, id: "intro", unit: "calendar_months" as const, duration: 2, ratePercent: 18 },
        { ...tail, rateSource: "base" as const, ratePercent: null }
      ]
    };
    const demoRules = {
      ...rules,
      balance: "minimum_monthly" as const,
      capitalizationTiming: "month_end" as const
    };
    const monthly = (terms: [number, number][]) =>
      (terms.reduce((balance, [days, rate]) => balance * (1 + (days * rate) / 36500), 1) - 1) * 100;
    const remaining: [number, number][] = [
      [30, 10],
      [31, 10],
      [31, 10],
      [28, 10],
      [13, 10]
    ];
    expect(tableYield(base, [base, promo], false, demoRules).value).toBeCloseTo(
      monthly([[16, 10], [31, 10], ...remaining]),
      9
    );
    expect(tableYield(promo, [base, promo], false, demoRules).value).toBeCloseTo(
      monthly([
        [16, 18],
        [31, 18]
      ]),
      9
    );
    expect(
      tableYield(promo, [base, promo], false, { ...demoRules, openingMonth: "full_only" }).value
    ).toBeCloseTo(monthly([[31, 18]]), 9);
    const anniversary = {
      ...promo,
      periods: [{ ...promo.periods[0]!, unit: "months" as const }, promo.periods[1]!]
    };
    expect(tableYield(anniversary, [base, anniversary], false, demoRules).value).toBeCloseTo(
      monthly([
        [16, 18],
        [31, 18],
        [14, 18]
      ]),
      9
    );
  });
});
