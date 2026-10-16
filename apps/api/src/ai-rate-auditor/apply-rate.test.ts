import { describe, expect, it } from "vitest";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import type { AiAuditComparison } from "@bank-scanner/contracts/ai-rate-auditor";
import { applyComparedRate } from "./apply-rate.js";
import { buildAuditTargets } from "./audit-targets.js";
const values = {
  currencyCode: "RUB",
  productType: "deposit",
  rates: [
    {
      id: "base:row",
      rateKind: "base",
      ratePercent: 10,
      durationMode: "all",
      tiers: [{ id: "tier:x", ratePercent: 11, amountFrom: 100000 }]
    },
    {
      id: "intro",
      rateKind: "new_customer",
      durationMode: "periods",
      periods: [
        { id: "p:1", rateSource: "fixed", ratePercent: 14, unit: "months", duration: 2 },
        { id: "p:2", rateSource: "row", sourceRowId: "base:row", unit: "remainder" }
      ]
    }
  ]
} as unknown as ProductEditorValues;
function comparison(id: string): AiAuditComparison {
  return {
    ...buildAuditTargets([], { editorValues: values }).find((t) => t.id === id)!,
    status: "mismatch",
    confidence: "high",
    comparable: true,
    evidenceVerified: true,
    after: 12.75,
    sourceId: "S1",
    sourceQuote: "Ставка 12,75%",
    explanation: "Confirmed"
  };
}
describe("targeted rate application", () => {
  it.each(["rate:base:row", "tier:base:row:tier:x", "period:intro:p:1"])(
    "applies only target %s without mutating input",
    (id) => {
      const before = structuredClone(values);
      const updated = applyComparedRate(values, comparison(id));
      const previous = buildAuditTargets([], { editorValues: values });
      const targets = buildAuditTargets([], { editorValues: updated });
      expect(targets.find((t) => t.id === id)?.before).toBe(12.75);
      expect(targets.filter((t) => t.id !== id)).toEqual(previous.filter((t) => t.id !== id));
      expect(values).toEqual(before);
    }
  );
  it.each([
    { status: "unverified" },
    { unit: "text" },
    { after: NaN },
    { after: 101 },
    { sourceId: null },
    { sourceQuote: "" }
  ])("rejects unsupported evidence %j", (patch) => {
    expect(() =>
      applyComparedRate(values, { ...comparison("rate:base:row"), ...patch } as AiAuditComparison)
    ).toThrow();
  });
  it("rejects stale context even when the old rate is unchanged", () => {
    const changed = structuredClone(values);
    changed.currencyCode = "USD";
    expect(() => applyComparedRate(changed, comparison("rate:base:row"))).toThrow(
      "изменились после анализа"
    );
  });
  it("does not replace a CBR-linked formula", () => {
    const linked = structuredClone(values);
    linked.rates[0]!.durationMode = "cbr";
    const target = buildAuditTargets([], { editorValues: linked }).find(
      (t) => t.id === "rate:base:row"
    )!;
    expect(() =>
      applyComparedRate(linked, { ...comparison(target.id), context: target.context })
    ).toThrow("Запустите новую проверку надбавки");
  });
});
