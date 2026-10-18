import { describe, expect, it } from "vitest";
import type { ProductEditorValues, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import {
  editorCalculation,
  matchingEditorRows,
  earlyClosureText,
  effectiveOpeningChannel
} from "@bank-scanner/contracts/product-editor-public";
import { publicationData } from "./product-editor-publication.js";
import { parseEditorValues } from "./product-editor.input.js";
const operation = { enabled: false, text: "Доступно", hasConditions: false, conditions: "" };
const rate = (): ProductRateRow => ({
  id: "base",
  tableVersion: 1,
  variantName: "Основная",
  rateKind: "base",
  termMode: "exact",
  termFromDays: 180,
  termToDays: null,
  amountFrom: 10000,
  amountTo: 1000000,
  ratePercent: 12,
  openingChannel: "any",
  includeCapitalization: false,
  capitalizationFrequency: "monthly",
  calculationDays: null,
  manualReturn: null,
  titles: {},
  descriptions: {},
  customTitle: ""
});
const values = (): ProductEditorValues => ({
  schemaVersion: 1,
  bankPublicId: "bank",
  name: "Демо",
  productType: "deposit",
  openingChannel: "any",
  minAmountOnline: 10000,
  minAmountBranch: 50000,
  currencyCode: "RUB",
  interestPayment: {
    frequency: "at_maturity",
    destination: "separate_account",
    frequencyDescription: "",
    destinationDescription: ""
  },
  rates: [rate()],
  operations: {
    replenishment: { ...operation },
    withdrawal: { ...operation },
    renewal: { ...operation }
  },
  earlyClosure: { kind: "recalculate", rate: 0.01, rateInput: "0,01", descriptions: {} },
  conditions: {
    enabled: true,
    items: [{ id: "terms", title: "Учебный пример", description: "Вымышленные ставки" }]
  },
  actionLinks: [
    { id: "main", label: "Открыть", url: "https://bank.example/open?ref=abc", showOnCard: true },
    { id: "extra", label: "Условия", url: "https://bank.example/terms", showOnCard: false }
  ]
});
describe("editor publication and public calculation", () => {
  it("publishes exact kopeck minima and uses them at the public amount boundaries", () => {
    const input = values();
    input.bankPublicId = "11111111-1111-4111-8111-111111111111";
    input.minAmountOnline = 0.01;
    input.minAmountBranch = 0.29;
    input.rates[0]!.amountFrom = 0.01;
    input.rates[0]!.amountTo = 50000.99;
    const parsed = parseEditorValues(input);
    const published = publicationData(parsed);
    expect(published.version).toMatchObject({ minAmount: "0.01", minAmountOffline: "0.29" });
    expect(published.bands[0]).toMatchObject({ amountFrom: "0.01", amountTo: "50000.99" });
    expect(matchingEditorRows(parsed, 0.01, 180, "online")).toHaveLength(1);
    expect(matchingEditorRows(parsed, 0, 180, "online")).toHaveLength(0);
    expect(matchingEditorRows(parsed, 0.28, 180, "branch")).toHaveLength(0);
    expect(matchingEditorRows(parsed, 0.29, 180, "branch")).toHaveLength(1);
    expect(matchingEditorRows(parsed, 50000.99, 180)).toHaveLength(1);
    expect(matchingEditorRows(parsed, 50001, 180)).toHaveLength(0);
  });
  it("preserves calendar-month payment while projecting a supported legacy frequency", () => {
    const v = values();
    v.rates[0]!.interestPayment = {
      frequency: "calendar_monthly",
      frequencyDescription: "В первый рабочий день следующего месяца"
    };
    const published = publicationData(v);
    expect(published.version.interestPaymentFrequency).toBe("monthly");
    expect(published.version.extraConditions.editorValues.rates[0]!.interestPayment).toEqual(
      v.rates[0]!.interestPayment
    );
  });
  it.each([
    "at_maturity",
    "monthly",
    "calendar_monthly",
    "quarterly",
    "annually",
    "daily"
  ] as const)("keeps principal accrual independent of %s payment", (frequency) => {
    const v = values();
    v.rates[0]!.accrualRules = {
      balance: "principal",
      dayCount: "365",
      openingMonth: "full_only",
      start: "opening",
      capitalizationTiming: "anniversary"
    };
    v.rates[0]!.interestPayment = { frequency, frequencyDescription: "" };
    expect(
      publicationData(v).version.extraConditions.editorValues.rates[0]?.accrualRules?.balance
    ).toBe("principal");
    expect(editorCalculation(v, v.rates[0]!, 180).value).toBeCloseTo((12 * 180) / 365, 9);
    expect(
      publicationData(v).version.extraConditions.editorValues.rates[0]?.interestPayment?.frequency
    ).toBe(frequency);
    v.rates[0]!.interestPayment!.frequency = "";
    expect(() => publicationData(v)).toThrow("укажите периодичность выплаты процентов");
  });
  it("requires a payment schedule on each variant and accepts it without a common frequency", () => {
    const v = values();
    v.interestPayment.frequency = "";
    v.rates = [
      { ...rate(), interestPayment: { frequency: "daily", frequencyDescription: "" } },
      {
        ...rate(),
        id: "monthly",
        interestPayment: { frequency: "monthly", frequencyDescription: "В конце месяца" }
      }
    ];
    expect(publicationData(v).version.extraConditions.editorValues.rates).toEqual(v.rates);
    v.rates[1]!.interestPayment!.frequency = "";
    expect(() => publicationData(v)).toThrow("Ставка 2: укажите периодичность");
    v.rates[1]!.interestPayment = { frequency: "custom", frequencyDescription: "" };
    expect(() => publicationData(v)).toThrow("Ставка 2: укажите периодичность");
  });
  it.each([
    ["premium", "Особая программа", "premium"],
    ["salary", "Партнёрская ставка", "salary"],
    ["pensioner", "Получающим пенсию в банке", "pensioner"],
    ["new_customer", "Приветственная", "promotional"],
    ["conditional", "При выполнении условий", "conditional"],
    ["custom", "Premium — мой собственный вариант", "custom"],
    ["base", "Premium", "premium"],
    ["base", "ЗП клиентам", "salary"]
  ] as const)(
    "projects saved category %s independently of display title %s",
    (rateKind, variantName, expected) => {
      const v = values();
      v.rates = [{ ...rate(), rateKind, variantName }];
      const data = publicationData(v);
      expect(data.bands[0]?.rateKind).toBe(expected);
      expect(data.version.premium).toBe(expected === "premium");
      expect(data.version.extraConditions.conditions).toHaveLength(1);
    }
  );
  it("preserves every editor value and link visibility in the published snapshot", () => {
    const v = values(),
      data = publicationData(v);
    expect(data.version.extraConditions.editorValues).toEqual(v);
    expect(data.links).toEqual(v.actionLinks);
    expect(data.version.earlyTerminationText).toContain("0,01% годовых");
    expect(data.version.minAmountOffline).toBe("50000");
  });
  it("publishes two balance variants without merging their rates or rules", () => {
    const v = values();
    v.productType = "savings_account";
    const rules = {
      balance: "daily" as const,
      dayCount: "365" as const,
      openingMonth: "partial" as const,
      start: "opening" as const,
      capitalizationTiming: "anniversary" as const
    };
    v.rates = [
      { ...rate(), accrualRules: rules },
      {
        ...rate(),
        id: "minimum",
        ratePercent: 15,
        accrualRules: { ...rules, balance: "minimum_monthly" }
      }
    ];
    const data = publicationData(v);
    expect(data.bands.map((b) => [b.conditionGroup, b.nominalRate])).toEqual([
      ["base", "12"],
      ["minimum", "15"]
    ]);
    expect(data.version.extraConditions.editorValues.rates).toEqual(v.rates);
  });
  it("keeps distinct online and branch rows even when their numeric bounds coincide", () => {
    const v = values();
    v.rates.push({ ...rate(), id: "office", openingChannel: "branch" });
    expect(publicationData(v).bands.map((b) => b.conditionGroup)).toEqual(["base", "office"]);
  });
  it.each([
    { minAmountOnline: null },
    { interestPayment: { frequency: "", destination: "" } },
    { rates: [] },
    { conditions: { enabled: true, items: [{ id: "x", title: "", description: "" }] } },
    { actionLinks: [{ id: "x", label: "", url: "https://bank.example", showOnCard: true }] },
    { earlyClosure: { kind: "custom", rate: 0.01, rateInput: "0,01", descriptions: {} } }
  ])("rejects incomplete publication %j", (patch) => {
    expect(() => publicationData({ ...values(), ...patch } as ProductEditorValues)).toThrow();
  });
  it("filters by the minimum of the requested opening channel and inclusive rate bounds", () => {
    const v = values();
    expect(matchingEditorRows(v, 10000, 180, "online")).toHaveLength(1);
    expect(matchingEditorRows(v, 10000, 180, "branch")).toHaveLength(0);
    expect(matchingEditorRows(v, 50000, 180, "branch")).toHaveLength(1);
    expect(matchingEditorRows(v, 1000001, 180)).toHaveLength(0);
    expect(matchingEditorRows(v, 50000, 181)).toHaveLength(0);
  });
  it("restricts an unrestricted row to the product's online opening channel", () => {
    const v = { ...values(), openingChannel: "online" as const };
    expect(effectiveOpeningChannel(v, rate())).toBe("online");
    expect(matchingEditorRows(v, 50000, 180, "branch")).toHaveLength(0);
  });
  it("uses editable closure text with the standard fallback", () => {
    const v = values();
    expect(earlyClosureText(v)).toContain("0,01%");
    v.earlyClosure.descriptions.recalculate = "Авторское описание";
    expect(earlyClosureText(v)).toBe("Авторское описание");
  });
  it("uses the same day-based yield on the public card and calculator", () => {
    const v = values();
    expect(editorCalculation(v, v.rates[0]!, 180).value).toBeCloseTo((12 * 180) / 365, 8);
  });
  it("does not apply a manual return to another calculation horizon", () => {
    const v = values();
    v.productType = "savings_account";
    const r = v.rates[0]!;
    r.calculationDays = 180;
    r.manualReturn = { input: "7", value: 7 };
    expect(editorCalculation(v, r, 180).value).toBe(7);
    expect(editorCalculation(v, r, 90).value).toBeNull();
    r.openingDate = "2026-09-15";
    expect(editorCalculation(v, r, 180, "2026-10-01").value).toBeNull();
  });
  it("does not project a future base rate beyond the welcome period", () => {
    const v = values();
    v.productType = "savings_account";
    const base = {
      ...rate(),
      ratePercent: 10,
      calculationDays: 180,
      openingDate: "2026-09-15",
      includeCapitalization: true
    };
    const promo: ProductRateRow = {
      ...base,
      id: "promo",
      variantName: "Новые клиенты",
      rateKind: "new_customer",
      durationMode: "periods",
      periods: [
        {
          id: "intro",
          unit: "calendar_months",
          duration: 2,
          ratePercent: 18,
          countStartMonth: true,
          bankCanChange: false,
          rateSource: "fixed"
        },
        {
          id: "tail",
          unit: "remainder",
          duration: null,
          ratePercent: null,
          countStartMonth: false,
          bankCanChange: true,
          rateSource: "base"
        }
      ]
    };
    v.accrualRules = {
      balance: "minimum_monthly",
      dayCount: "365",
      openingMonth: "partial",
      start: "opening",
      capitalizationTiming: "month_end"
    };
    v.rates = [base, promo];
    expect(publicationData(v).bands[1]?.nominalRate).toBe("18");
    const expected = ((1 + (16 * 18) / 36500) * (1 + (31 * 18) / 36500) - 1) * 100;
    expect(editorCalculation(v, promo, 180, "2026-09-15")).toMatchObject({ days: 47, error: "" });
    expect(editorCalculation(v, promo, 180, "2026-09-15").value).toBeCloseTo(expected, 9);
    base.ratePercent = 11;
    expect(editorCalculation(v, promo, 180, "2026-09-15").value).toBeCloseTo(expected, 9);
  });
  it("includes buttonLabel and buttonUrl in extraConditions.conditions when configured", () => {
    const v = values();
    v.conditions = {
      enabled: true,
      items: [
        {
          id: "pds",
          title: "Оформление ПДС",
          description: "Обязательное оформление ПДС",
          buttonLabel: "Оформить ПДС",
          buttonUrl: "https://npfvtb.ru/pds/"
        }
      ]
    };
    const data = publicationData(v);
    expect(data.version.extraConditions.conditions[0]).toMatchObject({
      title: "Оформление ПДС",
      buttonLabel: "Оформить ПДС",
      buttonUrl: "https://npfvtb.ru/pds/",
      actionLabel: "Оформить ПДС",
      actionUrl: "https://npfvtb.ru/pds/"
    });
  });
  it("rejects conditions with an invalid button URL or missing button text", () => {
    const v = values();
    v.conditions = {
      enabled: true,
      items: [
        {
          id: "pds",
          title: "Оформление ПДС",
          description: "Обязательное оформление ПДС",
          buttonLabel: "Оформить ПДС",
          buttonUrl: "not-a-url"
        }
      ]
    };
    expect(() => publicationData(v)).toThrow(/корректную ссылку кнопки/);
  });
});
