import type { AiAuditComparison, AiAuditTarget } from "@bank-scanner/contracts/ai-rate-auditor";
import { cbrOffsetEvidence } from "@bank-scanner/contracts/ai-rate-auditor";
import { parseComparisonVerdict, type EvidenceSource } from "./audit-comparison.js";
import { rateUpdateReason } from "./rate-only-policy.js";
import { parseRateAuditResponse } from "./rate-audit-response.js";
import { parseConditionAudit, type ConditionAuditTarget } from "./condition-audit.js";
const normalize = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();

function quotedDepositTableRate(
  quote: string,
  source: string,
  comparison: AiAuditComparison,
  rate: number
): boolean {
  if (comparison.kind !== "base_rate") return false;
  let context: Record<string, unknown>;
  try {
    context = JSON.parse(comparison.context);
  } catch {
    return false;
  }
  if (
    context?.productType !== "deposit" || context.currency !== "RUB" ||
    context.termFromDays !== context.termToDays || typeof context.termFromDays !== "number" ||
    (context.durationMode != null && context.durationMode !== "all")
  ) return false;
  const lines = (text: string) => text.normalize("NFKC").split(/\r?\n/).map(normalize);
  const excerpt = lines(quote);
  // Use the source's original row boundaries so that a model cannot rearrange numeric cells.
  if (!(`\n${lines(source).join("\n")}\n`).includes(`\n${excerpt.join("\n")}\n`)) return false;
  const heading = excerpt.findIndex((line) => /^(?:годов[а-я]+\s+)?процентн[а-я]+\s+ставк[а-я]*.*%/u.test(line));
  const termsAt = excerpt.findIndex((line, index) => index > heading && /^срок вклада в днях$/.test(line));
  if (heading < 0 || termsAt <= heading || termsAt - heading > 4) return false;
  const terms = excerpt[termsAt + 1]?.split(" ") ?? [];
  if (!terms.every((term) => /^\d{1,5}$/.test(term)) || new Set(terms.map(Number)).size !== terms.length)
    return false;
  const column = terms.map(Number).indexOf(context.termFromDays);
  if (column < 0) return false;
  const row = /^(?:рубли|rub)\s+(?:от\s+)?(\d{1,3}(?: \d{3})+|\d+)(?:\s+до\s+(\d{1,3}(?: \d{3})+|\d+))?\s+(\d{1,3}[.,]\d{1,4}(?: \d{1,3}[.,]\d{1,4})*)$/u;
  const entries = excerpt.slice(termsAt + 2).filter(Boolean);
  if (entries.length !== 1) return false;
  const amountsAndRates = row.exec(entries[0]!);
  if (!amountsAndRates) return false;
  const [, minimum, maximum, rates] = amountsAndRates;
  const cells = rates!.split(" ");
  const minimumAmount = context.amountFrom ?? (context.minAmountOnline === context.minAmountBranch
    ? context.minAmountOnline : undefined);
  return cells.length === terms.length &&
    Number(minimum!.replaceAll(" ", "")) === minimumAmount &&
    (maximum ? Number(maximum.replaceAll(" ", "")) : null) === (context.amountTo ?? null) &&
    Number(cells[column]!.replace(",", ".")) === rate;
}

