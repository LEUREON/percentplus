import { createHash, randomUUID } from "node:crypto";
import { BadRequestException, ConflictException } from "@nestjs/common";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { rateDurationMode } from "@bank-scanner/contracts/product-editor-public";
import type {
  AiAuditComparison,
  AiCardChange,
  AiCardPlan
} from "@bank-scanner/contracts/ai-rate-auditor";
import type { EvidenceSource } from "./audit-comparison.js";
import { applyComparedRate } from "./apply-rate.js";
import { buildAuditTargets } from "./audit-targets.js";

export const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const txt = (v: unknown, max = 5000) =>
  typeof v === "string" && v.trim().length <= max ? v.trim() : "";
const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const numbers = (s: string) =>
  (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((v) => Number(v.replace(",", ".")));
export const cardSnapshotHash = (v: ProductEditorValues) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

export function setComparedText(values: ProductEditorValues, targetId: string, value: string) {
  for (const row of values.rates) {
    if (targetId === `title:${row.id}`) {
      row.variantName = value;
      row.customTitle = value;
      row.titles[row.rateKind] = value;
      return;
    }
    if (targetId === `description:${row.id}`) {
      if (value.length > 140) {
        const list = (row.conditions ??= []);
        const id = `${row.id}-ai-description`;
        const existing = list.find((c) => c.id === id || norm(c.description) === norm(value));
        if (existing) existing.description = value;
        else
          list.push({
            id,
            title: row.variantName || row.customTitle || "Условия ставки",
            description: value
          });
        row.descriptions[row.rateKind] = "При выполнении условий.";
      } else row.descriptions[row.rateKind] = value;
      return;
    }
    if (targetId === `custom_description:${row.id}`) {
      row.customRateDescription = value;
      return;
    }
    if (targetId === `period_description:${row.id}`) {
      row.periodDescription = value;
      return;
    }
    for (const c of row.conditions ?? []) {
      if (targetId === `condition:${row.id}:${c.id}`) {
        c.description = value;
        return;
      }
      if (targetId === `condition_title:${row.id}:${c.id}`) {
        c.title = value;
        return;
      }
    }
    for (const p of row.parameters ?? [])
      if (targetId === `parameter:${row.id}:${p.id}`) {
        p.value = value;
        return;
      }
    for (const period of row.periods ?? []) {
      if (targetId === `period:${row.id}:${period.id}`) {
        return;
      }
    }
    if (targetId === `formula:${row.id}`) {
      return;
    }
  }
  for (const c of values.conditions.items) {
    if (targetId === `condition:${c.id}`) {
      c.description = value;
      return;
    }
    if (targetId === `condition_title:${c.id}`) {
      c.title = value;
      return;
    }
  }
  if (
    targetId.startsWith("period:") ||
    targetId.startsWith("formula:") ||
    targetId.startsWith("parameter:") ||
    targetId === "legacy:special"
  ) {
    return;
  }
  throw new BadRequestException("Этот текст требует изменения в редакторе.");
}

export function parseCardPlan(
  raw: string,
  values: ProductEditorValues,
  comparisons: AiAuditComparison[],
  sources: EvidenceSource[],
  complete: boolean
): AiCardPlan {
  const answer = obj(
    JSON.parse(
      raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
    )
  );
  const changes: AiCardChange[] = [];
  const warnings: string[] = [];
  let textEvidence = true;
  for (const c of comparisons.filter((c) => c.status === "mismatch")) {
    if (!sources.some((s) => s.id === c.sourceId && norm(s.text).includes(norm(c.sourceQuote))))
      textEvidence = false;
  }
  if (!Array.isArray(answer.cardChanges))
    warnings.push("Модель не вернула раздел проверки всей карточки; запустите анализ заново");
  const evidence = (sourceId: unknown, quote: unknown) => {
    const source = sources.find((s) => s.id === sourceId);
    const q = txt(quote);
    if (!source || !q || (!norm(source.text).includes(norm(q)) && !source.visual)) return null;
    if (!norm(source.text).includes(norm(q))) textEvidence = false;
    return { id: randomUUID(), sourceId: source.id, sourceQuote: q };
  };
  for (const c of comparisons.filter((c) => c.status === "mismatch" && c.unit === "text")) {
    const e = evidence(c.sourceId, c.sourceQuote);
    if (!e || typeof c.after !== "string") continue;
    try {
      setComparedText(structuredClone(values), c.id, c.after);
      changes.push({ ...e, type: "text", label: c.label, targetId: c.id, value: c.after });
    } catch {
      warnings.push(`Нужен редактор: ${c.label}`);
    }
  }
  const additions = Array.isArray(answer.cardChanges) ? answer.cardChanges : [];
  if (additions.length > 100)
    warnings.push("Слишком много новых изменений; требуется ручная проверка");
  for (const rawChange of additions.slice(0, 100)) {
    const c = obj(rawChange),
      e = evidence(c.sourceId, c.sourceQuote);
    if (!e || c.confidence !== "high") {
      warnings.push("Новое изменение не подтверждено источником");
      continue;
    }
    if (c.type === "remove_condition") {
      const rowId = c.rowId == null ? null : txt(c.rowId, 100),
        conditionId = txt(c.conditionId, 100);
      const list =
        rowId === null
          ? values.conditions.items
          : values.rates.find((r) => r.id === rowId)?.conditions;
      const existing = list?.find((v) => v.id === conditionId);
      const quote = norm(e.sourceQuote);
      if (
        !existing ||
        !quote.includes(norm(existing.title)) ||
        !/(?:отменен|отменён|отменено|отменена|больше не требуется|более не требуется|исключен|исключён|исключено|исключена)/.test(
          quote
        ) ||
        /будет|планируется|не отмен|не исключ|по-прежнему|сохраняется/.test(quote) ||
        !norm(sources.find((s) => s.id === e.sourceId)?.text ?? "").includes(quote) ||
        [...quote.matchAll(/(\d{2})\.(\d{2})\.(\d{4})/g)].some(
          (m) => `${m[3]}-${m[2]}-${m[1]}` > new Date().toISOString().slice(0, 10)
        )
      ) {
        warnings.push("Удаление условия не подтверждено явной отменой банком");
        continue;
      }
      changes.push({
        ...e,
        type: "remove_condition",
        rowId,
        conditionId,
        label: `Удалить условие: ${existing.title}`
      });
    } else if (c.type === "archive") {
      const quote = norm(e.sourceQuote);
      const explicit =
        /архивн|при[её]м.*(?:прекращ[её]н|заверш[её]н)|закрыт для открытия|больше не (?:открывается|доступен)/i.test(
          quote
        );
      const date = txt(c.effectiveDate, 10);
      if (
        !explicit ||
        !quote.includes(norm(values.name)) ||
        (date &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > new Date().toISOString().slice(0, 10))) ||
        !norm(sources.find((s) => s.id === e.sourceId)?.text ?? "").includes(quote) ||
        /будет|планируется|собирается/.test(quote) ||
        [...quote.matchAll(/(\d{2})\.(\d{2})\.(\d{4})/g)].some(
          (m) => `${m[3]}-${m[2]}-${m[1]}` > new Date().toISOString().slice(0, 10)
        )
      ) {
        warnings.push(
          "Архивный статус не подтверждён явным действующим сообщением о данном вкладе"
        );
        continue;
      }
      changes.push({ ...e, type: "archive", label: "Перенести вклад в архив" });
    } else if (c.type === "add_condition") {
      const title = txt(c.title, 300),
        description = txt(c.description);
      const rowId = c.rowId == null ? null : txt(c.rowId, 100);
      if (
        !title ||
        !description ||
        !norm(e.sourceQuote).includes(norm(description)) ||
        (rowId !== null && !values.rates.some((r) => r.id === rowId))
      ) {
        warnings.push("Новое условие имеет неполное описание или неизвестную строку");
        continue;
      }
      const existing =
        rowId === null
          ? values.conditions.enabled
            ? values.conditions.items
            : []
          : (values.rates.find((r) => r.id === rowId)!.conditions ?? []);
      if (
        existing.some(
          (v) => norm(v.title) === norm(title) || norm(v.description) === norm(description)
        )
      )
        continue;
      if (
        changes.some(
          (v) =>
            v.type === "add_condition" &&
            v.rowId === rowId &&
            (norm(v.title) === norm(title) || norm(v.description) === norm(description))
        )
      )
        continue;
      changes.push({
        ...e,
        type: "add_condition",
        label: `Добавить условие: ${title}`,
        rowId,
        title,
        description
      });
    } else if (c.type === "add_rate") {
      const template = values.rates.find((r) => r.id === c.templateRowId);
      const rateKind = c.rateKind === "base" ? "base" : "conditional";
      const title = txt(c.title, 300),
        conditionTitle = txt(c.conditionTitle, 300),
        conditionText = txt(c.conditionText);
      const rate = number(c.ratePercent),
        bonus = number(c.bonusPercent),
        term = number(c.termDays),
        from = number(c.amountFrom),
        to = number(c.amountTo);
      const ns = numbers(e.sourceQuote);
      const numericComparison = comparisons.find(
        (v) => v.id === `rate:${template?.id}` && v.status !== "unverified"
      );
      const base = numericComparison?.after;
      const derivation =
        bonus !== null &&
        bonus > 0 &&
        typeof base === "number" &&
        ns.includes(bonus) &&
        rate !== null &&
        Math.abs(base + bonus - rate) < 0.00001;
      if (
        !template ||
        rateDurationMode(template) !== "all" ||
        template.tiers?.length ||
        !title ||
        rate === null ||
        rate < 0 ||
        rate > 100 ||
        (!ns.includes(rate) && !derivation) ||
        (rateKind === "conditional" && (!conditionTitle || !conditionText)) ||
        !norm(e.sourceQuote).includes(norm(conditionText)) ||
        !["any", "online", "branch"].includes(String(c.openingChannel)) ||
        (term !== null &&
          (!Number.isInteger(term) || term < 1 || term > 36500 || !ns.includes(term))) ||
        (from !== null && (from < 0 || !ns.includes(from))) ||
        (to !== null && (to < 0 || !ns.includes(to))) ||
        (from !== null && to !== null && from > to)
      ) {
        warnings.push(
          "Новая строка ставок не имеет полного подтверждения ставки, диапазона или условия"
        );
        continue;
      }
      changes.push({
        ...e,
        type: "add_rate",
        rateKind,
        label: `Добавить ставку: ${title} — ${rate}%`,
        templateRowId: template.id,
        title,
        ratePercent: rate,
        bonusPercent: bonus,
        conditionTitle,
        conditionText,
        termDays: term,
        amountFrom: from,
        amountTo: to,
        openingChannel: c.openingChannel as "any" | "online" | "branch"
      });
    } else warnings.push("Неизвестный вид изменения карточки");
  }
  const archive = changes.find((c) => c.type === "archive");
  complete =
    complete &&
    comparisons.every(
      (c) =>
        c.status !== "unverified" ||
        changes.some(
          (change) =>
            change.type === "remove_condition" &&
            ["condition:", "condition_title:"].some(
              (prefix) =>
                c.id ===
                `${prefix}${change.rowId === null ? "" : change.rowId + ":"}${change.conditionId}`
            )
        )
    );
  return {
    snapshotHash: cardSnapshotHash(values),
    changes: archive ? [archive] : changes,
    complete: complete && !warnings.length,
    autoEligible: !!archive || (complete && !warnings.length && textEvidence),
    warnings
  };
}

