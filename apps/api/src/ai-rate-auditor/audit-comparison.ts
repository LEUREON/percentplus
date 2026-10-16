import type {
  AiAuditComparison,
  AiAuditTarget,
  AiAuditVerdict
} from "@bank-scanner/contracts/ai-rate-auditor";
import { cbrOffsetEvidence, cbrOffsetDefinition } from "@bank-scanner/contracts/ai-rate-auditor";

export interface EvidenceSource {
  id: string;
  text: string;
  visual: boolean;
}
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
function text(v: unknown, max = 5000) {
  return typeof v === "string" && v.length <= max ? v : "";
}
export function parseComparisonVerdict(
  raw: string,
  targets: AiAuditTarget[],
  sources: EvidenceSource[],
  incomplete = false
) {
  const answer = obj(
    JSON.parse(
      raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
    )
  );
  if (!Array.isArray(answer.comparisons))
    throw new Error("Модель не вернула сравнение ставок и надбавок по пунктам");
  const rows = answer.comparisons.map(obj);
  const cbrDefinitions = targets.some((target) => target.kind === "cbr_offset")
    ? sources.flatMap((source) => {
        const sourceQuote = cbrOffsetDefinition(source.text);
        return sourceQuote ? [{ sourceId: source.id, sourceQuote }] : [];
      })
    : [];
  const comparisons: AiAuditComparison[] = targets.map((target) => {
    const matches = rows.filter((r) => r.targetId === target.id);
    const row = matches.length === 1 ? matches[0]! : {};
    const source = sources.find((s) => s.id === row.sourceId);
    const quote = text(row.sourceQuote);
    // Text evidence must belong to the cited source, not a different attachment.
    const evidence =
      !!source && !!quote.trim() && (norm(source.text).includes(norm(quote)) || source.visual);
    let after: string | number | null =
      target.unit === "percent"
        ? typeof row.after === "number" &&
          Number.isFinite(row.after) &&
          row.after >= (target.kind === "cbr_offset" ? -100 : 0) &&
          row.after <= 100
          ? row.after
          : null
        : text(row.after) || null;
    const numbers = quote.match(/\d+(?:[.,]\d+)?/g)?.map((n) => Number(n.replace(",", "."))) ?? [];
    const cbrFormulaEvidence =
      target.kind === "cbr_offset" && !cbrOffsetEvidence(quote, after as number)
        ? cbrDefinitions.find((definition) =>
            cbrOffsetEvidence(quote, after as number, {
              context: target.context,
              formulaQuote: definition.sourceQuote
            })
          )
        : undefined;
    const numericEvidence =
      target.unit !== "percent" ||
      (target.kind === "cbr_offset"
        ? cbrOffsetEvidence(
            quote,
            after as number,
            cbrFormulaEvidence
              ? {
                  context: target.context,
                  formulaQuote: cbrFormulaEvidence.sourceQuote
                }
              : undefined
          )
        : numbers.includes(after as number));
    const textEvidence =
      target.unit !== "text" ||
      (typeof after === "string" && norm(quote).includes(norm(after))) ||
      (target.id.startsWith("title:") &&
        after === "Базовая" &&
        target.context.includes('"rateKind":"base"') &&
        /базов|без надбав/i.test(quote));
    const reliable =
      evidence &&
      numericEvidence &&
      textEvidence &&
      row.confidence === "high" &&
      row.comparable === true &&
      ["matched", "mismatch"].includes(String(row.status));
    let status: AiAuditComparison["status"] = "unverified";
    if (reliable)
      status =
        target.unit === "percent"
          ? Math.abs((after as number) - (target.before as number)) <=
            (target.kind === "cbr_offset" ? 0.000001 : 0.005)
            ? "matched"
            : "mismatch"
          : norm(String(after)) === norm(String(target.before))
            ? "matched"
            : (row.status as "matched" | "mismatch");
    if (status === "matched" && target.unit === "text") {
      const numeric = (value: string) =>
        (value.match(/[-+]?\d+(?:[.,]\d+)?/g) ?? [])
          .map((n) => Number(n.replace(",", ".")))
          .sort((a, b) => a - b);
      // A changed amount, bonus or look-back period cannot be called unchanged.
      if (
        numeric(String(after)).length > 0 &&
        numeric(String(target.before)).some((n) => !numeric(String(after)).includes(n))
      )
        status = "mismatch";
    }
    if (!evidence) after = null;
    return {
      ...target,
      after,
      status,
      sourceId: source?.id ?? null,
      sourceQuote: quote,
      ...(cbrFormulaEvidence ? { cbrFormulaEvidence } : {}),
      explanation: reliable
        ? text(row.explanation)
        : "Не подтверждены источник, уверенность или сопоставимость условий. Нужна ручная проверка."
    };
  });
  const discoveries = (Array.isArray(answer.discoveries) ? answer.discoveries : [])
    .slice(0, 30)
    .map(obj)
    .flatMap((d) => {
      const source = sources.find((s) => s.id === d.sourceId),
        quote = text(d.sourceQuote),
        label = text(d.label, 300),
        description = text(d.description);
      return source &&
        label &&
        description &&
        quote &&
        (norm(source.text).includes(norm(quote)) || source.visual)
        ? [{ label, description, sourceId: source.id, sourceQuote: quote }]
        : [];
    });
  const changed = comparisons.filter((c) => c.status === "mismatch").length;
  const unverified = comparisons.filter((c) => c.status === "unverified").length;
  const coverage = {
    total: targets.length,
    verified: targets.length - unverified,
    changed,
    unverified
  };
  const status: AiAuditVerdict["status"] = changed
    ? "mismatch"
    : !targets.length || unverified || incomplete || discoveries.length || answer.complete !== true
      ? "error"
      : "matched";
  const warnings = [
    ...(incomplete
      ? ["Не все источники доступны или просмотрены; полная проверка не подтверждена"]
      : []),
    ...(answer.complete !== true
      ? ["Модель не подтвердила полноту проверки всех ставок и надбавок"]
      : []),
    ...(discoveries.length
      ? ["Найдены дополнительные ставки или условия, которых нет в карточке; проверьте вручную"]
      : []),
    ...(sources.some((s) => s.visual)
      ? ["Для сканов цитаты проверены моделью визуально, без независимого текстового подтверждения"]
      : [])
  ];
  return {
    status,
    comparisons,
    coverage,
    discoveries,
    warnings,
    confidence: (status === "error" ? "low" : "high") as AiAuditVerdict["confidence"],
    summary: `${changed ? `Изменений: ${changed}. ` : ""}Проверено ${coverage.verified} из ${coverage.total} пунктов.${unverified ? ` Требуют проверки: ${unverified}.` : ""}${status === "matched" ? " Изменений нет." : status === "error" ? " Требуется ручная проверка." : ""}`,
    sourceQuote:
      comparisons.find((c) => c.status === "mismatch")?.sourceQuote ??
      comparisons[0]?.sourceQuote ??
      "",
    conditionsFound: text(answer.summary),
    recommendation:
      status === "matched"
        ? "Изменений не требуется"
        : "Откройте сравнение и подтвердите изменения вручную",
    detectedRate: null,
    difference: null
  };
}
