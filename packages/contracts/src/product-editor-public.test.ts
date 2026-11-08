import { describe, expect, it } from "vitest";
import type { ProductEditorValues, ProductRateRow } from "./product-editor.js";
import { matchingEditorRows, rateConditionContent } from "./product-editor-public.js";

const row = {
  id: "cbr",
  variantName: "Зависит от ставки ЦБ.",
  customRateDescription: "Полное правило расчёта по ключевой ставке.",
  conditions: [{ id: "c", title: "Условие", description: "Полный текст условия" }]
} as ProductRateRow;

describe("independent rate selector description", () => {
  it("keeps custom selector text separate from full conditions", () => {
    const content = rateConditionContent({ ...row, variantDescription: " Мой короткий текст " });
    expect(content.summary).toBe("Мой короткий текст");
    expect(content.description).toBe(row.customRateDescription);
    expect(content.conditions).toEqual(row.conditions);
    expect(content.hasConditions).toBe(true);
  });
  it("does not copy full conditions into an empty selector description", () => {
    expect(rateConditionContent(row).summary).toBe("");
    expect(rateConditionContent({ ...row, variantDescription: " " }).summary).toBe("");
  });
  it("does not turn presentation text into conditions", () => {
    const base = { ...row, conditions: [], customRateDescription: " " };
    expect(rateConditionContent({ ...base, variantDescription: "Мой текст" })).toMatchObject({
      summary: "Мой текст",
      hasConditions: false
    });
    expect(rateConditionContent(base)).toMatchObject({
      summary: "Дополнительные условия не указаны",
      hasConditions: false
    });
  });
  it("exposes additional parameters and legacy common terms of the selected rate", () => {
    const shared = {
      id: "shared",
      title: "Только новые деньги",
      description: "Учитываются остатки за 60 дней."
    };
    const bonus = {
      id: "bonus",
      name: "Надбавка",
      value: "При пополнении от 500 ₽",
      affectsReturn: false
    };
    const content = rateConditionContent(
      {
        ...row,
        conditions: [shared],
        parameters: [bonus],
        customRateDescription: shared.description
      },
      { enabled: true, items: [shared] }
    );
    expect(content).toMatchObject({
      conditions: [shared],
      parameters: [bonus],
      description: "",
      hasConditions: true
    });
    expect(
      rateConditionContent({
        ...row,
        conditions: [],
        customRateDescription: "",
        parameters: [bonus]
      }).summary
    ).toBe("");
  });
  it("uses the confirmed row minimum when the general opening minimum is absent", () => {
    const option = {
      ...row,
      amountFrom: 500,
      amountTo: 1000,
      openingChannel: "online"
    } as ProductRateRow;
    const values = {
      productType: "savings_account",
      openingChannel: "online",
      minAmountOnline: null,
      minAmountBranch: null,
      rates: [option]
    } as ProductEditorValues;
    expect(matchingEditorRows(values, 500)).toEqual([option]);
    expect(matchingEditorRows(values, 499)).toEqual([]);
    expect(matchingEditorRows(values, 1001)).toEqual([]);
    expect(matchingEditorRows({ ...values, minAmountOnline: 750 }, 500)).toEqual([]);
  });
});
