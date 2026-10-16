import type {
  AiAuditConditionCheck,
  AiAuditTarget,
  AiAuditVerdict
} from "@bank-scanner/contracts/ai-rate-auditor";
import { calendarPaymentRow, type ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { rateAccrualRules, rateInterestPayment } from "@bank-scanner/contracts/product-editor-public";
import type { EvidenceSource } from "./audit-comparison.js";

const normalize = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
export interface ConditionAuditTarget {
  id: string;
  label: string;
  before: string;
  rateIds: string[];
  contexts?: string[];
  skippedReason?: string;
}
export function conditionAuditTargets(
  values: ProductEditorValues | undefined,
  rates: AiAuditTarget[]
): ConditionAuditTarget[] {
  if (values) {
    const saved = values;
    values = { ...saved, rates: (saved.rates ?? []).map((row) =>
      calendarPaymentRow(row, saved.productType === "deposit", saved.interestPayment?.frequency)
    ) };
  }
  const targets: ConditionAuditTarget[] = [];
  const seen = new Map<string, ConditionAuditTarget>();
  const add = (title: string, description: string, rateIds: string[], context?: string) => {
    const before = [title.trim(), description.trim()]
      .filter(Boolean)
      .filter((part, index, parts) => parts.indexOf(part) === index)
      .join("\n");
    if (!before) return;
    const existing = seen.get(normalize(before));
    if (existing) {
      existing.rateIds = [...new Set([...existing.rateIds, ...rateIds])];
      if (context) existing.contexts = [...new Set([...(existing.contexts ?? []), context])];
      return;
    }
    const target: ConditionAuditTarget = {
      id: `C${targets.length + 1}`,
      label: title.trim() || "Условие ставки",
      before,
      rateIds,
      ...(context ? { contexts: [context] } : {})
    };
    seen.set(normalize(before), target);
    targets.push(target);
  };
  for (const row of values?.rates ?? []) {
    const rateIds = rates
      .filter(
        (rate) =>
          rate.id === `rate:${row.id}` ||
          rate.id === `cbr:${row.id}` ||
          rate.id.startsWith(`tier:${row.id}:`) ||
          rate.id.startsWith(`period:${row.id}:`)
      )
      .map((rate) => rate.id);
    const context = rateIds.length
      ? undefined
      : JSON.stringify({
          variantName: row.variantName || row.customTitle,
          currency: values?.currencyCode,
          productType: values?.productType,
          accrualRules: rateAccrualRules(values ?? {}, row),
          interestPayment: values ? {
            frequency: rateInterestPayment(values, row).frequency,
            frequencyDescription: rateInterestPayment(values, row).frequencyDescription
          } : undefined,
          durationMode: row.durationMode,
          cbrOffset: row.cbrOffset,
          termFromDays: values?.productType === "savings_account" ? null : row.termFromDays,
          termToDays:
            values?.productType === "savings_account"
              ? null
              : row.termMode === "exact"
                ? row.termFromDays
                : row.termToDays,
          amountFrom: row.amountEnabled === false ? null : row.amountFrom,
          amountTo: row.amountEnabled === false ? null : row.amountTo,
          openingChannel: row.channelEnabled === false ? values?.openingChannel : row.openingChannel
        });
    for (const condition of row.conditions ?? [])
      add(condition.title || "", condition.description || "", rateIds, context);
    // Older publications stored the actual condition in this field, before the condition editor existed.
    if (
      row.customRateDescription?.trim() &&
      !(row.conditions ?? []).some(
        (condition) =>
          normalize(condition.description || condition.title) ===
          normalize(row.customRateDescription!)
      )
    ) {
      add("", row.customRateDescription, rateIds, context);
    }
  }
  if (values?.conditions?.enabled)
    for (const condition of values.conditions.items)
      add(
        condition.title || "",
        condition.description || "",
        rates.map((rate) => rate.id)
      );
  return targets;
}

export const CONDITION_AUDIT_PROMPT = `
ДОПОЛНИТЕЛЬНАЯ СВЕРКА УСЛОВИЙ (ТОЛЬКО ОТЧЁТ)
В том же запросе проверь только conditionTargets: уже записанные пользователем условия. conditionRefs в контексте ставки ссылаются на их id: используй этот текст и для проверки ставки. Для строк без числовой ставки используй приложенные contexts. rateIds связывают условие с контекстом auditTargets; при нескольких вариантах оно должно подтвердиться для всех. Названия служат подписями, различия формулировок без изменения смысла не являются ошибкой. Сопоставь смысл, числа, ограничения, формулы и применимость на checkedAt. Не ищи новые условия, сроки и параметры, не переписывай текст карточки и не возвращай операций изменения. Отсутствие условия на странице не доказывает его отмену: unverified. При отличии условий не считай связанную ставку сопоставимой.
Добавь conditionChecks: ровно один объект на каждый переданный id: {"id":"C1","status":"matched|mismatch|unverified","sourceId":"S1 или null","sourceQuote":"короткая точная непрерывная цитата","explanation":"краткая причина"}. matched/mismatch допустимы только при однозначном текстовом подтверждении в указанном источнике; иначе unverified. Для matched explanation="". Цитата до 400 символов, причина до 200. Не добавляй свои ID и не копируй before в ответ. complete относится к проверке СТАВОК; результаты условий отражай отдельно. Не загружай и не запрашивай новые источники ради этой сверки.`;

export const CONDITION_CHECK_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      id: { type: "STRING" },
      status: { type: "STRING", enum: ["matched", "mismatch", "unverified"] },
      sourceId: { type: "STRING", nullable: true },
      sourceQuote: { type: "STRING" },
      explanation: { type: "STRING" }
    },
    required: ["id", "status", "sourceId", "sourceQuote", "explanation"]
  }
};

