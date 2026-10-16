import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { AiAuditTarget } from "@bank-scanner/contracts/ai-rate-auditor";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { parseRateVerdict } from "./rate-verdict.js";
import {
  rateUpdateReason,
  assertOnlyRateChanges,
  buildRateAuditTargets
} from "./rate-only-policy.js";
import { applyComparedRate } from "./apply-rate.js";
import { conditionAuditTargets } from "./condition-audit.js";

// Reduced replay of the failing report: real model answer, table and separately confirmed formula.
const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/cbr-fixed-table.json", import.meta.url), "utf8")
) as {
  targets: AiAuditTarget[];
  answer: {
    complete: boolean;
    comparisons: Record<string, unknown>[];
    conditionChecks: Record<string, unknown>[];
  };
  sources: { id: string; text: string; visual: boolean }[];
};
const parse = (sources = fixture.sources, incomplete = false, answer = fixture.answer) =>
  parseRateVerdict(JSON.stringify(answer), fixture.targets, sources, incomplete);
describe("real fixed-value CBR report regression", () => {
  it("recognizes six unchanged offsets and the confirmed +3 → +2 change", () => {
    const verdict = parse();
    expect(verdict).toMatchObject({
      status: "mismatch",
      coverage: { total: 7, verified: 7, changed: 1, unverified: 0 }
    });
    expect(
      verdict.comparisons.slice(0, 6).every((comparison) => comparison.status === "matched")
    ).toBe(true);
    const comparison = verdict.comparisons[6]!;
    expect(comparison).toMatchObject({
      before: 3,
      after: 2,
      status: "mismatch",
      evidenceVerified: true,
      cbrFormulaEvidence: { sourceId: "S5", sourceQuote: fixture.sources[1]!.text }
    });
    expect(rateUpdateReason(comparison)).toBeNull();
  });
  it("applies a confirmed table value without changing the stored conditions", () => {
    const target = fixture.targets[6]!;
    const context = JSON.parse(target.context);
    const values = {
      productType: "deposit",
      currencyCode: "RUB",
      minAmountOnline: 100000,
      minAmountBranch: 100000,
      openingChannel: "any",
      conditions: { enabled: false, items: [] },
      rates: [
        {
          id: "term-1095",
          rateKind: "conditional",
          durationMode: "cbr",
          termMode: "exact",
          termFromDays: context.termFromDays,
          termToDays: context.termToDays,
          amountFrom: context.amountFrom,
          amountTo: context.amountTo,
          ratePercent: 17,
          cbrOffset: 3,
          conditions: [
            { id: "one", title: "Зависит от ставки ЦБ", description: fixture.sources[1]!.text }
          ]
        }
      ]
    } as unknown as ProductEditorValues;
    const targets = buildRateAuditTargets([], { editorValues: values });
    const verdict = parseRateVerdict(
      JSON.stringify(fixture.answer),
      targets,
      fixture.sources,
      false,
      conditionAuditTargets(values, targets)
    );
    expect(verdict.conditionReview).toMatchObject({ matched: 1, changed: 0, unverified: 0 });
    const applied = applyComparedRate(values, verdict.comparisons[0]!);
    expect(applied.rates[0]).toMatchObject({ ratePercent: 16, cbrOffset: 2 });
    expect(applied.rates[0]!.conditions).toEqual(values.rates[0]!.conditions);
    expect(() => assertOnlyRateChanges(values, applied, verdict.comparisons[0])).not.toThrow();
  });
  it("rejects a missing formula, absent table citation, incomplete sources and a wrong term value", () => {
    for (const verdict of [
      parse([fixture.sources[0]!]),
      parse([fixture.sources[1]!]),
      parse(fixture.sources, true)
    ]) {
      expect(verdict.coverage).toMatchObject({ verified: 0, unverified: 7 });
      expect(verdict.comparisons.every((comparison) => rateUpdateReason(comparison) !== null)).toBe(
        true
      );
    }
    const answer = structuredClone(fixture.answer);
    answer.comparisons[6]!.after = 1; // 1% belongs to 731 days, not 1095.
    expect(parse(fixture.sources, false, answer).comparisons[6]!.status).toBe("unverified");
  });
  it("retains the manual condition gate and the automatic rate-only mode", () => {
    const conditions = [
      {
        id: "C1",
        label: "CBR",
        before: fixture.sources[1]!.text,
        rateIds: fixture.targets.map((target) => target.id)
      }
    ];
    const answer = structuredClone(fixture.answer);
    answer.conditionChecks[0]!.status = "mismatch";
    const manual = parseRateVerdict(
      JSON.stringify(answer),
      fixture.targets,
      fixture.sources,
      false,
      conditions
    );
    expect(manual.comparisons.every((comparison) => comparison.status === "unverified")).toBe(true);
    expect(parse(fixture.sources, false, answer).coverage).toMatchObject({
      verified: 7,
      changed: 1
    });
  });
});
