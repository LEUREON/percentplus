import { describe, expect, it } from "vitest";
import type { AiAuditTarget } from "@bank-scanner/contracts/ai-rate-auditor";
import { parseRateVerdict } from "./rate-verdict.js";

const tariff = [
  "Годовая процентная ставка (в %) (Минимальная гарантированная ставка)",
  "Срок вклада в днях",
  "91 181 367",
  "Рубли от 50 000 11,50 11,70 11,00"
].join("\n");
const context = {
  productType: "deposit", currency: "RUB", termFromDays: 91, termToDays: 91,
  amountFrom: 50_000, amountTo: null, durationMode: "all"
};

function comparison(sourceQuote = tariff, after = 11.5, scope: object = context, source = tariff,
  kind: AiAuditTarget["kind"] = "base_rate") {
  const target: AiAuditTarget = {
    id: "rate:91", label: "91 день", kind, unit: "percent",
    before: after, context: JSON.stringify(scope)
  };
  const raw = JSON.stringify({ complete: true, comparisons: [{
    targetId: target.id, status: "matched", confidence: "high", comparable: true,
    after, sourceId: "S1", sourceQuote
  }] });
  return parseRateVerdict(raw, [target], [{ id: "S1", text: source, visual: false }]).comparisons[0];
}

describe("rates without percent signs inside tariff cells", () => {
  it("verifies the exact amount row and term column under the percent heading", () => {
    expect(comparison()).toMatchObject({ status: "matched", evidenceVerified: true });
  });

  it("rejects another term, a different amount, a missing heading and rearranged row boundaries", () => {
    for (const result of [
      comparison(tariff, 11.7),
      comparison(tariff, 11.5, { ...context, amountFrom: 100_000 }),
      comparison(tariff.split("\n").slice(1).join("\n")),
      comparison(tariff.replace("91 181 367\n", "91 181 367 "))
    ]) {
      expect(result).toMatchObject({ status: "unverified", evidenceVerified: false });
    }
  });

  it("finds the correct term and variant from a paired tariff row in the original PDF text", () => {
    const row = "Рубли 300 000 10 000 000 14,10 13,80 14,30 13,90 14,00 13,30";
    const source = [
      "где S – сумма банковского вклада «Вклад в Победу» на момент открытия",
      "Валюта Минимальная Максимальная Годовая процентная ставка (в %)",
      "-- 2 of 23 --", "вклада сумма", "вклада", "сумма", "вклада",
      "Срок вклада в днях", "91 181 367",
      "Повышенная", "ставка", "Базовая", "ставка*",
      "Повышенная", "ставка", "Базовая", "ставка*",
      "Повышенная", "ставка Базовая ставка*", row
    ].join("\n");
    const scope = { ...context, productName: "Вклад «Вклад в Победу»", amountFrom: 300_000,
      amountTo: 10_000_000, rateKind: "base" };
    const audit = (after: number, patch = {}, text = source) =>
      comparison(row, after, { ...scope, ...patch }, text, "conditional_rate");
    expect(audit(13.8)).toMatchObject({ status: "matched", evidenceVerified: true });
    expect(audit(14.1, { rateKind: "conditional" })).toMatchObject({ status: "matched" });
    for (const result of [
      audit(14.1), audit(13.9), audit(13.8, { amountTo: 9_000_000 }),
      audit(13.8, { productName: "Другой вклад" }), audit(13.8, {}, `${source}\n${row}`)
    ]) expect(result).toMatchObject({ status: "unverified", evidenceVerified: false });
  });
});
