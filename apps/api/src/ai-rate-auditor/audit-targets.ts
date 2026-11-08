import type { AiAuditTarget } from "@bank-scanner/contracts/ai-rate-auditor";
import {
  calendarPaymentRow,
  productRateKind,
  rateSectionTitles
} from "@bank-scanner/contracts/product-editor";
import {
  rateDurationMode,
  rateAccrualRules,
  rateInterestPayment
} from "@bank-scanner/contracts/product-editor-public";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";

// Published editor data contains named variants and bonus rules that the headline rate loses.
export function buildAuditTargets(
  bands: Array<Record<string, unknown>>,
  extra: unknown,
  specialConditions?: string | null
): AiAuditTarget[] {
  const saved = (extra as { editorValues?: ProductEditorValues } | null)?.editorValues;
  const values = saved
    ? {
        ...saved,
        rates: (saved.rates ?? []).map((row) =>
          calendarPaymentRow(row, saved.productType === "deposit", saved.interestPayment?.frequency)
        )
      }
    : undefined;
  const targets: AiAuditTarget[] = [];
  const number = (value: unknown) =>
    value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))
      ? Number(value)
      : null;
  const rate = (id: string, label: string, value: unknown, context: unknown, base: boolean) => {
    const before = number(value);
    if (before !== null)
      targets.push({
        id,
        label,
        before,
        unit: "percent",
        kind: base ? "base_rate" : "conditional_rate",
        context: JSON.stringify(context)
      });
  };
  const condition = (id: string, label: string, before: string, context: string) => {
    if (before.trim())
      targets.push({ id, label, before, unit: "text", kind: "conditions", context });
  };
  if (values?.rates?.length) {
    const sections = rateSectionTitles(values.rates);
    for (const row of values.rates) {
      const label =
        row.variantName ||
        row.customTitle ||
        row.titles?.[row.rateKind] ||
        (row.rateKind === "base" ? "Базовая ставка" : "Условная ставка");
      const context = {
        ...(sections.get(row.id) ? { editorialSection: sections.get(row.id) } : {}),
        currency: values.currencyCode,
        productType: values.productType,
        productName: values.name,
        accrualRules: rateAccrualRules(values, row),
        interestPayment: {
          frequency: rateInterestPayment(values, row).frequency,
          frequencyDescription: rateInterestPayment(values, row).frequencyDescription
        },
        capitalization: row.includeCapitalization ? row.capitalizationFrequency : null,
        commonConditions: values.conditions?.enabled ? values.conditions.items : [],
        amountFrom: row.amountEnabled === false ? null : row.amountFrom,
        amountTo: row.amountEnabled === false ? null : row.amountTo,
        termFromDays: values.productType === "savings_account" ? null : row.termFromDays,
        termToDays:
          values.productType === "savings_account"
            ? null
            : row.termMode === "exact"
              ? row.termFromDays
              : row.termToDays,
        openingChannel: row.channelEnabled === false ? values.openingChannel : row.openingChannel,
        productOpeningChannel: values.openingChannel,
        minAmountOnline: values.minAmountOnline,
        minAmountBranch: values.minAmountBranch,
        ...(values.minAmountAtm != null ? { minAmountAtm: values.minAmountAtm } : {}),
        rateKind: row.rateKind,
        durationMode: row.durationMode,
        conditions: row.conditions,
        description: row.customRateDescription || row.descriptions?.[row.rateKind],
        parameters: (row.parameters ?? []).filter((parameter) => parameter.affectsReturn),
        cbrOffset: row.durationMode === "cbr" ? row.cbrOffset : undefined
      };
      const mode = rateDurationMode(row);
      const base = productRateKind(row) === "base";
      if (mode === "all" || mode === "cbr")
        rate(`rate:${row.id}`, label, row.ratePercent, context, base);
      for (const tier of row.tiers ?? [])
        rate(
          `tier:${row.id}:${tier.id}`,
          `${label} · диапазон`,
          tier.ratePercent,
          { ...context, ...tier },
          base
        );
      for (const [periodIndex, period] of (mode === "periods" || mode === "intro"
        ? (row.periods ?? [])
        : []
      ).entries()) {
        if (!period.rateSource || period.rateSource === "fixed")
          rate(
            `period:${row.id}:${period.id}`,
            `${label} · период`,
            period.ratePercent,
            {
              ...context,
              ...period,
              periodPosition: periodIndex + 1,
              precedingPeriods: (row.periods ?? []).slice(0, periodIndex).map((previous) => ({
                unit: previous.unit,
                duration: previous.duration,
                countStartMonth: previous.countStartMonth
              }))
            },
            base
          );
        else
          condition(
            `period:${row.id}:${period.id}`,
            `${label} · правило периода`,
            `${period.unit === "remainder" ? "Далее" : `Период ${period.duration} ${period.unit === "days" ? "дней" : "месяцев"}`}: ${period.rateSource === "base" ? "базовая ставка" : `ставка варианта «${values.rates.find((r) => r.id === period.sourceRowId)?.variantName || values.rates.find((r) => r.id === period.sourceRowId)?.customTitle || "связанный вариант"}»`}${period.bankCanChange ? "; банк может изменить ставку" : ""}`,
            JSON.stringify(context)
          );
      }
      condition(`title:${row.id}`, `${label} · название строки`, label, JSON.stringify(context));
      const readable = (value: string | undefined | null) =>
        value && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.trim())
          ? "Описание не заполнено (вместо текста сохранён идентификатор)"
          : value || "";
      condition(
        `description:${row.id}`,
        `${label} · описание`,
        readable(row.descriptions?.[row.rateKind]),
        JSON.stringify(context)
      );
      condition(
        `custom_description:${row.id}`,
        `${label} · дополнительное описание`,
        readable(row.customRateDescription),
        JSON.stringify(context)
      );
      condition(
        `period_description:${row.id}`,
        `${label} · описание периода`,
        readable(row.periodDescription),
        JSON.stringify(context)
      );
      if (row.durationMode === "cbr")
        condition(
          `formula:${row.id}`,
          `${label} · формула`,
          `Ключевая ставка ЦБ: смещение ${row.cbrOffset ?? 0} п.п.`,
          JSON.stringify(context)
        );
      for (const c of row.conditions ?? [])
        condition(
          `condition:${row.id}:${c.id}`,
          `${label} · ${c.title}`,
          c.description || c.title,
          JSON.stringify(context)
        );
      for (const p of row.parameters ?? [])
        if (p.affectsReturn)
          condition(
            `parameter:${row.id}:${p.id}`,
            `${label} · ${p.name}`,
            p.value,
            JSON.stringify(context)
          );
      for (const c of row.conditions ?? [])
        condition(
          `condition_title:${row.id}:${c.id}`,
          `${label} · название условия`,
          c.title,
          JSON.stringify(context)
        );
    }
    if (values.conditions?.enabled)
      for (const c of values.conditions.items) {
        condition(
          `condition_title:${c.id}`,
          "Название общего условия",
          c.title,
          "Общие условия продукта"
        );
        condition(`condition:${c.id}`, c.title, c.description || c.title, "Общие условия продукта");
      }
  } else {
    if (specialConditions)
      condition(
        "legacy:special",
        "Надбавки и особые условия",
        specialConditions,
        "Опубликованные условия"
      );
    bands.forEach((band, index) =>
      rate(
        `band:${band.id ?? index}`,
        band.kind === "base" ? "Базовая ставка" : `Условная ставка ${index + 1}`,
        band.rate,
        band,
        band.kind === "base"
      )
    );
    if (extra && typeof extra === "object" && Object.keys(extra).length)
      condition(
        "legacy:conditions",
        "Условия продукта",
        JSON.stringify(extra),
        "Опубликованные условия"
      );
  }
  return targets;
}
