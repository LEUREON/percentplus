import type { AiAuditTarget, AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import {
  CONDITION_CHECK_SCHEMA,
  conditionAuditTargets,
  conditionPeriodQuotes,
  parseConditionAudit
} from "../ai-rate-auditor/condition-audit.js";
import type { ParsedDocumentResult } from "../ai-rate-auditor/document-parser.service.js";
import { parseRateAuditResponse } from "../ai-rate-auditor/rate-audit-response.js";
import { parseRateVerdict } from "../ai-rate-auditor/rate-verdict.js";
import { normalizeQuote, parseAutomationJson } from "./catalog-automation-policy.js";

export const CONDITION_PROOF_SCHEMA = {
  type: "OBJECT",
  required: ["conditionChecks"],
  properties: {
    conditionChecks: {
      ...CONDITION_CHECK_SCHEMA,
      items: {
        ...CONDITION_CHECK_SCHEMA.items,
        properties: {
          ...CONDITION_CHECK_SCHEMA.items.properties,
          quoteIds: { type: "ARRAY", maxItems: "7", items: { type: "STRING" } }
        }
      }
    }
  }
};

export function prepareConditionProofRetry(
  values: ProductEditorValues,
  rates: AiAuditTarget[],
  doc: ParsedDocumentResult,
  verdict: AiAuditVerdict
) {
  const raw = verdict.rawResponse;
  if (!raw || doc.incomplete || verdict.diagnostics) return null;
  const sources = (doc.documents ?? [{ id: "S1", document: doc }]).map(({ id, document }) => ({
    id,
    text: document.text,
    visual:
      !!document.ocr ||
      (!!document.inlineData && (document.format !== "pdf" || document.text.trim().length <= 100))
  }));
  if (sources.some(({ visual }) => visual)) return null;
  const pending = new Set(
    verdict.conditionReview?.checks
      .filter(({ status }) => status === "unverified")
      .map(({ id }) => id)
  );
  const all = conditionAuditTargets(values, rates);
  const targets = all
    .filter(({ id, skippedReason }) => pending.has(id) && !skippedReason)
    .slice(0, 12);
  if (!targets.length) return null;
  const linked = new Set(targets.flatMap(({ rateIds }) => rateIds));
  const previous = parseRateAuditResponse(raw);
  const references = new Map(
    targets.map((target) => {
      const check = verdict.conditionReview?.checks.find(({ id }) => id === target.id);
      const candidates = [
        ...(check?.sourceId ? [{ sourceId: check.sourceId, quote: check.sourceQuote }] : []),
        ...(check?.additionalEvidence ?? []),
        ...conditionPeriodQuotes(target.before, sources)
      ];
      const quotes = candidates
        .filter(({ sourceId, quote }, index) => {
          const normalized = normalizeQuote(quote);
          return (
            normalized.length >= 8 &&
            quote.length <= 600 &&
            sources.some(
              ({ id, text }) => id === sourceId && normalizeQuote(text).includes(normalized)
            ) &&
            !candidates
              .slice(0, index)
              .some((prior) => prior.sourceId === sourceId && prior.quote === quote)
          );
        })
        .map((item, index) => ({ ...item, id: `${target.id}-Q${index + 1}` }));
      return [target.id, quotes] as const;
    })
  );
  return {
    count: targets.length,
    prompt: JSON.stringify({
      date: verdict.checkedAt,
      product: {
        name: values.name,
        productType: values.productType,
        currency: values.currencyCode
      },
      conditionTargets: targets.map((target) => ({
        id: target.id,
        text: target.before,
        rateIds: target.rateIds,
        contexts: target.contexts,
        availableQuotes: references.get(target.id)
      })),
      auditTargets: rates.filter(({ id }) => linked.has(id)),
      documents: sources.map(({ id, text }) => ({ id, text }))
    }),
    apply(text: string): AiAuditVerdict {
      const value = parseAutomationJson(text);
      if (!value || typeof value !== "object" || Array.isArray(value)) return verdict;
      const answer = value as Record<string, unknown>;
      const rows = Array.isArray(answer.conditionChecks) ? answer.conditionChecks : [];
      const conditionChecks = rows.map((entry: Record<string, unknown> | null) => {
        if (!entry || typeof entry.id !== "string" || entry.quoteIds === undefined) return entry;
        if (
          !Array.isArray(entry.quoteIds) ||
          entry.quoteIds.length > 7 ||
          new Set(entry.quoteIds).size !== entry.quoteIds.length
        )
          return { id: entry.id };
        if (!entry.quoteIds.length) return entry;
        const available = references.get(entry.id) ?? [];
        const selected = entry.quoteIds.map((id) => available.find((item) => item.id === id));
        if (
          selected.some((item) => !item) ||
          (entry.additionalEvidence !== undefined && !Array.isArray(entry.additionalEvidence))
        )
          return { id: entry.id };
        const quotes = selected.map((item) => ({ sourceId: item!.sourceId, quote: item!.quote }));
        const primary = entry.sourceQuote ? null : quotes.shift()!;
        return {
          ...entry,
          ...(primary ? { sourceId: primary.sourceId, sourceQuote: primary.quote } : {}),
          additionalEvidence: [...quotes, ...(entry.additionalEvidence ?? [])]
        };
      });
      const checked = parseConditionAudit({ conditionChecks }, targets, sources);
      const confirmed = checked.checks.filter(({ status }) => status !== "unverified");
      if (!confirmed.length) return verdict;
      const ids = new Set(confirmed.map(({ id }) => id));
      const retained = Array.isArray(previous.conditionChecks)
        ? previous.conditionChecks.filter(
            (entry: { id?: string } | null) => !ids.has(entry?.id ?? "")
          )
        : [];
      const updated = JSON.stringify({ ...previous, conditionChecks: [...retained, ...confirmed] });
      // Reapply the original numerical comparisons and all conditions to the same sources.
      const refreshed = parseRateVerdict(updated, rates, sources, false, all);
      return {
        ...verdict,
        ...refreshed,
        rawResponse: updated,
        warnings: [...(doc.warnings ?? []), ...refreshed.warnings]
      };
    }
  };
}
