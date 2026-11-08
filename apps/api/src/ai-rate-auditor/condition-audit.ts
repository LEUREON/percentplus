import type {
  AiAuditConditionCheck,
  AiAuditTarget,
  AiAuditVerdict
} from "@bank-scanner/contracts/ai-rate-auditor";
import {
  calendarPaymentRow,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import {
  rateAccrualRules,
  rateInterestPayment
} from "@bank-scanner/contracts/product-editor-public";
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
    values = {
      ...saved,
      rates: (saved.rates ?? []).map((row) =>
        calendarPaymentRow(row, saved.productType === "deposit", saved.interestPayment?.frequency)
      )
    };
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
          interestPayment: values
            ? {
                frequency: rateInterestPayment(values, row).frequency,
                frequencyDescription: rateInterestPayment(values, row).frequencyDescription
              }
            : undefined,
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
    for (const parameter of row.parameters ?? [])
      add(parameter.name, parameter.value, rateIds, context);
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
Добавь conditionChecks: ровно один объект на каждый переданный id: {"id":"C1","status":"matched|mismatch|unverified","sourceId":"S1 или null","sourceQuote":"короткая точная непрерывная цитата","additionalEvidence":[{"sourceId":"S1","quote":"ещё один точный фрагмент"}],"explanation":"краткая причина"}. Проверяй также дополнительные параметры выбранного варианта. Если таблица, лимит суммы и сноска находятся в разных местах, дай отдельные цитаты, до 6 в additionalEvidence. Каждая цитата должна соответствовать той же валюте, варианту, категории клиента и периоду действия. Для matched совокупность цитат должна содержать все числа и ограничения условия. Не смешивай тарифы для разных дат открытия и не дополняй старые ставки новой акцией. Для matched explanation="". Главная цитата до 600 символов, дополнительные до 1200 каждая, причина до 200. Не добавляй свои ID и не копируй before в ответ. complete относится к проверке СТАВОК; результаты условий отражай отдельно.`;

export const CONDITION_CHECK_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      id: { type: "STRING" },
      status: { type: "STRING", enum: ["matched", "mismatch", "unverified"] },
      sourceId: { type: "STRING", nullable: true },
      sourceQuote: { type: "STRING" },
      additionalEvidence: {
        type: "ARRAY",
        maxItems: "6",
        items: {
          type: "OBJECT",
          properties: { sourceId: { type: "STRING" }, quote: { type: "STRING" } },
          required: ["sourceId", "quote"]
        }
      },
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
const periodWords: Record<string, number> = {
  один: 1,
  одного: 1,
  первый: 1,
  первого: 1,
  первом: 1,
  два: 2,
  двух: 2,
  второй: 2,
  второго: 2,
  втором: 2,
  три: 3,
  трех: 3,
  третий: 3,
  третьего: 3,
  третьем: 3,
  четвертый: 4,
  четвертого: 4,
  четвертое: 4,
  пятый: 5,
  пятого: 5,
  пятое: 5
};
const periodPattern = new RegExp(
  `(?<![\\p{L}\\d.,+-])(\\d+|${Object.keys(periodWords).join("|")})(-(?:го|й|м|е))?\\s+(?:(?:календарн|расчетн|рабоч)[а-я]+\\s+)?(месяц(?:а|е|ев)?|день|дня|дне|дней|год(?:а|у|ов)?|лет|недел[яюиеь]|числ[оае])(?!\\p{L})`,
  "giu"
);

function periodMentions(text: string) {
  return [...text.replace(/[ёЁ]/g, "е").matchAll(periodPattern)].map((match) => {
    const word = match[1]!.toLowerCase();
    const unit = match[3]!.toLowerCase();
    const normalizedUnit = unit.startsWith("д")
      ? "день"
      : unit === "лет"
        ? "год"
        : unit.slice(0, 3);
    const ordinal = !!match[2] || /^(?:перв|втор|трет|четверт|пят)/.test(word);
    return {
      key: `${periodWords[word] ?? Number(word)}:${normalizedUnit}:${ordinal}`,
      word,
      index: match.index
    };
  });
}

export function conditionPeriodQuotes(before: string, sources: EvidenceSource[]) {
  const wanted = new Set(periodMentions(before).map(({ key }) => key));
  if (wanted.size < 2) return [];
  const quotes: Array<{ sourceId: string; quote: string }> = [];
  for (const { id, text } of sources) {
    const mentions = periodMentions(text).filter(({ key }) => wanted.has(key));
    for (let index = 1; index < mentions.length; index++) {
      const start = mentions[index - 1]!;
      const end = mentions[index]!;
      if (start.key === end.key || end.index - start.index > 150) continue;
      const quote = text.slice(Math.max(0, start.index - 120), end.index + 150).trim();
      if (!quotes.some((item) => item.sourceId === id && item.quote === quote))
        quotes.push({ sourceId: id, quote });
      if (quotes.length === 3) return quotes;
    }
  }
  return quotes;
}

function conditionNumbersMatch(before: string, quoted: string): boolean {
  const quotedPeriods = new Set(periodMentions(quoted).map(({ key }) => key));
  const supportedNumbers = numbers(quoted);
  for (const { key, word } of periodMentions(before)) {
    if (quotedPeriods.has(key)) continue;
    // Numeric tables may put a duration's unit in a separate header.
    if (!periodWords[word] && supportedNumbers.has(Number(word))) continue;
    return false;
  }
  const remaining = before.replace(/[ёЁ]/g, "е").replace(periodPattern, " ");
  return [...numbers(remaining)].every((number) => supportedNumbers.has(number));
}

const numbers = (text: string) =>
  new Set(
    (
      text
        .replace(/(?<=\s)[–—](?=\s+\d+\s+(?:вклад|сч[её]т|договор)[а-яё]*(?![\p{L}\p{N}]))/giu, " ")
        .replace(/[−–]/g, "-")
        .replace(/(?<=\d)[ \u00a0\u202f](?=\d{3}(?:\D|$))/g, "")
        .replace(
          /(\d+(?:[.,]\d+)?)\s*(млн|тыс)(?=[\s.₽,;]|$)/giu,
          (_, amount: string, unit: string) =>
            String(
              Number(amount.replace(",", ".")) * (unit.toLowerCase() === "млн" ? 1_000_000 : 1_000)
            )
        )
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
    const provided = Array.isArray(row.additionalEvidence) ? row.additionalEvidence : [];
    const additionalEvidence = provided.slice(0, 6).flatMap((entry) => {
      const item = object(entry);
      const extraSource = sources.find(({ id }) => id === item.sourceId);
      const extraQuote = typeof item.quote === "string" ? item.quote.trim() : "";
      return extraSource &&
        extraQuote.length >= 8 &&
        extraQuote.length <= 1200 &&
        normalize(extraSource.text).includes(normalize(extraQuote))
        ? [{ sourceId: extraSource.id, quote: extraQuote }]
        : [];
    });
    const invalidAdditionalEvidence =
      (row.additionalEvidence !== undefined && !Array.isArray(row.additionalEvidence)) ||
      provided.length !== additionalEvidence.length;
    const explanation = typeof row.explanation === "string" ? row.explanation.slice(0, 600) : "";
    const numericText = target.before.replace(/^Условие\s*\d+\s*\n/i, "");
    const numericMatch = conditionNumbersMatch(
      numericText,
      [quote, ...additionalEvidence.map((item) => item.quote)].join("\n")
    );
    const reason =
      target.skippedReason ||
      (matches.length !== 1 ? "Модель не вернула однозначный результат по этому условию" : "") ||
      (incomplete ? "Не все источники удалось прочитать" : "") ||
      (!evidence ? "Цитата условия не подтверждена текстом указанного источника" : "") ||
      (invalidAdditionalEvidence
        ? "Одна из дополнительных цитат отсутствует в указанном источнике"
        : "") ||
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
      ...(additionalEvidence.length ? { additionalEvidence } : {}),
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
