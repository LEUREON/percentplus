import { describe, expect, it } from "vitest";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import type { AiAuditComparison } from "@bank-scanner/contracts/ai-rate-auditor";
import {
  buildRateAuditTargets,
  assertOnlyRateChanges,
  rateUpdateReason
} from "./rate-only-policy.js";
import { applyComparedRate } from "./apply-rate.js";
import { parseRateVerdict } from "./rate-verdict.js";
import { conditionAuditTargets } from "./condition-audit.js";
import { parseEditorValues } from "../crm-catalog/product-editor.input.js";

const values = {
  productType: "deposit",
  currencyCode: "RUB",
  name: "Linked deposit",
  rates: [
    {
      id: "cbr:row",
      variantName: "От ставки ЦБ",
      rateKind: "base",
      durationMode: "cbr",
      ratePercent: 17,
      cbrOffset: 3,
      termFromDays: 730,
      amountFrom: 100000,
      descriptions: {},
      conditions: [{ id: "one", title: "Условие", description: "Зависит от ставки ЦБ" }]
    }
  ],
  conditions: { enabled: false, items: [] }
} as unknown as ProductEditorValues;
function checked(
  after = 2,
  quote = "КС + 2%",
  sourceText = quote,
  patch = {},
  incomplete = false
): AiAuditComparison {
  const targets = buildRateAuditTargets([], { editorValues: values });
  return parseRateVerdict(
    JSON.stringify({
      complete: true,
      comparisons: [
        {
          targetId: targets[0]!.id,
          after,
          status: "mismatch",
          confidence: "high",
          comparable: true,
          sourceId: "S1",
          sourceQuote: quote,
          explanation: "",
          ...patch
        }
      ]
    }),
    targets,
    [{ id: "S1", text: sourceText, visual: false }],
    incomplete
  ).comparisons[0]!;
}
describe("CBR offset audit and targeted application", () => {
  it("compares the bank offset rather than the nominal rate and links the written conditions", () => {
    const targets = buildRateAuditTargets([], { editorValues: values });
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ id: "cbr:cbr:row", before: 3, kind: "cbr_offset" });
    expect(conditionAuditTargets(values, targets)[0]?.rateIds).toEqual([targets[0]!.id]);
  });
  it("applies +3 → +2 and recalculates 17% → 16% without changing conditions or the formula type", () => {
    const snapshot = structuredClone(values);
    const comparison = checked();
    expect(rateUpdateReason(comparison)).toBeNull();
    const after = applyComparedRate(values, comparison);
    expect(after.rates[0]).toMatchObject({ cbrOffset: 2, ratePercent: 16, durationMode: "cbr" });
    expect(values).toEqual(snapshot);
    expect(() => assertOnlyRateChanges(values, after, comparison)).not.toThrow();
    expect(() => assertOnlyRateChanges(values, after)).toThrow();
    after.rates[0]!.conditions![0]!.description = "Model changed text";
    expect(() => assertOnlyRateChanges(values, after, comparison)).toThrow();
  });
  it("preserves the sign when changing a premium to a discount", () => {
    const comparison = checked(-0.4, "Ключевая ставка Банка России минус 0,4 п.п.");
    expect(comparison).toMatchObject({ status: "mismatch", after: -0.4, evidenceVerified: true });
    expect(applyComparedRate(values, comparison).rates[0]).toMatchObject({
      cbrOffset: -0.4,
      ratePercent: 13.6
    });
  });
  it("detects small offset changes rather than rounding them away", () => {
    const comparison = checked(3.001, "КС + 3,001%");
    expect(comparison.status).toBe("mismatch");
    expect(applyComparedRate(values, comparison).rates[0]).toMatchObject({
      cbrOffset: 3.001,
      ratePercent: 17.001
    });
  });
  it("preserves all other fields through the editor publication parser", () => {
    const operation = { enabled: false, text: "", hasConditions: false, conditions: "" };
    const published = parseEditorValues({
      ...values,
      schemaVersion: 1,
      bankPublicId: "",
      openingChannel: "any",
      minAmountOnline: null,
      minAmountBranch: null,
      operations: { replenishment: operation, withdrawal: operation, renewal: operation },
      earlyClosure: { kind: "recalculate", rate: 0.01, rateInput: "0,01", descriptions: {} },
      rates: [
        {
          ...values.rates[0],
          termMode: "exact",
          termToDays: null,
          amountTo: null,
          calculationDays: 365,
          includeCapitalization: false,
          capitalizationFrequency: "monthly",
          customTitle: "",
          titles: {},
          manualReturn: null
        }
      ]
    });
    const targets = buildRateAuditTargets([], { editorValues: published });
    const comparison = { ...checked(), ...targets[0]! };
    const parsed = parseEditorValues(applyComparedRate(published, comparison));
    expect(parsed.rates[0]).toMatchObject({ cbrOffset: 2, ratePercent: 16 });
    expect(() => assertOnlyRateChanges(published, parsed, comparison)).not.toThrow();
  });
  it("does not change an offset when only the nominal rate changed or proof is incomplete", () => {
    for (const comparison of [
      checked(2, "Ставка 16%, ЦБ 14%"),
      checked(2, "КС - 2%"),
      checked(2, "КС + 2%", "Different source"),
      checked(2, "КС + 2%", "КС + 2%", { comparable: false }),
      checked(2, "КС + 2%", "КС + 2%", { confidence: "medium" }),
      checked(2, "КС + 2%", "КС + 2%", {}, true)
    ]) {
      expect(comparison.status).toBe("unverified");
      expect(() => applyComparedRate(values, comparison)).toThrow();
    }
    expect(checked(3, "КС + 3% и итоговая ставка 16%").status).toBe("matched");
  });
  it("rejects stale offsets, changed terms, guessed base rates and mutation of another formula", () => {
    const comparison = checked();
    for (const change of [
      (copy: ProductEditorValues) => {
        copy.rates[0]!.cbrOffset = 4;
      },
      (copy: ProductEditorValues) => {
        copy.rates[0]!.termFromDays = 365;
      }
    ]) {
      const copy = structuredClone(values);
      change(copy);
      expect(() => applyComparedRate(copy, comparison)).toThrow("изменились после анализа");
    }
    const emptyBase = structuredClone(values);
    emptyBase.rates[0]!.ratePercent = 0;
    expect(() => applyComparedRate(emptyBase, checked())).toThrow("Не удалось определить");
    const next = applyComparedRate(values, comparison);
    next.rates.push({ ...next.rates[0]!, id: "other" });
    expect(() => assertOnlyRateChanges(values, next, comparison)).toThrow();
    const forged = { ...comparison, sourceQuote: "Ставка 16% годовых" };
    expect(() => applyComparedRate(values, forged)).toThrow("Надбавка ЦБ не подтверждена");
  });
});
