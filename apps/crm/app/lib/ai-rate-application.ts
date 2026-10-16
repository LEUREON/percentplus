import type {
  AiAuditComparison,
  AiAuditStatusResponse
} from "@bank-scanner/contracts/ai-rate-auditor";
import { cbrOffsetEvidence } from "@bank-scanner/contracts/ai-rate-auditor";
export function canApplyComparison(c: AiAuditComparison): boolean {
  if (
    c.application ||
    c.status !== "mismatch" ||
    c.unit !== "percent" ||
    c.confidence !== "high" ||
    c.comparable !== true ||
    c.evidenceVerified !== true ||
    typeof c.after !== "number" ||
    !Number.isFinite(c.after) ||
    c.after < (c.kind === "cbr_offset" ? -100 : 0) ||
    c.after > 100 ||
    !c.sourceId ||
    !c.sourceQuote.trim() ||
    !/^(rate|tier|period|cbr):/.test(c.id)
  )
    return false;
  try {
    const context = JSON.parse(c.context);
    if (c.kind === "cbr_offset" || c.id.startsWith("cbr:"))
      return (
        c.kind === "cbr_offset" &&
        c.id.startsWith("cbr:") &&
        context.durationMode === "cbr" &&
        context.cbrOffset === c.before &&
        cbrOffsetEvidence(
          c.sourceQuote,
          c.after,
          c.cbrFormulaEvidence?.sourceId
            ? {
                context: c.context,
                formulaQuote: c.cbrFormulaEvidence.sourceQuote
              }
            : undefined
        )
      );
    return context.durationMode !== "cbr";
  } catch {
    return false;
  }
}
export function pendingRateApplications(status: AiAuditStatusResponse | null) {
  return (status?.deposits ?? []).flatMap((deposit) => {
    const verdict = deposit.lastResult;
    if (!verdict || verdict.scope !== "rates_only") return [];
    const run = status?.history.find((r) =>
      r.items.some(
        (i) =>
          i.offerPublicId === deposit.offerPublicId && i.verdict.checkedAt === verdict.checkedAt
      )
    );
    if (!run || run.status === "running") return [];
    return (verdict.comparisons ?? []).filter(canApplyComparison).map((c) => ({
      runId: run.id,
      offerPublicId: deposit.offerPublicId,
      targetId: c.id,
      label: `${deposit.bankName} / ${deposit.productName}: ${c.label}`
    }));
  });
}
