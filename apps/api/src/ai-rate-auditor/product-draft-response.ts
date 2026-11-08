import { BadRequestException } from "@nestjs/common";
import type {
  AiProductDraftEvidence,
  ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import { DraftFieldFormatError, validateDraftValues } from "./product-draft-validation.js";
import { cbrOffsetEvidence } from "@bank-scanner/contracts/ai-rate-auditor";
import type { ParsedDocumentResult } from "./document-parser.service.js";
import { DRAFT_SHARED_RATE_FIELDS } from "./product-draft-schema.js";

const fail = (message: string): never => {
  throw new BadRequestException(message);
};
export class DraftEvidenceError extends BadRequestException {
  constructor(
    readonly draft: Record<string, unknown>,
    readonly issues: Array<{ index: number; section: string; sourceId: string; quote: string }>
  ) {
    super(
      `Не подтверждены цитаты (${issues.length}). Разделы: ${[...new Set(issues.map(({ section }) => section))].slice(0, 8).join(", ")}. Карточка не изменена.`
    );
  }
}

export class DraftOperationsFormatError extends BadRequestException {
  constructor(readonly draft: Record<string, unknown>, message: string) {
    super(message);
  }
}

export function replaceDraftOperations(problem: DraftOperationsFormatError, text: string): string {
  const operations = record(record(decodeDraftJson(text)).operations);
  const candidate = record(problem.draft.values);
  const before = candidate.operations;
  if (before && typeof before === "object" && !Array.isArray(before)) {
    for (const key of ["replenishment", "withdrawal", "renewal"]) {
      const previous = (before as Record<string, unknown>)[key];
      if (!previous || typeof previous !== "object" || Array.isArray(previous)) continue;
      const next = record(operations[key]);
      const nextText = normalize([next.text, next.conditions].filter((value) => typeof value === "string").join(" "));
      for (const field of ["enabled", "hasConditions"]) {
        const value = (previous as Record<string, unknown>)[field];
        if (typeof value === "boolean" && next[field] !== value) throw problem;
      }
      for (const field of ["text", "conditions"]) {
        const value = (previous as Record<string, unknown>)[field];
        if (typeof value === "string" && !nextText.includes(normalize(value))) throw problem;
      }
    }
  }
  return JSON.stringify({
    ...problem.draft,
    values: { ...candidate, operations }
  });
}

function moveLongOperationDescriptions(operations: unknown) {
  if (!operations || typeof operations !== "object" || Array.isArray(operations)) return;
  const section = operations as Record<string, unknown>;
  for (const key of ["replenishment", "withdrawal", "renewal"]) {
    const value = section[key];
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    const { enabled, hasConditions, text, conditions } = item;
    if (enabled !== true || hasConditions !== true || typeof text !== "string" ||
        text.length <= 500 || typeof conditions !== "string") continue;
    const details = conditions && conditions !== text ? `${text}\n\n${conditions}` : text;
    if (details.length > 4000) continue;
    item.text = "";
    item.conditions = details;
  }
}

export function replaceDraftEvidence(problem: DraftEvidenceError, text: string): string {
  try {
    const answer = record(decodeDraftJson(text));
    if (!Array.isArray(answer.replacements) || answer.replacements.length !== problem.issues.length)
      throw problem;
    const byIndex = new Map<number, { sourceId: string; quote: string }>();
    for (const item of answer.replacements.map(record)) {
      const issue = problem.issues.find(({ index }) => index === item.index);
      if (
        !issue ||
        byIndex.has(issue.index) ||
        typeof item.sourceId !== "string" ||
        typeof item.quote !== "string" ||
        item.quote.trim().length < 8 ||
        item.quote.length > 2000
      )
        throw problem;
      byIndex.set(issue.index, { sourceId: item.sourceId, quote: item.quote });
    }
    return JSON.stringify({
      ...problem.draft,
      evidence: (problem.draft.evidence as unknown[]).map((item, index) =>
        byIndex.has(index) ? { ...record(item), ...byIndex.get(index) } : item
      )
    });
  } catch {
    throw problem;
  }
}
const restorableSections: Record<
  string,
  { label: string; keys: Array<keyof ProductEditorValues> }
> = {
  payment: {
    label: "Начисление и выплата процентов",
    keys: ["interestPayment", "accrualRules"]
  },
  operations: { label: "Пополнение, снятие и продление", keys: ["operations"] },
  closure: { label: "Досрочное закрытие", keys: ["earlyClosure"] },
  conditions: { label: "Общие условия", keys: ["conditions"] }
};
const normalize = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim();
const quoteTypography = (text: string) =>
  text
    .replace(/[«»„“”]/g, '"')
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/(\d)[.,](\d+)(?=\s*%)/g, "$1,$2");
function sourceQuote(source: string, quote: string): string | null {
  const normalized = normalize(quote);
  if (source.includes(normalized)) return quote;
  // Only character-for-character typography changes are allowed. No fuzzy search,
  // removed words, merged fragments, changed operators or cross-document recovery.
  if (normalized.length < 8) return null;
  const index = quoteTypography(source).indexOf(quoteTypography(normalized));
  return index < 0 ? null : source.slice(index, index + normalized.length);
}
function pdfPageQuote(source: string, quote: string): string | null {
  const text = quoteTypography(source);
  const target = quoteTypography(normalize(quote));
  if (target.length < 80) return null;
  const matches: string[] = [];
  let from = 0;
  for (let attempts = 0; attempts < 8; attempts++) {
    const start = text.indexOf(target.slice(0, 40), from);
    if (start < 0) break;
    from = start + 1;
    let prefix = 40;
    while (prefix < target.length && text[start + prefix] === target[prefix]) prefix++;
    if (target.length - prefix < 40 || text[start + prefix - 1] !== " ") continue;
    // A numbered footnote may interrupt a sentence immediately before pdf-parse's
    // page footer. Restore the WHOLE source span; never silently remove that footnote.
    const gap = text.slice(start + prefix, start + prefix + 2000);
    if (!/^\d{1,2}\s+\p{Lu}/u.test(gap)) continue;
    const footer = /--\s+(\d+)\s+of\s+(\d+)\s+--\s+/.exec(gap);
    if (!footer || Number(footer[1]) < 1 || Number(footer[1]) >= Number(footer[2])) continue;
    const continuation = start + prefix + footer.index + footer[0].length;
    const suffix = target.slice(prefix);
    if (!text.startsWith(suffix, continuation)) continue;
    matches.push(source.slice(start, continuation + suffix.length));
  }
  return text.indexOf(target.slice(0, 40), from) < 0 && matches.length === 1 ? matches[0]! : null;
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : fail("Модель вернула некорректный черновик.");
}
function numbers(text: string): number[] {
  return [...text.replace(/(\d)[\u00a0\u202f](?=\d)/g, "$1").matchAll(/-?\d+(?:[.,]\d+)?/g)].map(
    (match) => Number(match[0].replace(",", "."))
  );
}
function shortQuoteContexts(source: string, quote: string): string[] {
  const value = normalize(quote);
  if (!/^[+-]?\d+(?:[.,]\d+)?\s*%(?:\s+[+-]?\d+(?:[.,]\d+)?\s*%)*$/.test(value)) return [];
  const contexts: string[] = [];
  let from = 0;
  while (from < source.length) {
    const index = source.indexOf(value, from);
    if (index < 0) break;
    from = index + value.length;
    // Never turn "16%", "-6%" or a decimal fragment into evidence for "6%".
    if (index > 0 && /[\d.,+\-−]/.test(source[index - 1]!)) continue;
    if (/\d/.test(source[from] ?? "")) continue;
    const context = source.slice(Math.max(0, index - 200), Math.min(source.length, from + 200));
    if (context.length < 8) return [];
    contexts.push(context);
    if (contexts.length > 8) return [];
  }
  return [...new Set(contexts)];
}
function decodeDraftJson(text: string): unknown {
  const trimmed = text.trim();
  // Some proxies ignore JSON mode and wrap a complete answer in a Markdown code block.
  // Unwrap only the entire block; never extract a fragment or repair financial values.
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n\s*```$/i.exec(trimmed);
  return JSON.parse(fenced ? fenced[1]! : trimmed);
}
export function parseProductDraft(
  text: string,
  original: ProductEditorValues,
  doc: ParsedDocumentResult,
  options: {
    clearUnverifiedRates?: boolean;
    restoreUnverifiedSections?: boolean;
    recoverEvidence?: boolean;
    compactRates?: boolean;
  } = {}
) {
  let decoded: unknown;
  try {
    decoded = decodeDraftJson(text);
  } catch {
    return fail("Модель вернула повреждённый JSON. Карточка не изменена.");
  }
  const raw = record(decoded);
  const candidate = record(raw.values);
  if (raw.commonRateFields !== undefined) {
    if (!options.compactRates || !Array.isArray(candidate.rates))
      return fail("Получен неожиданный компактный формат карточки.");
    const common = record(raw.commonRateFields);
    // These technical values are assigned by the editor, never inherited from a model row.
    for (const key of ["schemaVersion", "tableVersion", "manualReturn"]) delete common[key];
    const unknown = Object.keys(common).find((key) => !DRAFT_SHARED_RATE_FIELDS.includes(key));
    if (unknown)
      return fail(
        `В общих параметрах ставок обнаружено неподдерживаемое поле${/^[a-z][a-z\d_]{0,39}$/i.test(unknown) ? ` «${unknown}»` : ""}.`
      );
    candidate.rates = candidate.rates.map((item) => {
      const expanded = { ...common, ...record(item) };
      restoreUnusedRateTitle(expanded);
      if (DRAFT_SHARED_RATE_FIELDS.some((key) => !Object.hasOwn(expanded, key)))
        return fail("В компактном ответе не заполнены общие или индивидуальные поля ставки.");
      return expanded;
    });
    delete raw.commonRateFields;
  }
  // The editor owns technical format versions, identity, URLs and computed manual returns.
  // Financial fields still go through the authoritative validator and source evidence below.
  candidate.schemaVersion = original.schemaVersion;
  candidate.bankPublicId = original.bankPublicId;
  candidate.name = original.name;
  candidate.actionLinks = original.actionLinks;
  if (Array.isArray(candidate.rates))
    for (const row of candidate.rates) {
      const rate = record(row);
      if (options.recoverEvidence) restoreUnusedRateTitle(rate);
      rate.manualReturn = null;
      rate.tableVersion = 1;
      for (const condition of Array.isArray(rate.conditions) ? rate.conditions : []) {
        const item = record(condition);
        for (const key of ["buttonLabel", "buttonUrl", "actionLabel", "actionUrl"])
          delete item[key];
      }
    }
  if (raw.rateEvidenceGroups !== undefined) {
    if (
      !options.compactRates ||
      !Array.isArray(candidate.rates) ||
      !Array.isArray(raw.evidence) ||
      !Array.isArray(raw.rateEvidenceGroups) ||
      raw.rateEvidenceGroups.length > 200
    )
      return fail("Некорректный компактный список подтверждений ставок.");
    const rateIds = new Set(candidate.rates.map((row) => record(row).id));
    for (const item of raw.rateEvidenceGroups) {
      const { rowIds, sourceId, quote } = record(item);
      if (
        !Array.isArray(rowIds) ||
        !rowIds.length ||
        rowIds.length > 200 ||
        new Set(rowIds).size !== rowIds.length ||
        rowIds.some((id) => typeof id !== "string" || !rateIds.has(id)) ||
        typeof sourceId !== "string" ||
        typeof quote !== "string" ||
        quote.trim().length < 8 ||
        quote.length > 2000 ||
        raw.evidence.length + rowIds.length > 1000
      )
        return fail("В общем подтверждении ставок указаны неизвестные строки или неверная цитата.");
      raw.evidence.push(...rowIds.map((id) => ({ section: `rates:${id}`, sourceId, quote })));
    }
    delete raw.rateEvidenceGroups;
  }
  const commonConditions = record(candidate.conditions).items;
  for (const condition of Array.isArray(commonConditions) ? commonConditions : []) {
    const item = record(condition);
    for (const key of ["buttonLabel", "buttonUrl", "actionLabel", "actionUrl"]) delete item[key];
  }
  if (options.recoverEvidence) moveLongOperationDescriptions(candidate.operations);
  let values: ProductEditorValues;
  try {
    values = validateDraftValues(candidate, original);
  } catch (error) {
    if (options.recoverEvidence && error instanceof DraftFieldFormatError && error.field === "operations")
      throw new DraftOperationsFormatError(raw, error.message);
    throw error;
  }
  if (!values.rates.length)
    return fail("В источнике не удалось выделить варианты ставок. Карточка не изменена.");
  if (
    !Array.isArray(raw.warnings) ||
    raw.warnings.length > 300 ||
    raw.warnings.some((item) => typeof item !== "string" || item.length > 2000)
  )
    return fail("Модель вернула некорректный список непроверенных полей.");
  const warnings = raw.warnings as string[];
  if (!Array.isArray(raw.evidence) || raw.evidence.length > 1000)
    return fail("Модель не указала подтверждение параметров источниками.");
  const sourceDocuments = doc.documents ?? [{ id: "S1", document: doc }];
  const pdfSources = new Set(
    sourceDocuments.filter(({ document }) => document.format === "pdf").map(({ id }) => id)
  );
  const documents = new Map(
    sourceDocuments.map(({ id, document }) => [id, normalize(document.text)])
  );
  const sections = new Map<string, string>();
  for (const section of ["basics", "payment", "operations", "closure", "conditions"])
    sections.set(section, section);
  // Accept explicit editor field paths as aliases, never guess a row by position or title.
  for (const field of [
    "openingChannel",
    "minAmountOnline",
    "minAmountBranch",
    "minAmountAtm",
    "residentOnly",
    "currencyCode",
    "productType"
  ])
    sections.set(field, "basics");
  for (const field of ["accrualRules", "interestPayment"]) sections.set(field, "payment");
  sections.set("earlyClosure", "closure");
  for (const field of ["replenishment", "withdrawal", "renewal"])
    sections.set(`operations.${field}`, "operations");
  for (const row of values.rates) sections.set(`rates:${row.id}`, `rates:${row.id}`);
  for (const row of values.rates) {
    const section = `rates:${row.id}`;
    for (const field of ["conditions", "parameters", "periods", "accrualRules", "interestPayment"])
      if (!sections.has(`${section}.${field}`)) sections.set(`${section}.${field}`, section);
  }
  const verifiedRateNumbers = new Map<string, number[]>();
  const rejectedSections = new Set<string>();
  const issues: DraftEvidenceError["issues"] = [];
  const evidence: AiProductDraftEvidence[] = raw.evidence.flatMap((rawItem, index) => {
    const item = record(rawItem);
    const section =
      typeof item.section === "string" ? sections.get(item.section.trim()) : undefined;
    let sourceId = typeof item.sourceId === "string" ? item.sourceId.trim().toUpperCase() : "";
    const detail = (message: string) =>
      fail(`Подтверждение №${index + 1}: ${message} Карточка не изменена.`);
    if (!section) return detail("неизвестный раздел или отсутствующий вариант ставки.");
    if (!sourceId && !options.recoverEvidence) return detail("не указан источник цитаты.");
    if (typeof item.quote !== "string" || !item.quote.trim() || item.quote.length > 20000)
      return detail("некорректная длина или формат цитаты из источника.");
    let source = documents.get(sourceId);
    let regularQuote = source ? sourceQuote(source, item.quote) : null;
    const restoredQuote =
      source && regularQuote === null && pdfSources.has(sourceId)
        ? pdfPageQuote(source, item.quote)
        : null;
    if (
      regularQuote === null &&
      restoredQuote === null &&
      options.recoverEvidence &&
      normalize(item.quote).length >= 8
    ) {
      const quote = normalize(item.quote);
      const matches = [...documents].filter(([, text]) => text.includes(quote));
      if (matches.length === 1) {
        [sourceId, source] = matches[0]!;
        regularQuote = item.quote;
      }
    }
    const verifiedQuote = regularQuote ?? restoredQuote;
    if (!source || verifiedQuote === null) {
      if (options.recoverEvidence) {
        issues.push({ index, section, sourceId, quote: item.quote.slice(0, 2000) });
        return [];
      }
      if (source && options.restoreUnverifiedSections && restorableSections[section]) {
        rejectedSections.add(section);
        warnings.push(
          `Подтверждение №${index + 1}: цитата раздела «${restorableSections[section]!.label}» не найдена в источнике ${sourceId} и не принята.`
        );
        return [];
      }
      return detail(
        `Цитата модели не найдена в указанном источнике ${sourceId} (раздел ${section}).`
      );
    }
    if (restoredQuote)
      warnings.push(
        `Цитата из ${sourceId} пересекает границу страниц PDF. Восстановлен полный фрагмент со сноской; проверьте её ограничения.`
      );
    else if (verifiedQuote !== item.quote)
      warnings.push(
        `Оформление цитаты из ${sourceId} сверено с источником; показана исходная формулировка.`
      );
    // Context added for readability cannot introduce new numeric support for a model's rate.
    verifiedRateNumbers.set(section, [
      ...(verifiedRateNumbers.get(section) ?? []),
      ...numbers(item.quote)
    ]);
    if (item.quote.trim().length < 8) {
      const contexts = shortQuoteContexts(source, verifiedQuote);
      if (!contexts.length)
        return detail("слишком короткая цитата; достоверный контекст из источника не найден.");
      warnings.push(
        `Короткие цитаты ставок дополнены проверенным контекстом из источника ${sourceId}. Проверьте соответствие категории клиента и условий выбранному варианту ставки.`
      );
      return contexts.map((quote) => ({ section, sourceId, quote }));
    }
    // Proxies may ignore the schema's 2000-character limit. Verify the WHOLE quote first,
    // then split it losslessly; an invented tail must never be silently discarded.
    const count = Math.ceil(verifiedQuote.length / 2000);
    const quote = verifiedQuote;
    return Array.from({ length: count }, (_, part) => ({
      section,
      sourceId,
      quote: quote.slice(
        Math.floor((part * quote.length) / count),
        Math.floor(((part + 1) * quote.length) / count)
      )
    }));
  });
  if (issues.length) throw new DraftEvidenceError(raw, issues);
  if (evidence.length > 1000)
    return fail("Слишком много подтверждений параметров. Карточка не изменена.");
  if (
    options.recoverEvidence &&
    !doc.incomplete &&
    values.productType === "deposit" &&
    values.earlyClosure.kind === "recalculate" &&
    values.earlyClosure.rate === null
  ) {
    const closure = evidence
      .filter(({ section }) => section === "closure")
      .map(({ quote }) => normalize(quote));
    const tariff = /ставк[а-яё]*\s+(?:вклад[а-яё]*\s+)?[«"„“]?до\s+востребования/iu;
    const proof = closure.find(
      (quote) =>
        tariff.test(quote) &&
        /досроч|расторжен|возврат|за весь период фактического действия/iu.test(quote)
    );
    if (proof) {
      const supplied = values.earlyClosure.descriptions.recalculate?.trim();
      values.earlyClosure = {
        kind: "custom",
        rate: null,
        rateInput: "",
        descriptions: { custom: supplied && tariff.test(supplied) ? supplied : proof }
      };
    }
  }
  if (options.restoreUnverifiedSections) {
    for (const [section, { label, keys }] of Object.entries(restorableSections)) {
      if (!rejectedSections.has(section) && evidence.some((proof) => proof.section === section))
        continue;
      for (const key of keys) Object.assign(values, { [key]: structuredClone(original[key]) });
      // A valid second quote cannot validate all claims made using a rejected quote.
      for (let index = evidence.length - 1; index >= 0; index--)
        if (evidence[index]!.section === section) evidence.splice(index, 1);
      warnings.push(
        `Раздел «${label}» не подтверждён: изменения ИИ не приняты, сохранены исходные настройки карточки. Проверьте раздел вручную; исходные значения не являются подтверждением условий нового источника.`
      );
    }
  }
  for (const row of values.rates) {
    const proofs = evidence.filter((item) => item.section === `rates:${row.id}`);
    if (!proofs.length)
      return fail(`Для варианта «${row.variantName || row.id}» нет подтверждения из источника.`);
    const supported = verifiedRateNumbers.get(`rates:${row.id}`) ?? [];
    // A linked period is backed by the referenced row's independently verified rate.
    const numericFields = [
      row,
      ...(row.periods ?? []).filter((period) => period.rateSource !== "row")
    ];
    for (const field of numericFields) {
      const value = field.ratePercent;
      if (
        value === null ||
        supported.some((number) => Math.abs(Math.abs(number) - Math.abs(value)) < 0.00001)
      )
        continue;
      if (!options.clearUnverifiedRates)
        return fail(
          `Проценты варианта «${row.variantName || row.id}» не подтверждены его цитатами. Проверьте источник.`
        );
      field.ratePercent = null;
      warnings.push(
        `Вариант «${row.variantName || row.id}»: неподтверждённый процент ${value}% удалён из предложения. Проверьте ставку и условия по источнику и заполните пустое поле вручную.`
      );
    }
    if (
      row.durationMode === "cbr" &&
      (row.cbrOffset == null ||
        !cbrOffsetEvidence(proofs.map((proof) => proof.quote).join("\n"), row.cbrOffset))
    ) {
      row.cbrOffset = null;
      warnings.push(
        `Надбавка ЦБ варианта «${row.variantName || row.id}»: точная формула и её знак не подтверждены. Заполните вручную.`
      );
    }
    if (
      row.periods?.some(
        (period) =>
          period.rateSource === "row" && !values.rates.some((r) => r.id === period.sourceRowId)
      )
    )
      return fail("В черновике есть ссылка на отсутствующий вариант ставки.");
    if (
      row.ratePercent === null &&
      !(row.durationMode === "custom" && row.customRateDescription?.trim())
    )
      warnings.push(
        `Ставка «${row.variantName || row.id}»: проверьте незаполненное числовое значение.`
      );
  }
  // Resolve after every row has been checked, so response ordering cannot bypass validation.
  for (const row of values.rates) {
    for (const period of row.periods ?? []) {
      if (period.rateSource !== "row") continue;
      const linked = values.rates.find((item) => item.id === period.sourceRowId)!;
      if (
        linked.ratePercent === null ||
        (period.ratePercent !== null && period.ratePercent !== linked.ratePercent)
      ) {
        if (!options.clearUnverifiedRates)
          return fail(
            `Проценты связанного периода варианта «${row.variantName || row.id}» не подтверждены ставкой источника.`
          );
        warnings.push(
          `Вариант «${row.variantName || row.id}»: проверьте ставку связанного периода; используется только проверенное значение из варианта «${linked.variantName || linked.id}».`
        );
      }
      period.ratePercent = linked.ratePercent;
    }
  }
  for (const [section, label] of [
    ["basics", "Основные параметры"],
    ["payment", "Выплата и начисление процентов"],
    ["operations", "Пополнение, снятие и продление"],
    ["closure", "Досрочное закрытие"],
    ["conditions", "Общие условия"]
  ] as const) {
    if (section === "conditions" && !values.conditions.enabled) continue;
    if (
      !evidence.some((item) => item.section === section) &&
      !(options.restoreUnverifiedSections && restorableSections[section])
    )
      warnings.push(
        `${label}: отдельное подтверждение из источника отсутствует; проверьте раздел вручную, включая значения по умолчанию.`
      );
  }
  if (doc.incomplete)
    warnings.push(
      "Загружены не все источники. Предложение может содержать не все варианты ставок и условия."
    );
  warnings.push(...(doc.warnings ?? []));
  return { values, warnings: [...new Set(warnings)], evidence };
}

// The explicit variant name takes precedence in the editor and the public card.
function restoreUnusedRateTitle(rate: Record<string, unknown>) {
  if (
    typeof rate.variantName === "string" &&
    rate.variantName.trim() &&
    rate.variantName.length <= 180 &&
    rate.customTitle == null
  )
    rate.customTitle = "";
}
