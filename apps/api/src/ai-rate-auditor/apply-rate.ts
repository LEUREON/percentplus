import { BadRequestException, ConflictException } from "@nestjs/common";
import type { AiAuditComparison } from "@bank-scanner/contracts/ai-rate-auditor";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { rateDurationMode } from "@bank-scanner/contracts/product-editor-public";
import { buildAuditTargets } from "./audit-targets.js";

// Locate by generated ID, never by array index or a model-provided field path.
export function applyComparedRate(
  values: ProductEditorValues,
  comparison: AiAuditComparison,
  allowUnverified = false
): ProductEditorValues {
  const allowed = allowUnverified ? ["mismatch", "unverified"] : ["mismatch"];
  if (
    !allowed.includes(comparison.status) ||
    comparison.unit !== "percent" ||
    typeof comparison.after !== "number" ||
    !Number.isFinite(comparison.after) ||
    comparison.after < 0 ||
    comparison.after > 100 ||
    (!allowUnverified && (!comparison.sourceId || !comparison.sourceQuote))
  )
    throw new BadRequestException(
      "Можно применить только подтверждённое изменение числовой ставки."
    );
  const current = buildAuditTargets([], { editorValues: values }).find(
    (t) => t.id === comparison.id
  );
  if (!current || current.before !== comparison.before || current.context !== comparison.context)
    throw new ConflictException(
      "Ставка или её условия изменились после анализа. Запустите проверку заново."
    );
  const next = structuredClone(values);
  for (const row of next.rates) {
    if (`rate:${row.id}` === comparison.id) {
      if (rateDurationMode(row) === "cbr")
        throw new BadRequestException(
          "Ставка связана с ключевой ставкой ЦБ. Измените формулу в карточке."
        );
      row.ratePercent = comparison.after;
      return next;
    }
    for (const tier of row.tiers ?? [])
      if (`tier:${row.id}:${tier.id}` === comparison.id) {
        tier.ratePercent = comparison.after;
        return next;
      }
    for (const period of row.periods ?? [])
      if (
        `period:${row.id}:${period.id}` === comparison.id &&
        (!period.rateSource || period.rateSource === "fixed")
      ) {
        period.ratePercent = comparison.after;
        return next;
      }
  }
  throw new BadRequestException("Эту ставку нужно изменить в редакторе карточки.");
}
