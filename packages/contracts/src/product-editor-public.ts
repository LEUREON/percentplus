import { calendarPaymentRow, productRateKind } from "./product-editor.js";
import type {
  ProductAccrualRules,
  ProductEditorValues,
  ProductOpeningChannel,
  ProductRateRow
} from "./product-editor.js";
import { currentOpeningDate, calculationHorizon } from "./product-editor-periods.js";
import { tableYield, estimateTableYield } from "./product-editor-calculation.js";
export const publicAccrualDefaults: ProductAccrualRules = {
  balance: "daily",
  dayCount: "365",
  openingMonth: "partial",
  start: "opening",
  capitalizationTiming: "anniversary"
};
export function rateAccrualRules(
  values: Pick<ProductEditorValues, "accrualRules">,
  row: ProductRateRow
): ProductAccrualRules {
  return row.accrualRules ?? values.accrualRules ?? publicAccrualDefaults;
}
export function rateInterestPayment(
  values: Pick<ProductEditorValues, "interestPayment">,
  row: ProductRateRow
) {
  return { ...values.interestPayment, ...row.interestPayment };
}
export function accrualBalanceLabel(balance: ProductAccrualRules["balance"]): string {
  if (balance === "principal") return "На сумму вклада";
  return balance === "minimum_monthly"
    ? "На минимальный остаток за месяц"
    : "На ежедневный остаток";
}
export const rateDurationMode = (row: ProductRateRow) =>
  row.durationMode ?? (row.rateMode === "periods" ? "periods" : "all");
export function headlineRate(row: ProductRateRow): number | null {
  return rateDurationMode(row) === "custom"
    ? null
    : rateDurationMode(row) === "all" || rateDurationMode(row) === "cbr"
      ? row.ratePercent
      : (row.periods?.[0]?.ratePercent ?? null);
}
export function formatCbrFormula(offset: number | null | undefined): string {
  if (offset === null || offset === undefined || offset === 0) return "По ставке ЦБ";
  const rounded = Math.round(Math.abs(offset) * 1000) / 1000;
  const formatted = String(rounded).replace(".", ",");
  return offset > 0 ? `+${formatted}% к ставке ЦБ` : `−${formatted}% от ставки ЦБ`;
}
export function rowTitle(row: ProductRateRow): string {
  return row.variantName?.trim() || row.customTitle || row.titles[row.rateKind] || "Основная";
}
export function rateConditionContent(
  row: ProductRateRow,
  common?: ProductEditorValues["conditions"]
) {
  const conditions = [...(row.conditions ?? []), ...(common?.enabled ? common.items : [])]
    .filter((c) => c.title.trim() || c.description.trim())
    .filter(
      (c, i, all) =>
        all.findIndex(
          (other) =>
            other.title.trim() === c.title.trim() &&
            other.description.trim() === c.description.trim()
        ) === i
    );
  const rawDescription = row.customRateDescription?.trim() ?? "";
  const description = conditions.some((item) => item.description.trim() === rawDescription)
    ? ""
    : rawDescription;
  const parameters = (row.parameters ?? []).filter(
    (item) =>
      (item.name.trim() || item.value.trim()) &&
      (item.affectsReturn ||
        !conditions.some(
          (condition) =>
            condition.title.trim() === item.name.trim() &&
            condition.description.trim() === item.value.trim()
        ))
  );
  const hasConditions = conditions.length > 0 || parameters.length > 0 || !!description;
  return {
    conditions,
    description,
    parameters,
    hasConditions,
    summary:
      row.variantDescription?.trim() || (hasConditions ? "" : "Дополнительные условия не указаны")
  };
}
export function minimumOpeningAmount(
  values: ProductEditorValues,
  channel: ProductOpeningChannel = "any"
): number {
  const available = channel === "any" ? values.openingChannel : channel;
  const amounts =
    available === "online"
      ? [values.minAmountOnline]
      : available === "branch"
        ? [values.minAmountBranch]
        : available === "atm"
          ? [values.minAmountAtm]
          : [values.minAmountOnline, values.minAmountBranch];
  return Math.min(...amounts.filter((n): n is number => n != null), Infinity);
}
export function minimumRateAmount(
  values: ProductEditorValues,
  row: ProductRateRow,
  channel: ProductOpeningChannel = effectiveOpeningChannel(values, row)
): number {
  const minimum = minimumOpeningAmount(values, channel);
  const rowMinimum = row.amountEnabled === false ? null : row.amountFrom;
  return rowMinimum == null
    ? minimum
    : Number.isFinite(minimum)
      ? Math.max(minimum, rowMinimum)
      : rowMinimum;
}
export function matchingEditorRows(
  values: ProductEditorValues,
  amount?: number,
  days?: number,
  channel: ProductOpeningChannel = "any"
): ProductRateRow[] {
  if (channel !== "any" && values.openingChannel !== "any" && channel !== values.openingChannel)
    return [];
  return values.rates.filter((row) => {
    const effective = effectiveOpeningChannel(values, row);
    if (values.openingChannel !== "any" && effective !== values.openingChannel) return false;
    if (channel !== "any" && effective !== channel && (effective !== "any" || channel === "atm"))
      return false;
    const actualChannel = channel === "any" ? effective : channel;
    if (
      amount !== undefined &&
      (amount < minimumRateAmount(values, row, actualChannel) ||
        (row.amountEnabled !== false && row.amountTo !== null && amount > row.amountTo))
    )
      return false;
    if (
      days !== undefined &&
      values.productType === "deposit" &&
      (row.termMode === "exact"
        ? days !== row.termFromDays
        : (row.termFromDays !== null && days < row.termFromDays) ||
          (row.termToDays !== null && days > row.termToDays))
    )
      return false;
    return true;
  });
}
export function editorCalculation(
  values: ProductEditorValues,
  row: ProductRateRow,
  days: number,
  openingDate = currentOpeningDate()
) {
  return calculateEditorReturn(values, row, days, openingDate, false);
}
export function editorEstimate(
  values: ProductEditorValues,
  row: ProductRateRow,
  days: number,
  openingDate = currentOpeningDate(),
  amount?: number
) {
  return calculateEditorReturn(values, row, days, openingDate, true, amount);
}
function calculateEditorReturn(
  values: ProductEditorValues,
  row: ProductRateRow,
  days: number,
  openingDate: string,
  estimate: boolean,
  amount?: number
) {
  row = calendarPaymentRow(
    row,
    values.productType === "deposit",
    values.interestPayment?.frequency
  );
  const rules = rateAccrualRules(values, row);
  days =
    calculationHorizon(
      row,
      values.productType === "deposit",
      openingDate,
      rules,
      values.interestPayment?.frequency
    )?.days ?? days;
  const originalDays =
    values.productType === "deposit" && row.termMode === "exact"
      ? row.termFromDays
      : row.calculationDays;
  if (row.manualReturn && row.openingDate && openingDate !== row.openingDate)
    return { value: null, error: "Ручная доходность указана для другой даты открытия.", days };
  if (row.manualReturn && originalDays !== days)
    return { value: null, error: "Ручная доходность указана для другого срока.", days };
  if (estimate)
    return estimateTableYield(
      { ...row, calculationDays: days, openingDate },
      values.rates,
      values.productType === "deposit",
      rules,
      openingDate,
      values.interestPayment?.frequency,
      amount,
      values.currencyCode
    );
  return tableYield(
    { ...row, calculationDays: days, openingDate },
    values.rates,
    values.productType === "deposit",
    rules,
    openingDate,
    values.interestPayment?.frequency
  );
}
export function paymentLabel(values: ProductEditorValues, row?: ProductRateRow): string {
  const payment = row ? rateInterestPayment(values, row) : values.interestPayment;
  return payment.frequency === "custom"
    ? payment.frequencyDescription
    : ({
        "": "Не указано",
        at_maturity: "В конце срока",
        monthly: "Ежемесячно",
        calendar_monthly: "За календарный месяц",
        quarterly: "Ежеквартально",
        annually: "Ежегодно",
        daily: "Ежедневно"
      }[payment.frequency] ?? "Не указано");
}
export function destinationLabel(values: ProductEditorValues): string {
  return values.interestPayment.destination === "custom"
    ? values.interestPayment.destinationDescription
    : ({
        "": "Не указано",
        separate_account: "На отдельный счёт",
        capitalize: "Добавляются к сумме (капитализация)",
        choice: "На выбор клиента"
      }[values.interestPayment.destination] ?? "Не указано");
}

