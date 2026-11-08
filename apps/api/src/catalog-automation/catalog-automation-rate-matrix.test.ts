import { describe, expect, it } from "vitest";
import type { ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { DRAFT_RATE_TEMPLATE } from "../ai-rate-auditor/product-draft-prompt.js";
import type { ParsedDocumentResult } from "../ai-rate-auditor/document-parser.service.js";
import { emptyAutomationValues } from "./catalog-automation-policy.js";
import { rateMatrixBlockers } from "./catalog-automation-rate-matrix.js";

function document(format: ParsedDocumentResult["format"], text: string): ParsedDocumentResult {
  return { format, text, extractedLength: text.length, rawBytesSize: text.length, tablesFound: 1 };
}
const row = (
  termFromDays: number,
  ratePercent: number,
  openingChannel: NonNullable<ProductRateRow["openingChannel"]>,
  frequency: NonNullable<ProductRateRow["interestPayment"]>["frequency"],
  amountFrom: number
): ProductRateRow => ({
  ...DRAFT_RATE_TEMPLATE,
  termMode: "exact",
  termFromDays,
  ratePercent,
  rateKind: "base",
  openingChannel,
  channelEnabled: true,
  amountEnabled: true,
  amountFrom,
  interestPayment: { frequency, frequencyDescription: "" }
});
const card = (name: string, rates: ProductRateRow[]) => ({
  ...emptyAutomationValues("bank", name, "https://bank.example/deposit", "deposit"),
  rates
});

describe("coverage of official rate matrices", () => {
  it("checks every payment and channel even when they quote the same percentage", () => {
    const pdf = document(
      "pdf",
      `Вклад «Максимальный online» / «Максимальный» в рублях
2 Сумма и валюта вклада от 10 000 рублей РФ
«Максимальный online» «Максимальный»
% ежемесячно % в конце срока % ежемесячно % в конце срока
31 12,00% 12,00% 11,50% 11,50%
91 12,50% 12,70% 12,00% 12,20%
6 Порядок выплаты вкладчику процентов`
    );
    const options = [
      row(31, 12, "online", "monthly", 10000),
      row(31, 12, "online", "at_maturity", 10000),
      row(31, 11.5, "branch", "monthly", 10000),
      row(31, 11.5, "branch", "at_maturity", 10000),
      row(91, 12.5, "online", "monthly", 10000),
      row(91, 12.7, "online", "at_maturity", 10000),
      row(91, 12, "branch", "monthly", 10000),
      row(91, 12.2, "branch", "at_maturity", 10000)
    ];
    const values = card("Максимальный", options);
    expect(rateMatrixBlockers(values, pdf)).toEqual([]);
    const incomplete = { ...values, rates: options.slice(1) };
    expect(rateMatrixBlockers(incomplete, pdf)).toEqual([
      expect.stringContaining("31 дн. / от 10000 RUB / 12% / онлайн / ежемесячно")
    ]);
    expect(rateMatrixBlockers({ ...incomplete, currencyCode: "USD" }, pdf)).toEqual([]);
    expect(rateMatrixBlockers({ ...incomplete, name: "Другой вклад" }, pdf)).toEqual([]);
  });

  it("requires a separate ATM option from the scoped footnote", () => {
    const html = document(
      "html",
      `# Вклад «Мой доход»
Офис
Онлайн
## Годовая процентная ставка
| сумма/срок вклада | 91 день |
| --- | --- |
| От 50 тыс. ₽ | 14,30% |
## Годовая процентная ставка
| сумма/срок вклада | 91 день |
| --- | --- |
| От 10 тыс.* / От 50 тыс. ₽ | 14,10% |
| Выплата процентов | В конце срока на счет вклада |`
    );
    const pdf = document(
      "pdf",
      `«Мой доход»
Выплата процентов в конце срока вклада
Срок вклада в днях
91
Рубли
от
10 000* 14,10
* Открытие вклада на указанную сумму доступно при размещении вклада в банкомате.
«Другой вклад»
Срок вклада в днях
181
Рубли
от
10 000* 13,10
* Открытие вклада на указанную сумму доступно при размещении вклада в банкомате.`
    );
    const doc = {
      ...html,
      documents: [
        { id: "S1", document: html },
        { id: "S2", document: pdf }
      ]
    };
    const branch = row(91, 14.3, "branch", "at_maturity", 50000);
    const online = row(91, 14.1, "online", "at_maturity", 50000);
    const atm = row(91, 14.1, "atm", "at_maturity", 10000);
    expect(rateMatrixBlockers(card("Мой доход", [branch, online, atm]), doc)).toEqual([]);
    for (const openingChannel of ["branch", "online", "any"] as const) {
      expect(
        rateMatrixBlockers(card("Мой доход", [branch, online, { ...atm, openingChannel }]), doc)
      ).toEqual([expect.stringContaining("S2 покрыта не полностью (1 из 1)")]);
    }
    expect(rateMatrixBlockers(card("Мой доход", [branch, atm]), doc)).toEqual([
      expect.stringContaining("S1 покрыта не полностью (1 из 2)")
    ]);
  });

  it("keeps currency tabs and repeated terms separate", () => {
    const html = document(
      "html",
      `# Вклад «Оптимальный»
Сумма Вклада, ₽
#### от 100 000
91 день
12,00%
181 день
12,50%
Сумма Вклада, $
#### от 1 000
91 день
0,01%
181 день
0,01%`
    );
    const first = row(91, 0.01, "any", "monthly", 1000);
    const usd = { ...card("Оптимальный", [first]), currencyCode: "USD" };
    expect(rateMatrixBlockers(usd, html)).toEqual([
      expect.stringContaining("181 дн. / от 1000 USD / 0.01%")
    ]);
    expect(
      rateMatrixBlockers({ ...usd, rates: [first, { ...first, termFromDays: 181 }] }, html)
    ).toEqual([]);
  });
});
