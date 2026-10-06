import type {
  AiAuditComparison,
  AiAuditStatusResponse
} from "@bank-scanner/contracts/ai-rate-auditor";

export function canApplyComparison(c: AiAuditComparison): boolean {
  if (
    c.application ||
    c.status !== "mismatch" ||
    c.unit !== "percent" ||
    typeof c.after !== "number" ||
    !Number.isFinite(c.after) ||
    c.after < 0 ||
    c.after > 100 ||
    !c.sourceId ||
    !c.sourceQuote ||
    !/^(rate|tier|period):/.test(c.id)
  )
    return false;
  try {
    return JSON.parse(c.context).durationMode !== "cbr";
  } catch {
    return false;
  }
}

export function canApplySingleChange(c: AiAuditComparison): boolean {
  if (c.application || !["mismatch", "unverified"].includes(c.status)) return false;
  if (c.unit === "percent") {
    return (
      typeof c.after === "number" &&
      Number.isFinite(c.after) &&
      c.after >= 0 &&
      c.after <= 100
    );
  }
  if (c.unit === "text") {
    return typeof c.after === "string" && c.after.trim().length > 0;
  }
  return true;
}

export function canRemoveCondition(c: AiAuditComparison): boolean {
  if (c.application) return false;
  return c.id.startsWith("condition:") || c.id.startsWith("condition_title:");
}

export function canDismissComparison(c: AiAuditComparison): boolean {
  if (c.application) return false;
  return c.status === "mismatch" || c.status === "unverified";
}


export function pendingRateApplications(status: AiAuditStatusResponse | null) {
  return (status?.deposits ?? []).flatMap((deposit) => {
    const verdict = deposit.lastResult;
    if (!verdict) return [];
    const run = status?.history.find((r) =>
      r.items.some(
        (i) =>
          i.offerPublicId === deposit.offerPublicId && i.verdict.checkedAt === verdict.checkedAt
      )
    );
    if (!run || run.status === "running") return [];
    if (verdict.cardPlan) {
      if (
        verdict.cardPlan.application ||
        !verdict.cardPlan.autoEligible ||
        (!verdict.cardPlan.changes.length && !verdict.comparisons?.some(canApplyComparison))
      )
        return [];
      return [
        {
          runId: run.id,
          offerPublicId: deposit.offerPublicId,
          targetId: "card",
          label: `${deposit.bankName} / ${deposit.productName}: вся карточка`
        }
      ];
    }
    return (verdict.comparisons ?? []).filter(canApplyComparison).map((comparison) => ({
      runId: run.id,
      offerPublicId: deposit.offerPublicId,
      targetId: comparison.id,
      label: `${deposit.bankName} / ${deposit.productName}: ${comparison.label}`
    }));
  });
}
