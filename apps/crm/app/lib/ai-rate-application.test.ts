import { describe, expect, it } from "vitest";
import type {
  AiAuditComparison,
  AiAuditStatusResponse
} from "@bank-scanner/contracts/ai-rate-auditor";
import { canApplyComparison, pendingRateApplications } from "./ai-rate-application";

const comparison: AiAuditComparison = {
  id: "rate:base",
  label: "Базовая",
  kind: "base_rate",
  unit: "percent",
  before: 10,
  after: 12,
  status: "mismatch",
  confidence: "high",
  comparable: true,
  evidenceVerified: true,
  context: "{}",
  sourceId: "S1",
  sourceQuote: "Ставка 12%",
  explanation: "Ставка изменилась"
};

describe("bulk rate application selection", () => {
  it("excludes applied, uncertain, text, unsupported and unproven changes", () => {
    expect(canApplyComparison(comparison)).toBe(true);
    for (const patch of [
      { application: { appliedAt: "now", appliedBy: "test" } },
      { status: "unverified" },
      { status: "matched" },
      { unit: "text" },
      { after: null },
      { after: "12" },
      { after: NaN },
      { after: 101 },
      { after: -1 },
      { sourceId: null },
      { sourceQuote: "" },
      { id: "band:old" },
      { context: '{"durationMode":"cbr"}' },
      { context: "unreadable" },
      { confidence: "medium" },
      { comparable: false },
      { evidenceVerified: false }
    ])
      expect(canApplyComparison({ ...comparison, ...patch } as AiAuditComparison)).toBe(false);
  });

  it("selects only latest report targets across deposits, without already applied rates", () => {
    const old = { scope: "rates_only", checkedAt: "old", comparisons: [comparison] };
    const latest = {
      scope: "rates_only",
      checkedAt: "new",
      comparisons: [
        comparison,
        {
          ...comparison,
          id: "rate:applied",
          application: { appliedAt: "now", appliedBy: "test" }
        }
      ]
    };
    const status = {
      deposits: [
        { offerPublicId: "one", bankName: "Банк", productName: "Вклад", lastResult: latest },
        { offerPublicId: "two", lastResult: old },
        { offerPublicId: "three", lastResult: latest }
      ],
      history: [
        { id: "old-run", status: "completed", items: [{ offerPublicId: "one", verdict: old }] },
        { id: "new-run", status: "completed", items: [{ offerPublicId: "one", verdict: latest }] },
        {
          id: "active-run",
          status: "running",
          items: [{ offerPublicId: "three", verdict: latest }]
        }
      ]
    } as unknown as AiAuditStatusResponse;
    expect(pendingRateApplications(status)).toEqual([
      {
        runId: "new-run",
        offerPublicId: "one",
        targetId: "rate:base",
        label: "Банк / Вклад: Базовая"
      }
    ]);
    expect(pendingRateApplications(null)).toEqual([]);
    const verdict = status.deposits[0]!.lastResult!;
    verdict.cardPlan = {
      snapshotHash: "test",
      changes: [],
      complete: true,
      autoEligible: true,
      warnings: []
    };
    expect(pendingRateApplications(status).map((p) => p.targetId)).toEqual(["rate:base"]);
    verdict.cardPlan.autoEligible = false;
    expect(pendingRateApplications(status).map((p) => p.targetId)).toEqual(["rate:base"]);
    verdict.cardPlan.autoEligible = true;
    verdict.cardPlan.application = { appliedAt: "now", appliedBy: "test" };
    expect(pendingRateApplications(status).map((p) => p.targetId)).toEqual(["rate:base"]);
  });
});

describe("single change application check", () => {
  it("permits a fixed-value table only with the correct term, bounds and a verified source definition", () => {
    const offset: AiAuditComparison = {
      ...comparison,
      id: "cbr:base",
      kind: "cbr_offset",
      before: 3,
      after: 2,
      context: JSON.stringify({
        durationMode: "cbr",
        cbrOffset: 3,
        currency: "RUB",
        termFromDays: 1095,
        termToDays: 1095,
        amountFrom: 100000,
        amountTo: 15000000
      }),
      sourceQuote:
        "Размер фиксированного значения\n| | 731 день | 1095 дней |\n| --- | --- | --- |\n| от 100 000 ₽ до 15 000 000 ₽ | 1% | 2% |",
      cbrFormulaEvidence: {
        sourceId: "S2",
        sourceQuote: "Ключевая ставка Банка России + фиксированное значение."
      }
    };
    expect(canApplyComparison(offset)).toBe(true);
    for (const patch of [
      { cbrFormulaEvidence: undefined },
      { cbrFormulaEvidence: { sourceId: "", sourceQuote: offset.cbrFormulaEvidence!.sourceQuote } },
      { after: 1 },
      { evidenceVerified: false },
      { status: "unverified" }
    ])
      expect(canApplyComparison({ ...offset, ...patch } as AiAuditComparison)).toBe(false);
  });
  it("permits signed CBR offsets with explicit formula proof, while retaining the block on old total-rate reports", () => {
    const offset: AiAuditComparison = {
      ...comparison,
      id: "cbr:base",
      kind: "cbr_offset",
      before: 3,
      after: -0.4,
      context: JSON.stringify({ durationMode: "cbr", cbrOffset: 3 }),
      sourceQuote: "КС минус 0,4 п.п."
    };
    expect(canApplyComparison(offset)).toBe(true);
    for (const patch of [
      { sourceQuote: "Итоговая ставка 13,6%" },
      { sourceQuote: "КС + 0,4 п.п." },
      { context: '{"durationMode":"all"}' },
      { after: -101 },
      { kind: "base_rate" },
      { before: 2 }
    ])
      expect(canApplyComparison({ ...offset, ...patch } as AiAuditComparison)).toBe(false);
    expect(canApplyComparison({ ...comparison, context: '{"durationMode":"cbr"}' })).toBe(false);
  });
  it("applies confirmed numerical rates only, even for manual actions", () => {
    expect(canApplyComparison(comparison)).toBe(true);
    expect(
      canApplyComparison({
        ...comparison,
        unit: "text",
        before: "first-rate",
        after: "Без надбавки"
      })
    ).toBe(false);
    expect(
      canApplyComparison({
        ...comparison,
        application: { appliedAt: "now", appliedBy: "test" }
      })
    ).toBe(false);
    expect(
      canApplyComparison({
        ...comparison,
        status: "matched"
      })
    ).toBe(false);
  });
});