export function applyCardPlan(
  values: ProductEditorValues,
  plan: AiCardPlan,
  comparisons: AiAuditComparison[]
): ProductEditorValues {
  if (cardSnapshotHash(values) !== plan.snapshotHash)
    throw new ConflictException("Карточка изменилась после анализа. Запустите новую проверку.");
  let next = structuredClone(values);
  // Validate all comparisons against the original snapshot before any text/title edits.
  for (const c of comparisons.filter(
    (c) => c.status === "mismatch" && c.unit === "percent" && !c.application
  ))
    next = applyComparedRate(next, c);
  for (const c of plan.changes) {
    if (c.application) continue;
    if (c.type === "remove_condition") {
      if (c.rowId === null) {
        next.conditions.items = next.conditions.items.filter((v) => v.id !== c.conditionId);
        if (!next.conditions.items.length) next.conditions.enabled = false;
      } else {
        const row = next.rates.find((r) => r.id === c.rowId);
        if (!row) throw new ConflictException("Строка условия отсутствует");
        row.conditions = row.conditions?.filter((v) => v.id !== c.conditionId);
      }
    }
    if (c.type === "text") {
      const target = buildAuditTargets([], { editorValues: values }).find(
        (t) => t.id === c.targetId
      );
      const comparison = comparisons.find((v) => v.id === c.targetId && v.status === "mismatch");
      if (
        !target ||
        !comparison ||
        target.before !== comparison.before ||
        target.context !== comparison.context
      )
        throw new ConflictException("Условие изменилось после анализа.");
      setComparedText(next, c.targetId, c.value);
    }
    if (c.type === "add_condition") {
      const list =
        c.rowId === null
          ? next.conditions.items
          : next.rates.find((r) => r.id === c.rowId)?.conditions;
      const row = next.rates.find((r) => r.id === c.rowId);
      const target = list ?? (row ? (row.conditions = []) : null);
      if (!target) throw new ConflictException("Строка условия отсутствует");
      if (
        !target.some(
          (v) => norm(v.title) === norm(c.title) || norm(v.description) === norm(c.description)
        )
      )
        target.push({ id: c.id, title: c.title, description: c.description });
      if (c.rowId === null) next.conditions.enabled = true;
    }
    if (c.type === "add_rate") {
      const template = next.rates.find((r) => r.id === c.templateRowId);
      if (!template) throw new ConflictException("Исходная строка ставки отсутствует");
      const row = {
        ...structuredClone(template),
        id: c.id,
        variantName: c.title,
        customTitle: c.title,
        rateKind: c.rateKind ?? "conditional",
        ratePercent: c.ratePercent,
        titles: { [c.rateKind ?? "conditional"]: c.title },
        descriptions: {
          [c.rateKind ?? "conditional"]: c.conditionText ? "При выполнении условий." : ""
        },
        manualReturn: null,
        conditions: [
          ...(template.conditions ?? []).map((v) => ({ ...v, id: randomUUID() })),
          ...(c.conditionTitle && c.conditionText
            ? [{ id: randomUUID(), title: c.conditionTitle, description: c.conditionText }]
            : [])
        ],
        openingChannel: c.openingChannel,
        channelEnabled: true
      };
      if (c.termDays !== null) {
        row.termMode = "exact";
        row.termFromDays = c.termDays;
        row.termToDays = null;
      }
      if (c.amountFrom !== null) row.amountFrom = c.amountFrom;
      if (c.amountTo !== null) row.amountTo = c.amountTo;
      const duplicate = next.rates.some(
        (v) =>
          norm(v.variantName || v.customTitle) === norm(row.variantName) &&
          v.termFromDays === row.termFromDays &&
          v.termToDays === row.termToDays &&
          v.amountFrom === row.amountFrom &&
          v.amountTo === row.amountTo &&
          v.openingChannel === row.openingChannel
      );
      if (!duplicate) next.rates.push(row);
    }
  }
  return next;
}

export function removeConditionFromValues(
  values: ProductEditorValues,
  targetId: string
): ProductEditorValues {
  const parts = targetId.split(":");
  const next = structuredClone(values);
  if (parts.length === 3) {
    const rowId = parts[1];
    const condId = parts[2];
    const row = next.rates.find((r) => r.id === rowId);
    if (!row) throw new ConflictException("Строка условия отсутствует");
    row.conditions = row.conditions?.filter((v) => v.id !== condId);
  } else if (parts.length === 2) {
    const condId = parts[1];
    next.conditions.items = next.conditions.items.filter((v) => v.id !== condId);
    if (!next.conditions.items.length) next.conditions.enabled = false;
  } else {
    throw new BadRequestException("Неверный формат идентификатора условия");
  }
  return next;
}

