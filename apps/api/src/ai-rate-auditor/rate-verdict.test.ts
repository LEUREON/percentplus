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

function comparison(sourceQuote = tariff, after = 11.5, scope = context) {
  const target: AiAuditTarget = {
    id: "rate:91", label: "91 день", kind: "base_rate", unit: "percent",
    before: 11.5, context: JSON.stringify(scope)
  };
  const raw = JSON.stringify({ complete: true, comparisons: [{
    targetId: target.id, status: "matched", confidence: "high", comparable: true,
    after, sourceId: "S1", sourceQuote
  }] });
  return parseRateVerdict(raw, [target], [{ id: "S1", text: tariff, visual: false }]).comparisons[0];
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
});
