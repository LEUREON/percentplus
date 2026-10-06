import { describe, expect, it } from "vitest";
import type {
  AiAuditComparison,
  AiAuditStatusResponse
} from "@bank-scanner/contracts/ai-rate-auditor";
import { canApplyComparison, canApplySingleChange, pendingRateApplications } from "./ai-rate-application";

const comparison: AiAuditComparison = {
  id: "rate:base",
  label: "Базовая",
  kind: "base_rate",
  unit: "percent",
  before: 10,
  after: 12,
  status: "mismatch",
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
      { context: "unreadable" }
    ])
      expect(canApplyComparison({ ...comparison, ...patch } as AiAuditComparison)).toBe(false);
  });

  it("selects only latest report targets across deposits, without already applied rates", () => {
    const old = { checkedAt: "old", comparisons: [comparison] };
    const latest = {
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
    expect(pendingRateApplications(status).map((p) => p.targetId)).toEqual(["card"]);
    verdict.cardPlan.autoEligible = false;
    expect(pendingRateApplications(status)).toEqual([]);
    verdict.cardPlan.autoEligible = true;
    verdict.cardPlan.application = { appliedAt: "now", appliedBy: "test" };
    expect(pendingRateApplications(status)).toEqual([]);
  });
});

describe("single change application check", () => {
  it("allows applying text and conditions changes manually if not applied", () => {
    expect(canApplySingleChange(comparison)).toBe(true);
    expect(
      canApplySingleChange({
        ...comparison,
        unit: "text",
        before: "first-rate",
        after: "Без надбавки"
      })
    ).toBe(true);
    expect(
      canApplySingleChange({
        ...comparison,
        application: { appliedAt: "now", appliedBy: "test" }
      })
    ).toBe(false);
    expect(
      canApplySingleChange({
        ...comparison,
        status: "matched"
      })
    ).toBe(false);
  });
});