export function parseRateVerdict(
  raw: string,
  targets: AiAuditTarget[],
  sources: EvidenceSource[],
  incomplete = false,
  conditionTargets?: ConditionAuditTarget[]
) {
  const answer = parseRateAuditResponse(raw);
  const conditionReview = conditionTargets?.length
    ? parseConditionAudit(answer, conditionTargets, sources, incomplete)
    : undefined;
  const rates = targets.filter((t) => t.unit === "percent");
  // Ignore every operation outside the fixed comparison contract, even if returned by an old prompt.
  const parsed = parseComparisonVerdict(
    JSON.stringify({
      complete: answer.complete,
      comparisons: answer.comparisons,
      summary: answer.summary
    }),
    rates,
    sources,
    incomplete
  );
  const comparisons: AiAuditComparison[] = parsed.comparisons.map((comparison) => {
    const rows = answer.comparisons.filter(
      (row): row is Record<string, unknown> =>
        !!row &&
        typeof row === "object" &&
        (row as Record<string, unknown>).targetId === comparison.id
    );
    const row = rows.length === 1 ? rows[0]! : {};
    const source = sources.find((s) => s.id === comparison.sourceId);
    const quote = comparison.sourceQuote;
    const formulaProof = comparison.cbrFormulaEvidence;
    const formulaSource = sources.find((source) => source.id === formulaProof?.sourceId);
    const formulaVerified =
      !!formulaProof &&
      !!formulaSource &&
      normalize(formulaSource.text).includes(normalize(formulaProof.sourceQuote));
    const evidenceVerified =
      !!source && !!quote.trim() && normalize(source.text).includes(normalize(quote));
    const reasons = [
      ...(rows.length !== 1
        ? [
            rows.length
              ? "Модель вернула несколько ответов для одной ставки"
              : "Модель не проверила эту ставку"
          ]
        : []),
      ...(!source ? ["Указанный источник не найден"] : []),
      ...(!evidenceVerified
        ? [
            source?.visual
              ? "Ставка прочитана со скана, но цитата не подтверждена извлечённым текстом"
              : "Цитата не подтверждена текстом источника"
          ]
        : []),
      ...(row.confidence !== "high" ? ["Модель не уверена в найденной ставке"] : []),
      ...(row.comparable !== true
        ? ["Не подтверждено соответствие срока, суммы, валюты или условий"]
        : []),
      ...(incomplete ? ["Не все источники удалось прочитать"] : []),
      ...(answer.complete !== true ? ["Проверка ставок не завершена"] : []),
      ...(conditionReview?.checks.some(
        (check) => check.status !== "matched" && check.rateIds.includes(comparison.id)
      )
        ? [
            "Условия этой ставки расходятся с источником или не подтверждены; сначала проверьте раздел условий в отчёте"
          ]
        : [])
    ];
    const candidate =
      typeof row.after === "number" &&
      Number.isFinite(row.after) &&
      row.after >= (comparison.kind === "cbr_offset" ? -100 : 0) &&
      row.after <= 100
        ? row.after
        : null;
    const numericEvidence =
      candidate !== null &&
      (comparison.kind === "cbr_offset"
        ? cbrOffsetEvidence(
            quote,
            candidate,
            formulaVerified
              ? {
                  context: comparison.context,
                  formulaQuote: formulaProof!.sourceQuote
                }
              : undefined
          )
        : Array.from(
            quote.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:%|процент|годовых)/gi),
            (match) => match[1]!
          ).some((n) => Number(n.replace(",", ".")) === candidate) ||
          (!!source && !source.visual && quotedDepositTableRate(quote, source.text, comparison, candidate)));
    if (!numericEvidence)
      reasons.push(
        comparison.kind === "cbr_offset"
          ? "Надбавка не подтверждена формулой ЦБ или однозначной ячейкой таблицы фиксированных значений для этого срока и суммы; по итоговой ставке её вычислять нельзя"
          : "Найденное число не подтверждено цитатой со ставкой"
      );
    if (row.status === "unverified")
      reasons.push(
        typeof row.explanation === "string"
          ? row.explanation
          : "Модель не подтвердила сопоставимость ставки"
      );
    const result: AiAuditComparison = {
      ...comparison,
      after: candidate,
      status: reasons.length ? "unverified" : comparison.status,
      confidence: row.confidence === "high" || row.confidence === "medium" ? row.confidence : "low",
      comparable: row.comparable === true,
      evidenceVerified:
        evidenceVerified && numericEvidence && !incomplete && answer.complete === true,
      explanation:
        [
          ...reasons,
          ...(typeof row.explanation === "string" && !reasons.includes(row.explanation)
            ? [row.explanation]
            : [])
        ]
          .join(". ")
          .slice(0, 5000) || comparison.explanation
    };
    const reason = rateUpdateReason(result);
    if (reason) result.notAppliedReason = reason;
    return result;
  });
  const changed = comparisons.filter((c) => c.status === "mismatch").length;
  const unverified = comparisons.filter((c) => c.status === "unverified").length;
  return {
    ...parsed,
    ...(conditionReview ? { conditionReview } : {}),
    comparisons,
    discoveries: [],
    coverage: {
      total: comparisons.length,
      verified: comparisons.length - unverified,
      changed,
      unverified
    },
    status: (changed ? "mismatch" : !comparisons.length || unverified ? "error" : "matched") as
      "matched" | "mismatch" | "error",
    confidence: (unverified ? "low" : "high") as "low" | "high",
    summary: `${comparisons.length ? `Проверено ставок: ${comparisons.length - unverified}/${comparisons.length}. Без изменений: ${comparisons.filter((c) => c.status === "matched").length}. Изменились: ${changed}. Требуют проверки: ${unverified}.` : "Числовых ставок нет: формулы ИИ не меняет, их нужно проверить в редакторе."}${conditionReview ? ` Условия: совпали ${conditionReview.matched}/${conditionReview.total}, отличаются ${conditionReview.changed}, не подтверждены ${conditionReview.unverified}.` : ""}`,
    recommendation: !comparisons.length
      ? "Сверьте формулы и параметры ставок в редакторе; результаты условий приведены отдельно"
      : conditionReview && (conditionReview.changed || conditionReview.unverified)
        ? "Сначала проверьте расхождения и сомнения в условиях"
        : changed
          ? "Применить можно только подтверждённые числовые ставки"
          : unverified
            ? "Проверьте причины отказа в отчёте"
            : "Изменений не требуется"
  };
}
