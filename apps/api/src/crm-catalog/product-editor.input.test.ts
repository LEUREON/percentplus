import {
  normalizeProductEditorValues,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import { describe, expect, it } from "vitest";
import { parseEditorValues } from "./product-editor.input.js";
import { publicAccrualDefaults } from "@bank-scanner/contracts/product-editor-public";
import { transferValues } from "../crm-offers/fixtures/transfer-values.js";
const operation = { enabled: false, text: "Доступно", hasConditions: false, conditions: "" };
describe("editorial rate separators", () => {
  it("preserves headings and row order, while rejecting malformed headings", () => {
    const values = transferValues("11111111-1111-4111-8111-111111111111");
    values.rates.reverse();
    values.rates[0]!.sectionTitle = "С подпиской Only";
    expect(parseEditorValues(values).rates).toEqual(values.rates);
    for (const sectionTitle of [null, 123, "x".repeat(181)]) {
      expect(() =>
        parseEditorValues({ ...values, rates: [{ ...values.rates[0], sectionTitle }] })
      ).toThrow();
    }
  });
});
const incomplete = {
  schemaVersion: 1,
  bankPublicId: "",
  name: "",
  productType: "deposit",
  openingChannel: "any",
  minAmountOnline: null,
  minAmountBranch: 0,
  rates: [],
  operations: { replenishment: operation, withdrawal: operation, renewal: operation },
  earlyClosure: { kind: "recalculate", rate: 0.01, rateInput: "0,01", descriptions: {} }
};
describe("editor draft input", () => {
  it.each([null, 0, 0.01, 0.29, 50000.5, 50000.99, Number.MAX_SAFE_INTEGER])(
    "preserves money %s in opening minima, rate ranges, tiers and calculation amounts",
    (amount) => {
      const values = transferValues("11111111-1111-4111-8111-111111111111");
      values.minAmountOnline = amount;
      values.minAmountBranch = amount;
      const row = values.rates[0]!;
      row.amountFrom = amount;
      row.amountTo = amount;
      row.checkAmount = amount;
      row.tiers = [
        {
          id: "tier",
          amountFrom: amount,
          amountTo: amount,
          termFromDays: 1,
          termToDays: 365,
          ratePercent: 12,
          openingChannel: "any"
        }
      ];
      const parsed = parseEditorValues(values);
      expect(parsed.minAmountOnline).toBe(amount);
      expect(parsed.minAmountBranch).toBe(amount);
      expect(parsed.rates[0]).toMatchObject({
        amountFrom: amount,
        amountTo: amount,
        checkAmount: amount,
        tiers: row.tiers
      });
    }
  );
  it.each([
    undefined,
    "0.01",
    "0,01",
    -0.01,
    0.001,
    50000.999,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1
  ])("rejects invalid money %s without coercing or rounding it", (amount) => {
    const values = transferValues("11111111-1111-4111-8111-111111111111");
    for (const key of ["minAmountOnline", "minAmountBranch"])
      expect(() => parseEditorValues({ ...values, [key]: amount })).toThrow();
    for (const key of ["amountFrom", "amountTo", "checkAmount"]) {
      // checkAmount is optional, but an explicit invalid value is not.
      if (key === "checkAmount" && amount === undefined) continue;
      expect(() =>
        parseEditorValues({
          ...values,
          rates: [{ ...values.rates[0], [key]: amount }]
        })
      ).toThrow();
    }
    for (const key of ["amountFrom", "amountTo"])
      expect(() =>
        parseEditorValues({
          ...values,
          rates: [
            {
              ...values.rates[0],
              tiers: [
                {
                  id: "tier",
                  amountFrom: 0,
                  amountTo: 50000,
                  termFromDays: 1,
                  termToDays: 365,
                  ratePercent: 12,
                  openingChannel: "any",
                  [key]: amount
                }
              ]
            }
          ]
        })
      ).toThrow();
  });
  it("continues to require whole days while accepting amounts in kopecks", () => {
    const values = transferValues("11111111-1111-4111-8111-111111111111");
    values.minAmountOnline = 0.01;
    for (const key of ["termFromDays", "termToDays", "calculationDays"])
      expect(() =>
        parseEditorValues({
          ...values,
          rates: [{ ...values.rates[0], [key]: 1.5 }]
        })
      ).toThrow();
    for (const key of ["termFromDays", "termToDays"])
      expect(() =>
        parseEditorValues({
          ...values,
          rates: [
            {
              ...values.rates[0],
              tiers: [
                {
                  id: "tier",
                  amountFrom: 0.01,
                  amountTo: 50000,
                  termFromDays: 1,
                  termToDays: 365,
                  ratePercent: 12,
                  openingChannel: "any",
                  [key]: 1.5
                }
              ]
            }
          ]
        })
      ).toThrow();
  });
  it("allows incomplete numeric drafts without inventing a bank or name", () => {
    expect(parseEditorValues(incomplete)).toEqual(
      normalizeProductEditorValues(incomplete as unknown as ProductEditorValues)
    );
  });
  it("rejects invalid types, unsupported versions and unsafe amounts", () => {
    for (const patch of [
      { schemaVersion: 2 },
      { minAmountOnline: "100" },
      { minAmountBranch: -1 },
      { minAmountOnline: Number.MAX_SAFE_INTEGER + 1 },
      { rates: {} },
      { operations: { ...incomplete.operations, renewal: { ...operation, enabled: "yes" } } }
    ])
      expect(() => parseEditorValues({ ...incomplete, ...patch })).toThrow();
  });
  it("preserves editable conditions and rejects malformed entries", () => {
    const conditions = {
      enabled: true,
      items: [{ id: "first", title: "Зарплата", description: "Получать зарплату в банке." }]
    };
    expect(parseEditorValues({ ...incomplete, conditions }).conditions).toEqual(conditions);
    expect(
      parseEditorValues({ ...incomplete, conditions: { ...conditions, enabled: false } }).conditions
        .items
    ).toEqual(conditions.items);
    for (const value of [
      null,
      { enabled: "yes", items: [] },
      { enabled: true, items: [...conditions.items, ...conditions.items] },
      { enabled: true, items: [{ id: "a", title: 12, description: "" }] }
    ]) {
      expect(() => parseEditorValues({ ...incomplete, conditions: value })).toThrow();
    }
  });
  it("preserves payment choices, currency, referral parameters and card visibility", () => {
    const fields = {
      currencyCode: "CNY",
      interestPayment: {
        frequency: "monthly",
        frequencyDescription: "В последний день месяца",
        destination: "choice",
        destinationDescription: "На счёт или капитализация"
      },
      actionLinks: [
        {
          id: "main",
          label: "Открыть",
          url: "https://bank.example/open?ref=123&campaign=a%2Bb",
          showOnCard: false
        },
        { id: "extra", label: "Акция", url: "https://bank.example/promo", showOnCard: true }
      ]
    };
    const parsed = parseEditorValues({ ...incomplete, ...fields });
    expect(parsed).toMatchObject(fields);
    expect(
      parseEditorValues({
        ...incomplete,
        actionLinks: [{ ...fields.actionLinks[0], url: "https://" }]
      }).actionLinks[0]?.url
    ).toBe("https://");
    for (const patch of [
      { currencyCode: "rub" },
      { currencyCode: "TOOLONG" },
      { interestPayment: { ...fields.interestPayment, frequency: "invalid" } },
      { actionLinks: [{ ...fields.actionLinks[0], showOnCard: "yes" }] }
    ])
      expect(() => parseEditorValues({ ...incomplete, ...patch })).toThrow();
  });
  it("round-trips period schedules and rejects invalid structure", () => {
    const period = {
      id: "p1",
      unit: "calendar_months",
      duration: 2,
      ratePercent: 18,
      countStartMonth: false,
      bankCanChange: false
    };
    const row = {
      id: "rate",
      termMode: "exact",
      termFromDays: null,
      termToDays: null,
      amountFrom: null,
      amountTo: null,
      calculationDays: 365,
      ratePercent: null,
      includeCapitalization: false,
      capitalizationFrequency: "monthly",
      rateKind: "base",
      customTitle: "",
      titles: {},
      descriptions: {},
      manualReturn: null,
      rateMode: "periods",
      periods: [
        period,
        {
          ...period,
          id: "tail",
          unit: "remainder",
          duration: null,
          ratePercent: 12,
          bankCanChange: true
        }
      ],
      openingDate: "2026-09-15",
      periodDescription: "Мой текст"
    };
    expect(parseEditorValues({ ...incomplete, rates: [row] }).rates[0]).toEqual(row);
    const daily = { ...row, accrualRules: publicAccrualDefaults };
    const maturity = {
      ...daily,
      accrualRules: { ...publicAccrualDefaults, balance: "principal" },
      interestPayment: { frequency: "at_maturity", frequencyDescription: "" }
    };
    expect(parseEditorValues({ ...incomplete, rates: [maturity] }).rates[0]).toEqual(maturity);
    const payment = { frequency: "daily", frequencyDescription: "Каждый день" };
    expect(
      parseEditorValues({ ...incomplete, rates: [{ ...daily, interestPayment: payment }] }).rates[0]
        ?.interestPayment
    ).toEqual(payment);
    const calendarPayment = {
      frequency: "calendar_monthly",
      frequencyDescription: "В первый рабочий день следующего месяца"
    };
    expect(
      parseEditorValues({ ...incomplete, rates: [{ ...daily, interestPayment: calendarPayment }] })
        .rates[0]?.interestPayment
    ).toEqual(calendarPayment);
    for (const invalid of [
      null,
      { frequency: "weekly", frequencyDescription: "" },
      { frequency: "daily", frequencyDescription: 1 }
    ])
      expect(() =>
        parseEditorValues({ ...incomplete, rates: [{ ...daily, interestPayment: invalid }] })
      ).toThrow();
    const minimum = {
      ...row,
      id: "minimum",
      accrualRules: { ...publicAccrualDefaults, balance: "minimum_monthly" }
    };
    expect(parseEditorValues({ ...incomplete, rates: [daily, minimum] }).rates).toEqual([
      daily,
      minimum
    ]);
    for (const invalid of [
      null,
      {},
      { ...publicAccrualDefaults, balance: "monthly" },
      { ...publicAccrualDefaults, start: "tomorrow" }
    ]) {
      expect(() =>
        parseEditorValues({ ...incomplete, rates: [{ ...row, accrualRules: invalid }] })
      ).toThrow();
    }
    const variant = {
      ...row,
      tableVersion: 1,
      rateFixed: false,
      variantName: "Новые деньги",
      variantDescription: "Короткий текст для выбора ставки",
      customRateDescription: "Полное правило расчёта ставки",
      conditions: [{ id: "c", title: "Новые деньги", description: "Средства из другого банка" }],
      parameters: [{ id: "x", name: "Подписка", value: "Плюс", affectsReturn: false }],
      rateKind: "new_customer",
      durationMode: "intro",
      boundsMode: "custom",
      amountEnabled: true,
      termEnabled: false,
      channelEnabled: true,
      openingChannel: "online",
      checkAmount: 100000,
      checkChannel: "online",
      tiers: [
        {
          id: "t1",
          amountFrom: 100000,
          amountTo: null,
          termFromDays: null,
          termToDays: null,
          ratePercent: 16,
          openingChannel: "online"
        }
      ],
      periods: [period, { ...row.periods[1], ratePercent: null, rateSource: "base" }]
    };
    expect(parseEditorValues({ ...incomplete, rates: [variant] }).rates[0]).toEqual(variant);
    const linked = {
      ...variant,
      periods: [period, { ...row.periods[1], rateSource: "row", sourceRowId: "other" }]
    };
    expect(parseEditorValues({ ...incomplete, rates: [linked] }).rates[0]).toEqual(linked);
    const cbrVariant = {
      ...row,
      durationMode: "cbr",
      cbrOffset: -3,
      ratePercent: 11,
      rateFixed: false
    };
    expect(parseEditorValues({ ...incomplete, rates: [cbrVariant] }).rates[0]).toEqual(cbrVariant);
    const accrualRules = {
      balance: "daily",
      dayCount: "actual",
      openingMonth: "partial",
      start: "next_day",
      capitalizationTiming: "month_end"
    };
    expect(parseEditorValues({ ...incomplete, accrualRules }).accrualRules).toEqual(accrualRules);
    expect(() =>
      parseEditorValues({ ...incomplete, accrualRules: { ...accrualRules, balance: "bad" } })
    ).toThrow();
    for (const patch of [
      { tableVersion: 2 },
      { variantName: 10 },
      { variantDescription: 10 },
      { variantDescription: "x".repeat(2001) },
      { parameters: [{ id: "x", name: "", value: "", affectsReturn: "yes" }] },
      {
        conditions: [
          { id: "a", title: "", description: "" },
          { id: "a", title: "", description: "" }
        ]
      },
      { durationMode: "invalid" },
      { boundsMode: "invalid" },
      { amountEnabled: "true" },
      { rateFixed: "false" },
      { tiers: [...variant.tiers, ...variant.tiers] },
      { tiers: [{ ...variant.tiers[0], amountFrom: "100" }] },
      { periods: [{ ...period, rateSource: "invalid" }] },
      { checkChannel: "invalid" }
    ])
      expect(() =>
        parseEditorValues({ ...incomplete, rates: [{ ...variant, ...patch }] })
      ).toThrow();
    expect(
      parseEditorValues({
        ...incomplete,
        rates: [{ ...row, periods: [{ ...period, duration: null, ratePercent: null }] }]
      }).rates
    ).toHaveLength(1);
    for (const patch of [
      { rateMode: "bad" },
      { periods: [period, period] },
      { periods: [{ ...period, duration: -1 }] },
      { periods: [{ ...period, ratePercent: 101 }] },
      {
        periods: [
          { ...period, unit: "remainder" },
          { ...period, id: "p2" }
        ]
      },
      { periods: [{ ...period, countStartMonth: "yes" }] }
    ])
      expect(() => parseEditorValues({ ...incomplete, rates: [{ ...row, ...patch }] })).toThrow();
  });
  it("bounds payloads and rejects unsupported closure rules", () => {
    expect(() => parseEditorValues({ ...incomplete, name: "x".repeat(501) })).toThrow();
    expect(() =>
      parseEditorValues({
        ...incomplete,
        earlyClosure: { ...incomplete.earlyClosure, kind: "unknown" }
      })
    ).toThrow();
  });
});
