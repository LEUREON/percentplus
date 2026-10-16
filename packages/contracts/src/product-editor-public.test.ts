import { describe, expect, it } from "vitest";
import type { ProductRateRow } from "./product-editor.js";
import { rateConditionContent } from "./product-editor-public.js";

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
      summary: "Без доп условий",
      hasConditions: false
    });
  });
});
