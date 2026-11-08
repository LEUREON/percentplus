import { BadRequestException } from "@nestjs/common";
import type { ProductEditorValues, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import {
  calendarPaymentRow,
  productActionUrl,
  productRateKind
} from "@bank-scanner/contracts/product-editor";
import {
  headlineRate,
  effectiveOpeningChannel,
  minimumRateAmount,
  minimumOpeningAmount,
  rateDurationMode,
  rowTitle,
  editorCalculation,
  rateInterestPayment,
  earlyClosureText
} from "@bank-scanner/contracts/product-editor-public";
export function publicationData(v: ProductEditorValues) {
  v = {
    ...v,
    rates: v.rates.map((row) =>
      calendarPaymentRow(row, v.productType === "deposit", v.interestPayment.frequency)
    )
  };
  const errors: string[] = [];
  if (!v.bankPublicId) errors.push("Выберите банк.");
  if (!v.name.trim()) errors.push("Укажите название продукта.");
  if (!/^[A-Z]{3}$/.test(v.currencyCode)) errors.push("Выберите валюту.");
  if (
    ((v.openingChannel === "any" || v.openingChannel === "online") && v.minAmountOnline === null) ||
    ((v.openingChannel === "any" || v.openingChannel === "branch") && v.minAmountBranch === null)
  )
    errors.push("Укажите минимальную сумму для каждого способа открытия.");
  if (
    !v.interestPayment.destination ||
    (v.interestPayment.destination === "custom" && !v.interestPayment.destinationDescription.trim())
  )
    errors.push("Укажите выплату и зачисление процентов.");
  const links = v.actionLinks.filter((l) => l.label.trim() && productActionUrl(l.url));
  if (
    !links.length ||
    v.actionLinks.some(
      (l) => (l.url.trim() || l.label.trim()) && (!l.label.trim() || !productActionUrl(l.url))
    )
  )
    errors.push("Заполните текст и корректную ссылку каждой кнопки.");
  if (v.conditions.enabled) {
    if (
      !v.conditions.items.length ||
      v.conditions.items.some((c) => !c.title.trim() || !c.description.trim())
    )
      errors.push("Заполните название и описание условий.");

    for (const c of v.conditions.items) {
      const url = (c.buttonUrl ?? c.actionUrl ?? "").trim();
      const label = (c.buttonLabel ?? c.actionLabel ?? "").trim();
      if ((url || label) && (!label || !productActionUrl(url))) {
        errors.push(
          `Заполните текст и корректную ссылку кнопки в условии «${c.title.trim() || "без названия"}».`
        );
      }
    }
  }
  if (
    v.productType === "deposit" &&
    ((v.earlyClosure.kind === "recalculate" && v.earlyClosure.rate === null) ||
      !earlyClosureText(v).trim())
  )
    errors.push("Заполните условия досрочного закрытия.");
  if (!v.rates.length) errors.push("Добавьте ставку.");
  const atmRates = v.rates.filter((row) => effectiveOpeningChannel(v, row) === "atm");
  const atmMinimum = Math.min(...atmRates.map((row) => minimumRateAmount(v, row)), Infinity);
  const channels =
    v.openingChannel === "any"
      ? ["online", "branch", ...(atmRates.length ? ["atm"] : [])]
      : [v.openingChannel];
  const bands = v.rates.map((r, i) => {
    const prefix = `Ставка ${i + 1}: `;
    const channel = effectiveOpeningChannel(v, r);
    if (
      v.openingChannel !== "any" &&
      channel !== v.openingChannel &&
      (channel === "atm" || v.openingChannel === "atm")
    )
      errors.push(prefix + "канал ставки должен совпадать со способом открытия продукта.");
    if (channel === "atm" && !Number.isFinite(minimumRateAmount(v, r)))
      errors.push(prefix + "укажите минимальную сумму для открытия в банкомате.");
    const payment = rateInterestPayment(v, r);
    if (
      !payment.frequency ||
      (payment.frequency === "custom" && !payment.frequencyDescription.trim())
    )
      errors.push(prefix + "укажите периодичность выплаты процентов.");
    if (!rowTitle(r).trim()) errors.push(prefix + "укажите название.");
    if (
      v.productType === "deposit" &&
      (r.termFromDays === null ||
        r.termFromDays <= 0 ||
        (r.termMode === "range" && (r.termToDays === null || r.termToDays < r.termFromDays)))
    )
      errors.push(prefix + "заполните срок.");
    if (
      r.amountEnabled !== false &&
      r.amountFrom !== null &&
      r.amountTo !== null &&
      r.amountTo < r.amountFrom
    )
      errors.push(prefix + "сумма до должна быть не меньше суммы от.");
    if (r.conditions?.some((c) => !c.title.trim() || !c.description.trim()))
      errors.push(prefix + "заполните условия строки.");
    if (r.conditions) {
      for (const c of r.conditions) {
        const url = (c.buttonUrl ?? c.actionUrl ?? "").trim();
        const label = (c.buttonLabel ?? c.actionLabel ?? "").trim();
        if ((url || label) && (!label || !productActionUrl(url))) {
          errors.push(
            prefix +
              `заполните текст и корректную ссылку кнопки в условии «${c.title.trim() || "без названия"}».`
          );
        }
      }
    }
    const mode = rateDurationMode(r);
    if (
      mode === "custom"
        ? !r.customRateDescription?.trim()
        : mode === "cbr"
          ? r.cbrOffset === null || r.cbrOffset === undefined || r.ratePercent === null
          : mode === "all"
            ? r.ratePercent === null
            : !r.periods?.length
    )
      errors.push(prefix + "заполните ставку или её периоды.");
    if (mode === "periods") {
      if (r.periods?.at(-1)?.unit !== "remainder") errors.push(prefix + "укажите ставку «Далее».");
      for (const p of r.periods ?? []) {
        if (p.unit !== "remainder" && (!p.duration || p.duration < 1))
          errors.push(prefix + "укажите длительность периода.");
        if ((!p.rateSource || p.rateSource === "fixed") && p.ratePercent === null)
          errors.push(prefix + "укажите процент периода.");
        if (
          p.rateSource === "row" &&
          (p.sourceRowId === r.id || !v.rates.some((x) => x.id === p.sourceRowId))
        )
          errors.push(prefix + "выберите существующую строку для связанной ставки.");
      }
      const check = editorCalculation(
        v,
        { ...r, manualReturn: null },
        v.productType === "deposit"
          ? r.termMode === "exact"
            ? (r.termFromDays ?? 1)
            : (r.calculationDays ?? r.termToDays ?? 1)
          : (r.calculationDays ?? 365)
      );
      if (check.error && !check.error.includes("дату открытия") && !check.error.includes("вручную"))
        errors.push(prefix + check.error);
    }
    return {
      currencyCode: v.currencyCode,
      amountFrom: String(r.amountEnabled === false ? 0 : (r.amountFrom ?? 0)),
      amountTo: r.amountEnabled === false || r.amountTo === null ? null : String(r.amountTo),
      termFromDays: v.productType === "savings_account" ? 1 : (r.termFromDays ?? 1),
      termToDays:
        v.productType === "savings_account"
          ? 36500
          : r.termMode === "exact"
            ? (r.termFromDays ?? 1)
            : (r.termToDays ?? 1),
      nominalRate: String(headlineRate(r) ?? 0),
      rateKind: kind(r),
      conditionGroup: r.id,
      displayPriority: i
    };
  });
  if (errors.length) throw new BadRequestException(errors.join("\n"));
  const terms =
    v.productType === "savings_account"
      ? [1, 36500]
      : [
          Math.min(...bands.map((b) => b.termFromDays)),
          Math.max(...bands.map((b) => b.termToDays))
        ];
  return {
    bands,
    links,
    version: {
      currencyCode: v.currencyCode,
      openingChannel: v.openingChannel,
      residentOnly: v.residentOnly ?? true,
      minTermDays: terms[0]!,
      maxTermDays: terms[1]!,
      minAmount: String(Math.min(minimumOpeningAmount(v), atmMinimum)),
      maxAmount: bands.some((b) => b.amountTo === null)
        ? null
        : String(Math.max(...bands.map((b) => Number(b.amountTo)))),
      minAmountOffline: channels.includes("branch") ? String(v.minAmountBranch) : null,
      interestPaymentFrequency: ["daily", "custom", "calendar_monthly"].includes(
        rateInterestPayment(v, v.rates[0]!).frequency
      )
        ? "monthly"
        : rateInterestPayment(v, v.rates[0]!).frequency,
      capitalizationAvailable: v.rates.some((r) => r.includeCapitalization),
      includeCapitalizationInRate: v.rates.some((r) => r.includeCapitalization),
      showEffectiveRate: true,
      salaryClientsAllowed: v.rates.some((r) => kind(r) === "salary"),
      pensionersAllowed: v.rates.some((r) => kind(r) === "pensioner"),
      premium: v.rates.some((r) => kind(r) === "premium"),
      replenishmentAvailable: v.operations.replenishment.enabled,
      replenishmentConditionText: v.operations.replenishment.text,
      replenishmentHasAddl: v.operations.replenishment.hasConditions,
      partialWithdrawalAvailable: v.operations.withdrawal.enabled,
      partialWithdrawalConditionText: v.operations.withdrawal.text,
      partialWithdrawalHasAddl: v.operations.withdrawal.hasConditions,
      autoRenewalAvailable: v.productType === "deposit" && v.operations.renewal.enabled,
      autoRenewalConditionText: v.operations.renewal.text,
      autoRenewalHasAddl: v.operations.renewal.hasConditions,
      earlyTerminationRule:
        v.earlyClosure.kind === "recalculate"
          ? "demand_rate"
          : v.earlyClosure.kind === "keep"
            ? "preferential"
            : "custom",
      earlyTerminationRate:
        v.earlyClosure.kind === "recalculate" && v.earlyClosure.rate !== null
          ? String(v.earlyClosure.rate)
          : null,
      earlyTerminationText: earlyClosureText(v),
      productLinks: links,
      sourceUrl: links[0]!.url,
      extraConditions: {
        editorValues: v,
        conditions: v.conditions.enabled
          ? v.conditions.items.map((c) => {
              const buttonLabel = (c.buttonLabel ?? c.actionLabel ?? "").trim();
              const buttonUrl = (c.buttonUrl ?? c.actionUrl ?? "").trim();
              return {
                ...c,
                required: true,
                affectsRate: false,
                ...(buttonLabel ? { buttonLabel, actionLabel: buttonLabel } : {}),
                ...(buttonUrl ? { buttonUrl, actionUrl: buttonUrl } : {})
              };
            })
          : [],
        opening: {
          branchMinAmount: v.minAmountBranch,
          ...(Number.isFinite(atmMinimum) ? { atmMinAmount: String(atmMinimum) } : {}),
          channels
        }
      }
    }
  };
}
function kind(r: ProductRateRow): string {
  const category = productRateKind(r);
  return category === "new_customer" ? "promotional" : category;
}
