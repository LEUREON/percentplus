import { BadRequestException, ConflictException } from "@nestjs/common";
import type { AiAuditComparison } from "@bank-scanner/contracts/ai-rate-auditor";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { rateDurationMode } from "@bank-scanner/contracts/product-editor-public";
import { buildRateAuditTargets, rateUpdateReason } from "./rate-only-policy.js";

// Locate by generated ID, never by array index or a model-provided field path.
export function applyComparedRate(
  values: ProductEditorValues,
  comparison: AiAuditComparison
): ProductEditorValues {
  const reason = rateUpdateReason(comparison);
  if (reason) throw new BadRequestException(reason);
  const rate = comparison.after as number;
  const current = buildRateAuditTargets([], { editorValues: values }).find(
    (t) => t.id === comparison.id
  );
  if (!current || current.before !== comparison.before || current.context !== comparison.context)
    throw new ConflictException(
      "Ставка или её условия изменились после анализа. Запустите проверку заново."
    );
  const next = structuredClone(values);
  for (const row of next.rates) {
    if (`cbr:${row.id}` === comparison.id && comparison.kind === "cbr_offset") {
      if (
        rateDurationMode(row) !== "cbr" ||
        typeof row.ratePercent !== "number" ||
        typeof row.cbrOffset !== "number" ||
        !Number.isFinite(row.ratePercent) ||
        !Number.isFinite(row.cbrOffset) ||
        row.ratePercent <= 0
      )
        throw new BadRequestException(
          "Не удалось определить ставку ЦБ, используемую в карточке. Проверьте расчёт в редакторе."
        );
      const base = row.ratePercent - row.cbrOffset;
      const total = Math.round((base + rate) * 10000) / 10000;
      if (base < 0 || base > 100 || total < 0 || total > 100)
        throw new BadRequestException(
          "Новая надбавка даёт недопустимую итоговую ставку. Проверьте расчёт в редакторе."
        );
      row.cbrOffset = rate;
      row.ratePercent = total;
      return next;
    }
    if (`rate:${row.id}` === comparison.id) {
      if (rateDurationMode(row) === "cbr")
        throw new BadRequestException(
          "Ставка связана с ключевой ставкой ЦБ. Измените формулу в карточке."
        );
      row.ratePercent = rate;
      return next;
    }
    for (const tier of row.tiers ?? [])
      if (`tier:${row.id}:${tier.id}` === comparison.id) {
        tier.ratePercent = rate;
        return next;
      }
    for (const period of row.periods ?? [])
      if (
        `period:${row.id}:${period.id}` === comparison.id &&
        (!period.rateSource || period.rateSource === "fixed")
      ) {
        period.ratePercent = rate;
        return next;
      }
  }
  throw new BadRequestException("Эту ставку нужно изменить в редакторе карточки.");
}
