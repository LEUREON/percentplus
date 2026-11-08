import { describe, expect, it } from "vitest";
import { psbTariffModelText } from "./psb-tariff-text.js";

const url = "https://www.psbank.ru/qpstorage/psb/images/conditionsterms.pdf";
const text = [
  "Общие условия до тарифов.",
  "1. Условия привлечения и пролонгации срочных банковских вкладов:",
  "«Первый вклад», «Народный вклад.», «Третий вклад», «Четвертый вклад».",
  "«Первый вклад»", "Только для первого продукта. ".repeat(6),
  "«Народный вклад.»", "Тариф народного вклада с таблицей ставок.",
  "«Третий вклад»", "Здесь действует общее правило и для «Народный вклад».",
  "«Четвертый вклад»", "Последний тариф.", "Общие приложения после тарифов."
].join("\n");

describe("PSB product document excerpts", () => {
  it("keeps the exact product, references and shared appendix", () => {
    const excerpt = psbTariffModelText(url, text, "Вклад «Народный вклад»");
    expect(excerpt).toContain("Общие условия до тарифов.");
    expect(excerpt).toContain("Тариф народного вклада с таблицей ставок.");
    expect(excerpt).toContain("общее правило и для «Народный вклад»");
    expect(excerpt).toContain("Общие приложения после тарифов.");
    expect(excerpt).not.toContain("Только для первого продукта.");
  });

  it("preserves the full source if identity or section boundaries cannot be verified", () => {
    expect(psbTariffModelText(url, text, "Другой вклад")).toBeUndefined();
    expect(psbTariffModelText(url.replace("www.psbank.ru", "example.org"), text, "Народный вклад")).toBeUndefined();
    expect(psbTariffModelText(url, `${text}\n«Народный вклад»\nВторой раздел.`, "Народный вклад")).toBeUndefined();
  });

  it("scopes the official savings tariff and retains its date and shared conditions", () => {
    const savingsUrl = "https://www.psbank.ru/qpstorage/psb/images/personal/savingsaccount/full_terms_ns.pdf";
    const savingsText = [
      "Действуют с 27.10.2026",
      "Условия привлечения денежных средств на накопительные счета:",
      "«Импульс», «Акцент на процент», «Вектор»",
      "«Импульс»", "Условия для счёта Импульс. ".repeat(8),
      "«Акцент на процент»", "Условия для счёта Акцент на процент.",
      "«Вектор»", "Общие условия в конце документа."
    ].join("\n");
    const excerpt = psbTariffModelText(savingsUrl, savingsText, "Накопительный счёт «Акцент на процент»");
    expect(excerpt).toContain("Действуют с 27.10.2026");
    expect(excerpt).toContain("Условия для счёта Акцент на процент.");
    expect(excerpt).toContain("Общие условия в конце документа.");
    expect(excerpt).not.toContain("Условия для счёта Импульс.");
  });
});
