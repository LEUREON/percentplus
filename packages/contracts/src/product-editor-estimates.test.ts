import { describe, expect, it } from "vitest";
import { editorCalculation, editorEstimate } from "./product-editor-public.js";
import type { ProductEditorValues, ProductRateRow } from "./product-editor.js";
import { estimateTableYield, tableYield } from "./product-editor-calculation.js";

const rules = {
  balance: "principal",
  dayCount: "365",
  openingMonth: "partial",
  start: "next_day",
  capitalizationTiming: "anniversary"
} as const;
const row = (): ProductRateRow => ({
  id: "base",
  rateKind: "base",
  customTitle: "",
  titles: {},
  descriptions: {},
  termMode: "exact",
  termFromDays: 30,
  termToDays: 30,
  calculationDays: 30,
  amountFrom: 0,
  amountTo: null,
  ratePercent: 12,
  rateFixed: true,
  durationMode: "all",
  includeCapitalization: false,
  capitalizationFrequency: "monthly",
  manualReturn: null,
  conditions: [],
  parameters: []
});
const estimate = (r: ProductRateRow, amount?: number, currency = "RUB", rows = [r]) =>
  estimateTableYield(r, rows, true, rules, "2026-10-17", undefined, amount, currency);
describe("display estimates", () => {
  it("keeps an unconditional fixed deposit calculation exact", () => {
    const r = row();
    expect(estimate(r)).toEqual(tableYield(r, [r], true, rules, "2026-10-17"));
    expect(estimate(r).approximate).toBeUndefined();
  });
  it("marks variable-rate forecasts and constant-balance account forecasts", () => {
    const r = { ...row(), rateFixed: false };
    expect(estimate(r).approximate).toBe(true);
    expect(estimate(r).value).toBeCloseTo((12 * 30) / 365, 9);
    expect(estimate(r).assumptions?.join(" ")).toContain("По текущей ставке");
    const account = estimateTableYield(
      row(),
      [row()],
      false,
      { ...rules, balance: "minimum_monthly" },
      "2026-10-17"
    );
    expect(account.approximate).toBe(true);
    expect(account.value).not.toBeNull();
    expect(account.assumptions?.join(" ")).toContain("без пополнений и снятий");
  });
  it("estimates known purchase and loyalty conditions without changing saved data or adding a bonus twice", () => {
    const r = row();
    r.parameters = [
      { id: "p", name: "Сумма покупок в месяц", value: "от 20 000 ₽", affectsReturn: true },
      { id: "b", name: "Размер надбавки", value: "+2% годовых", affectsReturn: true }
    ];
    const before = structuredClone(r);
    expect(tableYield(r, [r], true, rules).value).toBeNull();
    const result = estimate(r, 500000);
    expect(result.value).toBeCloseTo((12 * 30) / 365, 9);
    expect(result.approximate).toBeUndefined();
    expect(result.assumptions?.join(" ")).toContain("При выполнении условий");
    expect(r).toEqual(before);
  });
  it("checks a plain amount cap against the actual calculation amount", () => {
    const r = row();
    r.parameters = [
      { id: "cap", name: "Лимит повышенной ставки", value: "1 000 000 ₽", affectsReturn: true }
    ];
    expect(estimate(r, 500000).value).toBeCloseTo((12 * 30) / 365, 9);
    expect(estimate(r, 1000000).approximate).toBeUndefined();
    expect(estimate(r, 1000001).value).toBeNull();
    expect(estimate(r).value).toBeNull();
    r.amountTo = 1000000;
    expect(estimate(r, 1000001).value).toBeNull();
    expect(estimate(r, 500000, "USD").value).toBeNull();
  });
  it("recognizes a yuan cap without treating it as rubles", () => {
    const r = row();
    r.parameters = [
      { id: "cap", name: "Лимит повышенной ставки", value: "10 000 CNY", affectsReturn: true }
    ];
    expect(estimate(r, 5000, "CNY").value).not.toBeNull();
    expect(estimate(r, 15000, "CNY").value).toBeNull();
  });
  it("preserves unavailable results for unknown formulas, paid subscriptions and missing rates", () => {
    for (const parameter of [
      { name: "Особая формула", value: "Зависит от оборота" },
      { name: "Подписка", value: "1990 ₽ в месяц" },
      { name: "Сумма покупок в месяц", value: "2% за каждые 10 000 ₽" }
    ]) {
      const r = { ...row(), parameters: [{ id: "p", ...parameter, affectsReturn: true }] };
      expect(estimate(r, 500000).value).toBeNull();
    }
    expect(estimate({ ...row(), ratePercent: null }).value).toBeNull();
    expect(estimate({ ...row(), durationMode: "custom" }).value).toBeNull();
  });
  it("uses the complete period schedule and its known linked rate", () => {
    const base = row();
    base.parameters = [
      { id: "p", name: "Уровень в программе", value: "Золотой", affectsReturn: true }
    ];
    const promo = {
      ...row(),
      id: "promo",
      durationMode: "periods" as const,
      periods: [
        {
          id: "first",
          unit: "days" as const,
          duration: 10,
          ratePercent: 18,
          countStartMonth: true,
          bankCanChange: false
        },
        {
          id: "tail",
          unit: "remainder" as const,
          duration: null,
          ratePercent: null,
          rateSource: "row" as const,
          sourceRowId: "base",
          countStartMonth: true,
          bankCanChange: false
        }
      ]
    };
    expect(estimate(promo, 500000, "RUB", [base, promo]).value).toBeCloseTo(
      (18 * 9 + 12 * 21) / 365,
      9
    );
    expect(estimate(promo, 500000, "RUB", [promo]).value).toBeNull();
  });
  it("uses the public amount and date while preserving strict validation and manual-date constraints", () => {
    const r = row();
    r.parameters = [
      { id: "cap", name: "Лимит повышенной ставки", value: "1 000 000 ₽", affectsReturn: true }
    ];
    const values = {
      productType: "deposit",
      currencyCode: "RUB",
      rates: [r],
      accrualRules: rules
    } as ProductEditorValues;
    expect(editorCalculation(values, r, 30, "2026-10-17").value).toBeNull();
    expect(editorEstimate(values, r, 30, "2026-10-17", 500000).value).not.toBeNull();
    expect(editorEstimate(values, r, 30, "2026-10-17", 1500000).value).toBeNull();
    r.manualReturn = { value: 2, input: "2" };
    r.openingDate = "2026-10-16";
    expect(editorEstimate(values, r, 30, "2026-10-17", 500000).value).toBeNull();
  });
  it("does not mark fixed client categories or descriptive conditions as approximate", () => {
    for (const kind of ["base", "new_customer", "premium", "conditional", "custom"] as const) {
      const r = {
        ...row(),
        rateKind: kind,
        conditions: [
          { id: "new", title: "Новые деньги", description: "Для выбранной категории клиента." }
        ]
      };
      expect(estimate(r, 500000).value).toBeCloseTo((12 * 30) / 365, 9);
      expect(estimate(r, 500000).approximate).toBeUndefined();
      expect(estimate({ ...r, rateFixed: false }, 500000).approximate).toBe(true);
    }
  });
  it("keeps a fully known fixed schedule exact even with conditions on a referenced row", () => {
    const base = {
      ...row(),
      conditions: [{ id: "c", title: "Условие", description: "Для клиента банка" }]
    };
    const selected = {
      ...row(),
      id: "promo",
      durationMode: "periods" as const,
      periods: [
        {
          id: "first",
          unit: "days" as const,
          duration: 10,
          ratePercent: 18,
          countStartMonth: true,
          bankCanChange: false
        },
        {
          id: "tail",
          unit: "remainder" as const,
          duration: null,
          ratePercent: null,
          rateSource: "row" as const,
          sourceRowId: "base",
          countStartMonth: true,
          bankCanChange: false
        }
      ]
    };
    expect(estimate(selected, 500000, "RUB", [base, selected]).approximate).toBeUndefined();
    const variable = {
      ...selected,
      periods: selected.periods.map((period) => ({ ...period, bankCanChange: true }))
    };
    expect(estimate(variable, 500000, "RUB", [base, variable]).approximate).toBe(true);
  });
  it("does not let an unrelated conditional row change an exact result", () => {
    const base = row();
    const other = {
      ...row(),
      id: "other",
      parameters: [{ id: "p", name: "Уровень в программе", value: "Золотой", affectsReturn: true }]
    };
    expect(estimate(base, 500000, "RUB", [base, other]).approximate).toBeUndefined();
  });
});
