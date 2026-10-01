import { describe, expect, it } from "vitest";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { descriptionLines, interestContent, operationContent } from "./product-detail-content";

describe("public product fact blocks", () => {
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
    expect(content.frequencyDescription).toContain("со следующего месяца");
    expect(content.destinationDescription).toBe("Проценты остаются на счёте.");
    values.interestPayment.frequency = "custom";
    expect(interestContent(values)).toMatchObject({ frequency: "По условиям банка" });
  });
});