/** Deduplicate only the outbound prompt. Saved targets retain their full publication snapshot. */
export function compactConditionContexts(
  rates: AiAuditTarget[],
  conditions: ConditionAuditTarget[]
): AiAuditTarget[] {
  return rates.map((rate) => {
    const related = conditions.filter((condition) => condition.rateIds.includes(rate.id));
    if (!related.length || related.some((condition) => condition.skippedReason)) return rate;
    try {
      const context = JSON.parse(rate.context);
      if (!context || typeof context !== "object" || Array.isArray(context)) return rate;
      delete context.conditions;
      delete context.commonConditions;
      if (related.some((condition) => condition.before === context.description))
        delete context.description;
      context.conditionRefs = related.map((condition) => condition.id);
      return { ...rate, context: JSON.stringify(context) };
    } catch {
      return rate;
    }
  });
}

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const numbers = (text: string) =>
  new Set(
    (
      text
        .replace(/[−–]/g, "-")
        .replace(/(?<=\d)[ \u00a0\u202f](?=\d{3}(?:\D|$))/g, "")
        .match(/[-+]?\s*\d+(?:[.,]\d+)?/g) ?? []
    ).map((value) => Number(value.replace(/\s/g, "").replace(",", ".")))
  );

export function parseConditionAudit(
  answer: Record<string, unknown>,
  targets: ConditionAuditTarget[],
  sources: EvidenceSource[],
  incomplete = false
): NonNullable<AiAuditVerdict["conditionReview"]> {
  const rows = Array.isArray(answer.conditionChecks) ? answer.conditionChecks.map(object) : [];
  const checks: AiAuditConditionCheck[] = targets.map((target) => {
    const matches = rows.filter((row) => row.id === target.id);
    const row = matches.length === 1 ? matches[0]! : {};
    const quote =
      typeof row.sourceQuote === "string" && row.sourceQuote.length <= 600
        ? row.sourceQuote.trim()
        : "";
    const source = sources.find((source) => source.id === row.sourceId);
    const evidence = !!quote && !!source && normalize(source.text).includes(normalize(quote));
    const explanation = typeof row.explanation === "string" ? row.explanation.slice(0, 600) : "";
    const numericText = target.before.replace(/^Условие\s*\d+\s*\n/i, "");
    const numericMatch = [...numbers(numericText)].every((number) => numbers(quote).has(number));
    const reason =
      target.skippedReason ||
      (matches.length !== 1 ? "Модель не вернула однозначный результат по этому условию" : "") ||
      (incomplete ? "Не все источники удалось прочитать" : "") ||
      (!evidence ? "Цитата условия не подтверждена текстом указанного источника" : "") ||
      (row.status === "matched" && !numericMatch
        ? "Числа из условия не подтверждены цитатой; нужна ручная сверка"
        : "") ||
      (!["matched", "mismatch"].includes(String(row.status))
        ? explanation || "Условие не удалось однозначно подтвердить"
        : "");
    return {
      id: target.id,
      label: target.label,
      before: target.before,
      rateIds: target.rateIds,
      status: reason ? "unverified" : (row.status as "matched" | "mismatch"),
      sourceId: source?.id ?? null,
      sourceQuote: quote,
      explanation:
        reason ||
        explanation ||
        (row.status === "matched"
          ? "Условие соответствует источнику"
          : "В источнике указано другое условие; проверьте вручную")
    };
  });
  return {
    checks,
    total: checks.length,
    matched: checks.filter((check) => check.status === "matched").length,
    changed: checks.filter((check) => check.status === "mismatch").length,
    unverified: checks.filter((check) => check.status === "unverified").length,
    skipped: targets.filter((target) => target.skippedReason).length
  };
}
