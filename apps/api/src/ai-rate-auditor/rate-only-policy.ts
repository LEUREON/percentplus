import { BadRequestException } from "@nestjs/common";
import { isDeepStrictEqual } from "node:util";
import type { AiAuditComparison, AiAuditTarget } from "@bank-scanner/contracts/ai-rate-auditor";
import { cbrOffsetEvidence } from "@bank-scanner/contracts/ai-rate-auditor";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { buildAuditTargets } from "./audit-targets.js";

/** Context is read-only: only existing numerical rate targets reach the model. */
export function buildRateAuditTargets(
  ...args: Parameters<typeof buildAuditTargets>
): AiAuditTarget[] {
  return buildAuditTargets(...args)
    .filter((target) => target.unit === "percent" && /^(rate|tier|period|band):/.test(target.id))
    .map((target) => {
      const context = JSON.parse(target.context);
      if (
        target.id.startsWith("rate:") &&
        context.durationMode === "cbr" &&
        typeof context.cbrOffset === "number" &&
        Number.isFinite(context.cbrOffset)
      )
        return {
          ...target,
          id: `cbr:${target.id.slice(5)}`,
          kind: "cbr_offset" as const,
          before: context.cbrOffset,
          label: `${target.label} · Надбавка к ставке ЦБ`
        };
      return target;
    });
}
export function rateUpdateReason(comparison: AiAuditComparison): string | null {
  if (comparison.application) return "Ставка уже применена";
  if (comparison.unit !== "percent" || !/^(rate|tier|period|cbr):/.test(comparison.id))
    return "ИИ может менять только ставки существующих строк";
  if (comparison.status === "matched") return "Ставка верна — изменение не требуется";
  if (
    comparison.status !== "mismatch" ||
    comparison.confidence !== "high" ||
    comparison.comparable !== true ||
    comparison.evidenceVerified !== true
  )
    return comparison.explanation || "Недостаточно подтверждений для изменения ставки";
  if (
    typeof comparison.after !== "number" ||
    !Number.isFinite(comparison.after) ||
    comparison.after < (comparison.kind === "cbr_offset" ? -100 : 0) ||
    comparison.after > 100
  )
    return "Не найдена корректная числовая ставка";
  if (!comparison.sourceId || !comparison.sourceQuote.trim())
    return "Нет проверенной цитаты из источника";
  try {
    const context = JSON.parse(comparison.context);
    if (comparison.kind === "cbr_offset" || comparison.id.startsWith("cbr:")) {
      if (
        comparison.kind !== "cbr_offset" ||
        !comparison.id.startsWith("cbr:") ||
        context.durationMode !== "cbr" ||
        context.cbrOffset !== comparison.before ||
        !cbrOffsetEvidence(
          comparison.sourceQuote,
          comparison.after,
          comparison.cbrFormulaEvidence?.sourceId
            ? {
                context: comparison.context,
                formulaQuote: comparison.cbrFormulaEvidence.sourceQuote
              }
            : undefined
        )
      )
        return "Надбавка ЦБ не подтверждена явной формулой банка. Запустите новую проверку; итоговой ставки недостаточно.";
    } else if (context.durationMode === "cbr")
      return "Старый отчёт сравнивает итоговую ставку ЦБ. Запустите новую проверку надбавки; по итоговому проценту её менять нельзя.";
  } catch {
    return "Повреждён контекст ставки; нужна повторная проверка";
  }
  return null;
}
/** Final invariant before publication, independent of prompts and model output. */
export function assertOnlyRateChanges(
  before: ProductEditorValues,
  after: ProductEditorValues,
  comparison?: AiAuditComparison
) {
  const withoutRates = (values: ProductEditorValues) => {
    const copy = structuredClone(values);
    for (const row of copy.rates) {
      Reflect.deleteProperty(row, "ratePercent");
      if (
        comparison?.kind === "cbr_offset" &&
        comparison.id === `cbr:${row.id}` &&
        row.durationMode === "cbr"
      )
        Reflect.deleteProperty(row, "cbrOffset");
      for (const tier of row.tiers ?? []) Reflect.deleteProperty(tier, "ratePercent");
      for (const period of row.periods ?? []) Reflect.deleteProperty(period, "ratePercent");
    }
    return copy;
  };
  if (!isDeepStrictEqual(withoutRates(before), withoutRates(after)))
    throw new BadRequestException(
      "Операция отклонена: ИИ разрешено менять только числовую ставку или подтверждённую надбавку ЦБ."
    );
}