export function earlyClosureText(values: ProductEditorValues): string {
  const { kind, rate, descriptions } = values.earlyClosure;
  return (
    descriptions[kind] ??
    (kind === "recalculate" && rate !== null
      ? `При досрочном закрытии проценты за фактический срок пересчитываются по ставке ${String(rate).replace(".", ",")}% годовых.`
      : kind === "keep"
        ? "При досрочном закрытии проценты выплачиваются за дни, когда деньги находились во вкладе. Ставка по вкладу сохраняется."
        : "")
  );
}
export function effectiveOpeningChannel(
  values: ProductEditorValues,
  row: ProductRateRow
): ProductOpeningChannel {
  const channel = row.channelEnabled === false ? "any" : (row.openingChannel ?? "any");
  return channel === "any" ? values.openingChannel : channel;
}

export function rateVariantDescription(row: ProductRateRow, bankName: string): string {
  const kind = productRateKind(row);
  if (row.descriptions[kind]) return row.descriptions[kind]!;
  const bank = bankName.trim() ? ` в банке «${bankName.trim()}»` : " в банке";
  return {
    base: "Без дополнительных требований к клиенту.",
    premium: `Специальная ставка для Premium-клиентов${bank}.`,
    salary: `Специальная ставка для зарплатных клиентов${bank}.`,
    pensioner: `Специальная ставка для клиентов, получающих пенсию${bank}.`,
    new_customer: `Специальная ставка для новых клиентов${bank}.`,
    conditional: "Ставка доступна при выполнении указанных условий.",
    custom: ""
  }[kind];
}

export function followingRateLabel(row: ProductRateRow, rows: ProductRateRow[]): string {
  const p = row.periods?.at(-1);
  if (!p || p.rateSource === "base") return "Далее — базовая ставка";
  if (p.rateSource === "row") {
    const source = rows.find((r) => r.id === p.sourceRowId);
    return source ? `Далее — ставка «${rowTitle(source)}»` : "Далее — ставка из выбранной строки";
  }
  return p.ratePercent === null
    ? "Далее — по условиям банка"
    : `Далее — ${String(p.ratePercent).replace(".", ",")}% годовых`;
}
