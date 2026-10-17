import { randomUUID } from "node:crypto";
import { transferValues } from "../../crm-offers/fixtures/transfer-values.js";
import type { ParsedDocumentResult } from "../document-parser.service.js";
export function productDraftFixture() {
  const original = transferValues(randomUUID());
  const text =
    "Тестовый счёт. Базовая ставка 11,75% годовых. На минимальный остаток 12,75%. Новым клиентам 13% на 2 календарных месяца, затем базовая ставка. Ставка ЦБ минус 0,4%: текущая ставка 13,6%. Выплата за календарный месяц. Сумма от 10 000 рублей. Пополнение доступно. При закрытии проценты сохраняются.";
  const doc: ParsedDocumentResult = {
    text,
    format: "text",
    rawBytesSize: 1000,
    extractedLength: text.length,
    tablesFound: 0,
    sources: [
      { id: "S1", title: "Условия счёта", url: "https://bank.example/product", status: "loaded" }
    ]
  };
  const answer = {
    values: structuredClone(original),
    warnings: [] as string[],
    evidence: original.rates.map((row) => ({
      section: `rates:${row.id}`,
      sourceId: "S1",
      quote: text
    }))
  };
  return { original, doc, answer };
}
