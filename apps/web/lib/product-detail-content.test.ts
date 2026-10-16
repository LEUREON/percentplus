import { describe, expect, it } from "vitest";
import type { ProductEditorValues, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { publicAccrualDefaults } from "@bank-scanner/contracts/product-editor-public";
import { descriptionLines, interestContent, operationContent } from "./product-detail-content";

describe("public product fact blocks", () => {
  it("shows selected variant accrual independently from payment and legacy rules", () => {
    const values = {
      interestPayment: {
        frequency: "monthly",
        frequencyDescription: "В конце месяца.",
        destination: "capitalize",
        destinationDescription: "На счёт."
      },
      accrualRules: {
        ...publicAccrualDefaults,
        balance: "minimum_monthly",
        openingMonth: "full_only"
      }
    } as ProductEditorValues;
    const daily = {
      accrualRules: { ...publicAccrualDefaults, balance: "daily" }
    } as ProductRateRow;
    expect(interestContent(values, daily)).toMatchObject({
      balance: "На ежедневный остаток",
      frequency: "Ежемесячно",
      frequencyDescription: "В конце месяца."
    });
    const legacy = {} as ProductRateRow;
    expect(interestContent(values, legacy).balance).toBe("На минимальный остаток за месяц");
    expect(interestContent(values, legacy).balanceDescription).toContain("со следующего месяца");
    expect(interestContent(values, legacy).frequencyDescription).toBe("В конце месяца.");
    expect(interestContent(values, daily).destinationDescription).toBe("На счёт.");
    daily.interestPayment = { frequency: "daily", frequencyDescription: "Каждый день." };
    expect(interestContent(values, daily)).toMatchObject({
      frequency: "Ежедневно",
      frequencyDescription: "Каждый день.",
      destinationDescription: "На счёт."
    });
    expect(interestContent(values, legacy).frequency).toBe("Ежемесячно");
    daily.accrualRules!.balance = "principal";
    daily.interestPayment.frequency = "at_maturity";
    expect(interestContent(values, daily)).toMatchObject({
      balance: "На сумму вклада",
      frequency: "В конце срока",
      balanceDescription: ""
    });
  });
  it("keeps restricted withdrawal compact and preserves both descriptions in full information", () => {
    const content = operationContent({
      enabled: true,
      text: "Можно снимать деньги. Если остаток уменьшится, доход за месяц снизится.",
      hasConditions: true,
      conditions: "Проценты начисляются на минимальный остаток за календарный месяц."
    });
    expect(content.compact).toBe("Доступно, но есть условия");
    expect(content.status).toBe("Доступно");
    expect(content.warning).toBe(true);
    expect(content.description).toContain("Если остаток уменьшится");
    expect(content.description).toContain("минимальный остаток");
  });
  it("hides stale restrictions for disabled operations and avoids duplicating generic statuses", () => {
    expect(
      operationContent({
        enabled: false,
        text: "Старый текст",
        hasConditions: true,
        conditions: "Старое условие"
      })
    ).toEqual({ compact: "Нет", status: "Не предусмотрено", description: "", warning: false });
    expect(
      operationContent(
        {
          enabled: true,
          text: "Предусмотрена",
          hasConditions: true,
          conditions: "Продление по базовой ставке."
        },
        true
      )
    ).toMatchObject({
      status: "Предусмотрена",
      description: "Продление по базовой ставке.",
      warning: true
    });
    expect(descriptionLines(" Подробности ", "Подробности", "")).toBe("Подробности");
  });
  it("keeps frequency and destination notes associated with their own blocks", () => {
    const values = {
      interestPayment: {
        frequency: "monthly",
        frequencyDescription: "В последний день месяца.",
        destination: "capitalize",
        destinationDescription: "Проценты остаются на счёте."
      },
      accrualRules: { balance: "minimum_monthly", openingMonth: "full_only" }
    } as ProductEditorValues;
    const content = interestContent(values);
    expect(content.frequency).toBe("Ежемесячно");
    expect(content.frequencyDescription).toContain("В последний день месяца.");
    expect(content.balanceDescription).toContain("со следующего месяца");
    expect(content.destinationDescription).toBe("Проценты остаются на счёте.");
    values.interestPayment.frequency = "custom";
    expect(interestContent(values)).toMatchObject({ frequency: "По условиям банка" });
  });
});
