import { BadRequestException } from "@nestjs/common";
import { isDeepStrictEqual } from "node:util";
import type {
  AiProductDraftResponse,
  ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import type { ParsedDocumentResult } from "../ai-rate-auditor/document-parser.service.js";
import { requiredSupplementIssue } from "../ai-rate-auditor/product-draft-ai.service.js";
import { parseProductDraft } from "../ai-rate-auditor/product-draft-response.js";
import { publicationData } from "../crm-catalog/product-editor-publication.js";
import {
  isBlockingDraftWarning,
  normalizeQuote,
  parseAutomationJson
} from "./catalog-automation-policy.js";

export const CARD_FACT_SECTIONS = {
  basics: "Оформление и таблица ставок",
  payment: "Начисление и выплата процентов",
  operations: "Пополнение, снятие и продление",
  closure: "Досрочное закрытие",
  conditions: "Условия и дополнительные параметры"
};

type Section = keyof typeof CARD_FACT_SECTIONS;
type Proof = { sourceId: string; quote: string };
export type CardFactIssue = {
  message: string;
  section?: Section;
  proof?: Proof;
  conditionBefore?: string;
};
export type CardFactReview = {
  issues: CardFactIssue[];
  resolvedWarnings: Array<Proof & { index: number }>;
};

export function warningsForFactReview(warnings: string[], doc: ParsedDocumentResult) {
  return warnings
    .flatMap((message, index) =>
      !isBlockingDraftWarning(message) ||
      doc.warnings?.includes(message) ||
      /^(?:Подтверждение №|Короткие цитаты|Цитата из S\d+ пересекает|Раздел «|Надбавка ЦБ варианта|Ставка «|Вариант «|Загружены не все источники|Не удалось подтвердить отсутствие смысловых повторов)|отдельное подтверждение из источника отсутствует/i.test(
        message
      )
        ? []
        : [{ index, message }]
    )
    .slice(0, 20);
}

const CARD_FIELDS: Record<Section, readonly (keyof ProductEditorValues)[]> = {
  basics: ["openingChannel", "residentOnly", "minAmountOnline", "minAmountBranch", "minAmountAtm"],
  payment: ["interestPayment", "accrualRules"],
  operations: ["operations"],
  closure: ["earlyClosure"],
  conditions: ["conditions"]
};
const ROW_FIELDS: Record<Section, readonly (keyof ProductEditorValues["rates"][number])[]> = {
  basics: [
    "openingChannel",
    "channelEnabled",
    "amountFrom",
    "amountTo",
    "amountEnabled",
    "termFromDays",
    "termToDays",
    "termMode",
    "termEnabled"
  ],
  payment: ["interestPayment", "accrualRules", "includeCapitalization", "capitalizationFrequency"],
  operations: [],
  closure: [],
  conditions: ["conditions", "parameters", "variantDescription", "customRateDescription"]
};

const string = { type: "STRING" };
export const CARD_REPAIR_SCHEMA = {
  type: "OBJECT",
  required: ["changes"],
  properties: {
    changes: {
      type: "ARRAY",
      maxItems: "48",
      items: {
        type: "OBJECT",
        required: ["section", "rowId", "field", "valueJson", "sourceId", "quote"],
        properties: {
          section: { ...string, enum: Object.keys(CARD_FACT_SECTIONS) },
          rowId: { ...string, nullable: true },
          field: string,
          valueJson: { ...string, maxLength: "30000" },
          sourceId: string,
          quote: { ...string, maxLength: "2000" }
        }
      }
    }
  }
};
export const CONDITION_REPAIR_SCHEMA = {
  type: "OBJECT",
  required: ["changes"],
  properties: {
    changes: {
      type: "ARRAY",
      maxItems: "8",
      items: {
        type: "OBJECT",
        required: ["findingId", "description", "sourceId", "quote"],
        properties: {
          findingId: string,
          description: { ...string, maxLength: "4000" },
          sourceId: string,
          quote: { ...string, maxLength: "2000" }
        }
      }
    }
  }
};

export function repairableFindings(issues: CardFactIssue[]) {
  return issues.flatMap(({ section, proof, message, conditionBefore }, index) =>
    section && proof
      ? [
          {
            section,
            proof,
            message,
            cardFields: CARD_FIELDS[section],
            rowFields: ROW_FIELDS[section],
            ...(conditionBefore ? { conditionBefore, findingId: `F${index + 1}` } : {})
          }
        ]
      : []
  );
}

export function groundedCardProof(
  doc: ParsedDocumentResult,
  sourceId: unknown,
  quote: unknown,
  maxLength = 2000
): Proof | undefined {
  if (typeof sourceId !== "string" || typeof quote !== "string" || quote.length > maxLength)
    return undefined;
  const normalized = normalizeQuote(quote);
  const source = doc.documents
    ? doc.documents.find(({ id }) => id === sourceId)?.document.text
    : sourceId === "S1"
      ? doc.text
      : undefined;
  if (source && normalized.length >= 8 && normalizeQuote(source).includes(normalized))
    return { sourceId, quote: quote.trim() };
  return undefined;
}

function applyConditionChanges(
  values: ProductEditorValues,
  doc: ParsedDocumentResult,
  findings: ReturnType<typeof repairableFindings>,
  changes: Array<Record<string, unknown> | null>
) {
  const replacements = new Map<string, { description: string; proof: Proof }>();
  for (const change of changes) {
    const finding = findings.find(({ findingId }) => findingId === change?.findingId);
    const description = typeof change?.description === "string" ? change.description.trim() : "";
    if (!change || !finding?.conditionBefore || !description || description.length > 4000)
      return null;
    const before = normalizeQuote(finding.conditionBefore);
    if (replacements.has(before)) return null;
    const proof =
      change.sourceId === "" && change.quote === ""
        ? groundedCardProof(doc, finding.proof.sourceId, finding.proof.quote)
        : groundedCardProof(doc, change.sourceId, change.quote);
    if (!proof) return null;
    replacements.set(before, { description, proof });
  }
  const applied = new Set<string>();
  const evidence: AiProductDraftResponse["evidence"] = [];
  const amend = (section: string, label: string, value: string) => {
    const before = normalizeQuote(
      [...new Set([label.trim(), value.trim()].filter(Boolean))].join("\n")
    );
    const item = replacements.get(before);
    if (!item || item.description === value) return value;
    applied.add(before);
    if (
      !evidence.some(
        (entry) =>
          entry.section === section &&
          entry.quote === item.proof.quote &&
          entry.sourceId === item.proof.sourceId
      )
    )
      evidence.push({ section, ...item.proof });
    return item.description;
  };
  for (const row of values.rates) {
    const section = `rates:${row.id}`;
    for (const condition of row.conditions ?? [])
      condition.description = amend(section, condition.title, condition.description);
    for (const parameter of row.parameters ?? [])
      parameter.value = amend(section, parameter.name, parameter.value);
    if (row.customRateDescription)
      row.customRateDescription = amend(section, "", row.customRateDescription);
  }
  if (values.conditions.enabled)
    for (const condition of values.conditions.items)
      condition.description = amend("conditions", condition.title, condition.description);
  return applied.size === replacements.size ? evidence : null;
}

// The model may propose values only for known fields of grounded findings. It cannot
// add/remove rows, overwrite other sections, or alter rates and source URLs.
export function applyCardRepair(
  original: AiProductDraftResponse,
  doc: ParsedDocumentResult,
  sourceUrl: string,
  findings: ReturnType<typeof repairableFindings>,
  text: string
): AiProductDraftResponse | null {
  if (doc.incomplete) return null;
  const values = structuredClone(original.values);
  const evidence = [...original.evidence];
  const targets = new Set<string>();
  try {
    const answer = parseAutomationJson(text) as {
      changes?: Array<Record<string, unknown> | null>;
    } | null;
    if (!Array.isArray(answer?.changes) || !answer.changes.length || answer.changes.length > 48)
      return null;
    const conditionsOnly = findings.every(({ conditionBefore }) => !!conditionBefore);
    if (conditionsOnly) {
      const proof = applyConditionChanges(values, doc, findings, answer.changes);
      if (!proof) return null;
      evidence.push(...proof);
    }
    for (const change of conditionsOnly ? [] : answer.changes) {
      if (
        !change ||
        typeof change.field !== "string" ||
        typeof change.valueJson !== "string" ||
        change.valueJson.length > 30_000
      )
        return null;
      const scope = findings.find(({ section }) => section === change.section);
      if (!scope) return null;
      const row =
        change.rowId === null ? undefined : values.rates.find(({ id }) => id === change.rowId);
      if (change.rowId !== null && !row) return null;
      const target = row ? `rates:${row.id}` : scope.section;
      const allowed: readonly string[] = row ? scope.rowFields : scope.cardFields;
      const key = JSON.stringify([row?.id ?? null, change.field]);
      const proof = groundedCardProof(doc, change.sourceId, change.quote);
      if (!proof || !allowed.includes(change.field) || targets.has(key)) return null;
      targets.add(key);
      const updated: unknown = JSON.parse(change.valueJson);
      if (isDeepStrictEqual(Reflect.get(row ?? values, change.field), updated)) return null;
      Reflect.set(row ?? values, change.field, updated);
      evidence.push({ section: target, ...proof });
    }
    if (evidence.length > 1000) return null;
    const parsed = parseProductDraft(
      JSON.stringify({ values, evidence, warnings: original.warnings }),
      original.values,
      doc
    );
    if (requiredSupplementIssue(parsed.values, sourceUrl, doc)) return null;
    publicationData(parsed.values);
    return { ...original, ...parsed };
  } catch (error) {
    if (error instanceof BadRequestException || error instanceof SyntaxError) return null;
    throw error;
  }
}
