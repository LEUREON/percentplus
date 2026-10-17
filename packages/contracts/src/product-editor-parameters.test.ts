import { describe, expect, it } from "vitest";
import { normalizeDraftParameters, type ProductRateRow } from "./product-editor.js";
import { tableYield } from "./product-editor-calculation.js";
const rules = {
  balance: "daily",
  dayCount: "365",
  openingMonth: "partial",
  start: "next_day",
  capitalizationTiming: "anniversary"
} as const;
function row(): ProductRateRow {
  return {
    id: "row",
    tableVersion: 1,
    termMode: "range",
    termFromDays: null,
    termToDays: null,
    amountFrom: 1000,
    amountTo: 1000000,
    amountEnabled: true,
    ratePercent: 14.2,
    rateKind: "conditional",
    customTitle: "",
    titles: {},
    descriptions: {},
    calculationDays: 30,
    durationMode: "all",
    includeCapitalization: false,
    capitalizationFrequency: "monthly",
    manualReturn: null,
    parameters: [
      { id: "limit", name: "Лимит повышенной ставки", value: "1 000 000 ₽", affectsReturn: true }
    ],
    conditions: [{ id: "client", title: "Новый клиент", description: "Для новых клиентов банка." }]
  };
}
describe("AI parameter placement", () => {
  it("restores standard calculation for a cap already encoded in amountTo without changing any financial field", () => {
    const rate = row();
    const before = structuredClone(rate);
    expect(tableYield(rate, [rate], false, rules).value).toBeNull();
    expect(normalizeDraftParameters({ rates: [rate], currencyCode: "RUB" })).toBe(1);
    expect(rate.parameters).toEqual([]);
    expect(rate.conditions!.map((c) => c.description)).toContain("1 000 000 ₽");
    expect({ ...rate, parameters: before.parameters, conditions: before.conditions }).toEqual(
      before
    );
    expect(tableYield(rate, [rate], false, rules).value).not.toBeNull();
    expect(normalizeDraftParameters({ rates: [rate], currencyCode: "RUB" })).toBe(0);
  });
  it("keeps unknown formulas, unencoded caps and subscription costs protected from automatic calculation", () => {
    const cases = [
      { name: "Особая формула", value: "Доход зависит от оборота." },
      { name: "Лимит повышенной ставки", value: "500 000 ₽" },
      { name: "Подписка", value: "1990 ₽ в месяц" },
      { name: "Сумма покупок в месяц", value: "2% за каждые 10 000 ₽" }
    ];
    for (const item of cases) {
      const rate = row();
      rate.parameters = [{ id: "extra", ...item, affectsReturn: true }];
      const before = structuredClone(rate);
      expect(normalizeDraftParameters({ rates: [rate], currencyCode: "RUB" })).toBe(0);
      expect(rate).toEqual(before);
      expect(tableYield(rate, [rate], false, rules).value).toBeNull();
    }
    const foreign = row();
    expect(normalizeDraftParameters({ rates: [foreign], currencyCode: "USD" })).toBe(0);
    foreign.amountEnabled = false;
    expect(normalizeDraftParameters({ rates: [foreign], currencyCode: "RUB" })).toBe(0);
  });
  it("moves purchase eligibility, loyalty and already included bonus notes to row-specific conditions", () => {
    const rate = row();
    rate.parameters = [
      { id: "purchase", name: "Сумма покупок в месяц", value: "от 20 000 ₽", affectsReturn: true },
      { id: "loyalty", name: "Уровень в программе", value: "Золотой", affectsReturn: true },
      { id: "bonus", name: "Размер надбавки", value: "+2,0% годовых", affectsReturn: true }
    ];
    const second = { ...row(), id: "second", parameters: [], conditions: [] };
    expect(normalizeDraftParameters({ rates: [rate, second], currencyCode: "RUB" })).toBe(3);
    expect(rate.conditions).toHaveLength(4);
    expect(second.conditions).toEqual([]);
    expect(rate.ratePercent).toBe(14.2);
    expect(rate.amountTo).toBe(1000000);
  });
  it("does not overflow condition limits or create duplicate conditions or identifiers", () => {
    const rate = row();
    rate.conditions = [{ id: "ai-param-limit", title: "Другое условие", description: "Текст" }];
    expect(normalizeDraftParameters({ rates: [rate], currencyCode: "RUB" })).toBe(1);
    expect(new Set(rate.conditions.map((c) => c.id)).size).toBe(2);
    expect(rate.conditions.every((c) => c.id.length <= 100)).toBe(true);
    const full = row();
    full.conditions = Array.from({ length: 30 }, (_, i) => ({
      id: String(i),
      title: "Условие " + i,
      description: "Текст"
    }));
    expect(normalizeDraftParameters({ rates: [full], currencyCode: "RUB" })).toBe(0);
    expect(full.parameters).toHaveLength(1);
  });
});
