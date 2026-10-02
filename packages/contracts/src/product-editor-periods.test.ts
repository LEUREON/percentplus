import { describe, expect, it } from "vitest";
import {
  pluralRu,
  formatPeriodDurationText,
  introductoryHorizon
} from "./product-editor-periods.js";

describe("pluralRu", () => {
  it("declines months correctly", () => {
    const forms: [string, string, string] = ["месяц", "месяца", "месяцев"];
    expect(pluralRu(1, forms)).toBe("месяц");
    expect(pluralRu(2, forms)).toBe("месяца");
    expect(pluralRu(3, forms)).toBe("месяца");
    expect(pluralRu(4, forms)).toBe("месяца");
    expect(pluralRu(5, forms)).toBe("месяцев");
    expect(pluralRu(10, forms)).toBe("месяцев");
    expect(pluralRu(11, forms)).toBe("месяцев");
    expect(pluralRu(12, forms)).toBe("месяцев");
    expect(pluralRu(14, forms)).toBe("месяцев");
    expect(pluralRu(19, forms)).toBe("месяцев");
    expect(pluralRu(20, forms)).toBe("месяцев");
    expect(pluralRu(21, forms)).toBe("месяц");
    expect(pluralRu(22, forms)).toBe("месяца");
    expect(pluralRu(24, forms)).toBe("месяца");
    expect(pluralRu(25, forms)).toBe("месяцев");
    expect(pluralRu(111, forms)).toBe("месяцев");
    expect(pluralRu(121, forms)).toBe("месяц");
    expect(pluralRu(122, forms)).toBe("месяца");
  });

  it("declines days correctly", () => {
    const forms: [string, string, string] = ["день", "дня", "дней"];
    expect(pluralRu(1, forms)).toBe("день");
    expect(pluralRu(2, forms)).toBe("дня");
    expect(pluralRu(4, forms)).toBe("дня");
    expect(pluralRu(5, forms)).toBe("дней");
    expect(pluralRu(11, forms)).toBe("дней");
    expect(pluralRu(21, forms)).toBe("день");
  });
});

describe("formatPeriodDurationText", () => {
  it("formats months with opening date correctly", () => {
    expect(formatPeriodDurationText(1, "months", 0)).toBe("1 месяц с даты открытия");
    expect(formatPeriodDurationText(2, "months", 0)).toBe("2 месяца с даты открытия");
    expect(formatPeriodDurationText(3, "months", 0)).toBe("3 месяца с даты открытия");
    expect(formatPeriodDurationText(4, "months", 0)).toBe("4 месяца с даты открытия");
    expect(formatPeriodDurationText(5, "months", 0)).toBe("5 месяцев с даты открытия");
    expect(formatPeriodDurationText(6, "months", 0)).toBe("6 месяцев с даты открытия");
    expect(formatPeriodDurationText(12, "months", 0)).toBe("12 месяцев с даты открытия");
  });

  it("formats second month period with start of period suffix", () => {
    expect(formatPeriodDurationText(2, "months", 1)).toBe("2 месяца с начала периода");
    expect(formatPeriodDurationText(5, "months", 1)).toBe("5 месяцев с начала периода");
  });

  it("formats calendar months correctly", () => {
    expect(formatPeriodDurationText(1, "calendar_months")).toBe("1 календарный месяц");
    expect(formatPeriodDurationText(2, "calendar_months")).toBe("2 календарных месяца");
    expect(formatPeriodDurationText(5, "calendar_months")).toBe("5 календарных месяцев");
  });

  it("formats days correctly", () => {
    expect(formatPeriodDurationText(1, "days")).toBe("1 день");
    expect(formatPeriodDurationText(2, "days")).toBe("2 дня");
    expect(formatPeriodDurationText(15, "days")).toBe("15 дней");
    expect(formatPeriodDurationText(21, "days")).toBe("21 день");
  });

  it("formats remainder period as Далее", () => {
    expect(formatPeriodDurationText(null, "remainder")).toBe("Далее");
    expect(formatPeriodDurationText(0, "remainder")).toBe("Далее");
  });

  it("handles null or missing duration gracefully", () => {
    expect(formatPeriodDurationText(null, "months", 0)).toBe("— месяцев с даты открытия");
    expect(formatPeriodDurationText(null, "days")).toBe("— дней");
    expect(formatPeriodDurationText(null, "calendar_months")).toBe("— календарных месяцев");
  });
});

describe("introductoryHorizon with calendar months", () => {
  it("generates label 'Первые 2 календарных месяца' when countStartMonth is true", () => {
    const row = {
      id: "promo",
      durationMode: "periods" as const,
      periods: [
        { id: "1", duration: 2, unit: "calendar_months" as const, countStartMonth: true, ratePercent: 14, bankCanChange: true },
        { id: "2", unit: "remainder" as const, duration: null, ratePercent: null, rateSource: "base" as const, bankCanChange: true }
      ]
    } as any;
    const horizon = introductoryHorizon(row, false, "2026-10-02", { start: "opening" });
    expect(horizon?.label).toBe("Первые 2 календарных месяца");
  });

  it("generates label 'Остаток месяца + 2 календарных месяца' when countStartMonth is false", () => {
    const row = {
      id: "promo",
      durationMode: "periods" as const,
      periods: [
        { id: "1", duration: 2, unit: "calendar_months" as const, countStartMonth: false, ratePercent: 14, bankCanChange: true },
        { id: "2", unit: "remainder" as const, duration: null, ratePercent: null, rateSource: "base" as const, bankCanChange: true }
      ]
    } as any;
    const horizon = introductoryHorizon(row, false, "2026-10-02", { start: "opening" });
    expect(horizon?.label).toBe("Остаток месяца + 2 календарных месяца");
  });

  it("generates label 'Первые 2 месяца с даты открытия' when unit is months", () => {
    const row = {
      id: "promo",
      durationMode: "periods" as const,
      periods: [
        { id: "1", duration: 2, unit: "months" as const, countStartMonth: true, ratePercent: 14, bankCanChange: true },
        { id: "2", unit: "remainder" as const, duration: null, ratePercent: null, rateSource: "base" as const, bankCanChange: true }
      ]
    } as any;
    const horizon = introductoryHorizon(row, false, "2026-10-02", { start: "opening" });
    expect(horizon?.label).toBe("Первые 2 месяца с даты открытия");
  });
});

