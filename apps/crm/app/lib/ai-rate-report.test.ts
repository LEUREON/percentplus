import { describe, expect, it } from "vitest";
import type { AiAuditComparison, AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";
import {
  rateReportSummary,
  auditResultName,
  conditionReviewNeedsAttention
} from "./ai-rate-report";

const row: AiAuditComparison = {
  id: "rate:base",
  label: "180 дней",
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
const verdict = (
  comparisons: AiAuditComparison[],
  patch: Partial<AiAuditVerdict> = {}
): AiAuditVerdict => ({
  scope: "rates_only",
  status: "mismatch",
  currentRate: 10,
  detectedRate: 12,
  difference: 2,
  confidence: "high",
  summary: "Проверено",
  recommendation: "Добавьте новый срок: 365 дней",
  sourceQuote: "",
  conditionsFound: "",
  sourceType: "url",
  sourceName: "Банк",
  checkedAt: "2026-10-09T12:00:00Z",
  durationMs: 1000,
  comparisons,
  ...patch
});

describe("saved rate report summary", () => {
  it("counts applied changes as part of found changes and keeps unconfirmed rows separate", () => {
    const report = rateReportSummary(
      verdict([
        row,
        { ...row, id: "rate:matched", status: "matched", after: 10 },
        { ...row, id: "rate:applied", application: { appliedAt: "now", appliedBy: "Редактор" } },
        {
          ...row,
          id: "rate:unknown",
          status: "unverified",
          after: null,
          notAppliedReason: "Другой срок"
        },
        { ...row, id: "conditions", unit: "text", before: "a", after: "b" }
      ])
    );
    expect(report.counts).toEqual({ total: 4, matched: 1, changed: 2, applied: 1, unverified: 1 });
    expect(report.recommendations).toHaveLength(2);
    expect(report.recommendations[1]?.text).toBe("Другой срок");
    expect(JSON.stringify(report)).not.toContain("365 дней");
  });

  it("never recommends applying formulas, uncertain comparisons or a failed publication", () => {
    for (const patch of [
      { context: '{"durationMode":"cbr"}', notAppliedReason: "Формула ЦБ не меняется" },
      { confidence: "medium", notAppliedReason: "Недостаточная уверенность" },
      { applicationError: "Публикация не удалась" }
    ] as Partial<AiAuditComparison>[]) {
      const report = rateReportSummary(verdict([{ ...row, ...patch }]));
      expect(report.recommendations[0]?.title).not.toContain("проверьте изменение");
      expect(report.recommendations[0]?.text).toBe(
        patch.applicationError ?? patch.notAppliedReason
      );
    }
  });

  it("does not report success on missing rows, errors or legacy reports", () => {
    const legacy = verdict([row]);
    delete legacy.scope;
    for (const result of [
      verdict([], { status: "error", error: "Некорректный JSON" }),
      verdict([], { status: "matched" }),
      legacy,
      verdict([{ ...row, status: "matched" }], {
        coverage: { total: 3, verified: 1, changed: 0, unverified: 2 }
      })
    ]) {
      expect(rateReportSummary(result).recommendations[0]?.tone).toBe("warning");
      expect(JSON.stringify(rateReportSummary(result))).not.toContain("Изменения не требуются");
    }
    expect(
      rateReportSummary(verdict([row], { status: "error", error: "Ошибка" })).recommendations.some(
        (r) => r.title.includes("проверьте изменение")
      )
    ).toBe(false);
  });

  it("reports unchanged and already applied rates without asking to apply again", () => {
    expect(
      rateReportSummary(verdict([{ ...row, status: "matched" }])).recommendations[0]?.title
    ).toBe("Изменения не требуются");
    expect(
      rateReportSummary(verdict([{ ...row, application: { appliedAt: "now", appliedBy: "test" } }]))
        .recommendations[0]?.title
    ).toBe("Подтверждённые изменения применены");
  });

  it("explains uncertainty without presenting it as a transport or model failure", () => {
    const report = rateReportSummary(
      verdict(
        [
          { ...row, status: "unverified", after: null, notAppliedReason: "В источнике другой срок" }
        ],
        { status: "error" }
      )
    );
    expect(report.recommendations).toHaveLength(1);
    expect(report.recommendations[0]?.title).toContain("проверьте вручную");
    expect(report.recommendations[0]?.text).toBe("В источнике другой срок");
  });

  it("surfaces unavailable sources alongside successful comparisons", () => {
    const report = rateReportSummary(
      verdict([{ ...row, status: "matched" }], {
        sources: [
          {
            id: "S1",
            url: "https://bank.example",
            title: "Тариф",
            status: "failed",
            error: "Таймаут"
          }
        ]
      })
    );
    expect(report.recommendations[1]?.text).toContain("Не удалось прочитать источники: 1");
  });

  it("shows condition issues even when all numerical rates match, without recommending changes to parameters", () => {
    const result = verdict([{ ...row, status: "matched" }], {
      status: "matched",
      conditionReview: {
        total: 1,
        matched: 0,
        changed: 1,
        unverified: 0,
        skipped: 0,
        checks: [
          {
            id: "C1",
            label: "Новые деньги",
            before: "30 дней",
            rateIds: [row.id],
            status: "mismatch",
            sourceId: "S1",
            sourceQuote: "90 дней",
            explanation: "В тарифе период 90 дней; проверьте условие вручную"
          }
        ]
      }
    });
    const report = rateReportSummary(result);
    expect(report.counts.matched).toBe(1);
    expect(conditionReviewNeedsAttention(result)).toBe(true);
    expect(auditResultName(result)).toBe("Проверьте условия");
    expect(report.recommendations).toHaveLength(1);
    expect(report.recommendations[0]?.text).toContain("90 дней");
    expect(report.recommendations[0]?.title).toContain("расхождение в условии");
  });
});
