import { describe, expect, it } from "vitest";
import {
  emptyProductRateRow,
  parseRatePercent,
  parseWholeAmount,
  parseMoneyAmount,
  productRateRowErrors,
  productRatePresentation,
  productRateAutomaticReturn,
  productRateActualReturn,
  parseReturnPercent
} from "./product-rate-rows";

describe("product rate inputs", () => {
  it("preserves decimal money and unfinished edits without rounding entered kopecks", () => {
    expect(parseMoneyAmount("")).toBeNull();
    for (const [raw, expected] of [
      ["0", 0],
      ["0,", 0],
      ["0,0", 0],
      ["0,01", 0.01],
      ["0.29", 0.29],
      ["50000,50", 50000.5],
      ["0050000.99", 50000.99],
      ["999999999999.99", 999999999999.99],
      ["9007199254740991", Number.MAX_SAFE_INTEGER]
    ] as const)
      expect(parseMoneyAmount(raw)).toBe(expected);
    for (const raw of [
      "0.001",
      "50000,999",
      "-1",
      "1e6",
      "10 000",
      "100 ₽",
      "NaN",
      "Infinity",
      "9007199254740992",
      "9007199254740991.01"
    ])
      expect(parseMoneyAmount(raw)).toBeUndefined();
  });
  it("calculates return over the actual term and does not confuse it with an annual rate", () => {
    const row = { ...emptyProductRateRow("1"), ratePercent: 14, termFromDays: 180 };
    expect(productRateAutomaticReturn(row, true)).toBeCloseTo(6.904109589, 8);
    expect(productRateAutomaticReturn({ ...row, ratePercent: 0 }, true)).toBe(0);
    expect(productRateAutomaticReturn({ ...row, ratePercent: null }, true)).toBeNull();
    expect(productRateAutomaticReturn({ ...row, termFromDays: null }, true)).toBeNull();
    expect(productRateAutomaticReturn({ ...row, termFromDays: 0 }, true)).toBeNull();
  });
  it("uses capitalization frequency and accrues partial periods without reinvesting prematurely", () => {
    const row = {
      ...emptyProductRateRow("1"),
      ratePercent: 12,
      termFromDays: 365,
      includeCapitalization: true
    };
    expect(productRateAutomaticReturn(row, true)).toBeCloseTo(12.6825030132, 8);
    expect(
      productRateAutomaticReturn({ ...row, capitalizationFrequency: "annually" }, true)
    ).toBeCloseTo(12, 8);
    expect(
      productRateAutomaticReturn(
        { ...row, termFromDays: 730, capitalizationFrequency: "annually" },
        true
      )
    ).toBeCloseTo(25.44, 8);
    expect(productRateAutomaticReturn({ ...row, termFromDays: 10 }, true)).toBeCloseTo(
      0.3287671233,
      8
    );
    expect(
      productRateAutomaticReturn({ ...row, capitalizationFrequency: "daily" }, true)
    ).toBeGreaterThan(productRateAutomaticReturn(row, true)!);
  });
  it("uses the upper boundary for deposit ranges and an explicit period for savings", () => {
    const row = {
      ...emptyProductRateRow("1"),
      ratePercent: 14,
      termMode: "range" as const,
      termFromDays: 90,
      termToDays: 180
    };
    expect(productRateAutomaticReturn(row, true)).toBeCloseTo(6.904109589, 8);
    expect(productRateAutomaticReturn({ ...row, termToDays: 80 }, true)).toBeNull();
    expect(productRateAutomaticReturn(row, false)).toBe(14);
    expect(productRateAutomaticReturn({ ...row, calculationDays: 180 }, false)).toBeCloseTo(
      6.904109589,
      8
    );
  });
  it("keeps manual zero and blank values until automatic calculation is explicitly restored", () => {
    const row = {
      ...emptyProductRateRow("1"),
      ratePercent: 14,
      termFromDays: 180,
      manualReturn: { value: 7.1, input: "7,1" }
    };
    expect(productRateActualReturn(row, true)).toBe(7.1);
    expect(
      productRateActualReturn({ ...row, ratePercent: 20, includeCapitalization: true }, true)
    ).toBe(7.1);
    expect(productRateActualReturn({ ...row, manualReturn: { value: 0, input: "0" } }, true)).toBe(
      0
    );
    expect(
      productRateActualReturn({ ...row, manualReturn: { value: null, input: "" } }, true)
    ).toBeNull();
    expect(productRateActualReturn({ ...row, manualReturn: null }, true)).toBeCloseTo(
      6.904109589,
      8
    );
    expect(parseReturnPercent("125,5")).toBe(125.5);
    expect(parseReturnPercent("-1")).toBeUndefined();
  });
  it("updates automatic bank names while preserving manual titles and descriptions", () => {
    const row = { ...emptyProductRateRow("1"), rateKind: "salary" as const };
    expect(productRatePresentation(row, "Альфа").description).toBe(
      "Специальная ставка для зарплатных клиентов в банке «Альфа»."
    );
    expect(productRatePresentation(row, "Сбер").description).toBe(
      "Специальная ставка для зарплатных клиентов в банке «Сбер»."
    );
    expect(productRatePresentation(row).description).toBe(
      "Специальная ставка для зарплатных клиентов."
    );
    const edited = {
      ...row,
      titles: { salary: "Получаю зарплату" },
      descriptions: { salary: "Мой текст" }
    };
    expect(productRatePresentation(edited, "Сбер")).toEqual({
      title: "Получаю зарплату",
      description: "Мой текст"
    });
    expect(
      productRatePresentation(
        { ...edited, titles: { salary: "" }, descriptions: { salary: "" } },
        "Сбер"
      )
    ).toEqual({ title: "", description: "" });
  });
  it("keeps custom and standard card text separate when switching variants", () => {
    const row = {
      ...emptyProductRateRow("1"),
      rateKind: "custom" as const,
      customTitle: "Для новых клиентов",
      descriptions: { custom: "Первое открытие счёта", salary: "Получайте зарплату на карту банка" }
    };
    expect(productRatePresentation(row)).toEqual({
      title: "Для новых клиентов",
      description: "Первое открытие счёта"
    });
    expect(productRatePresentation({ ...row, rateKind: "salary" })).toEqual({
      title: "Для зарплатных клиентов",
      description: "Получайте зарплату на карту банка"
    });
    expect(productRatePresentation({ ...row, rateKind: "premium" }).description).toBe(
      "Специальная ставка для премиум-клиентов."
    );
    expect(productRatePresentation({ ...row, rateKind: "base" }).title).toBe(
      "Без дополнительных условий"
    );
    expect(productRatePresentation({ ...row, rateKind: "pensioner" }).title).toBe(
      "Для получающих пенсию"
    );
  });
  it("keeps unanswered amounts distinct from zero and rejects unsafe or non-digit numbers", () => {
    expect(parseWholeAmount("")).toBeNull();
    expect(parseWholeAmount("0")).toBe(0);
    expect(parseWholeAmount("10000")).toBe(10000);
    for (const input of ["-1", "1e6", "100.5", "10 000", "текст", "9007199254740992"])
      expect(parseWholeAmount(input)).toBeUndefined();
  });
  it("accepts comma or dot decimal percentages without losing an unfinished decimal edit", () => {
    expect(parseRatePercent("15,5")).toBe(15.5);
    expect(parseRatePercent("15.5")).toBe(15.5);
    expect(parseRatePercent("15,")).toBe(15);
    expect(parseRatePercent("0")).toBe(0);
    expect(parseRatePercent("")).toBeNull();
    for (const input of ["-1", "101", "1e2", "15%", "15,12345"])
      expect(parseRatePercent(input)).toBeUndefined();
  });
  it("accepts a fixed term without asking for a second date or an upper amount limit", () => {
    const row = {
      ...emptyProductRateRow("1"),
      termFromDays: 90,
      amountFrom: 10000,
      ratePercent: 15.5
    };
    expect(productRateRowErrors(row, true)).toEqual([]);
    expect(row.termToDays).toBeNull();
    expect(row.amountTo).toBeNull();
  });
  it("flags reversed ranges but ignores hidden term ranges for savings accounts", () => {
    const row = {
      ...emptyProductRateRow("1"),
      termMode: "range" as const,
      termFromDays: 180,
      termToDays: 90,
      amountFrom: 50000,
      amountTo: 10000
    };
    expect(productRateRowErrors(row, true)).toHaveLength(2);
    expect(productRateRowErrors(row, false)).toEqual([
      "Сумма «до» не может быть меньше суммы «от»."
    ]);
    expect(productRateRowErrors({ ...row, amountTo: null }, false)).toEqual([]);
  });
});
