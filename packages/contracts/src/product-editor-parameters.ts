import type {
  ProductEditorValues,
  ProductRateParameter,
  ProductRateRow
} from "./product-editor.js";
const normalize = (value: string) =>
  value.normalize("NFKC").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
function encodedCondition(parameter: ProductRateParameter, row: ProductRateRow, currency: string) {
  const name = normalize(parameter.name);
  if (/^(лимит повышенной ставки|максимальная сумма для повышенной ставки)$/.test(name)) {
    // A cap is safe only when it already exists as the row's actual amount bound.
    const value = normalize(parameter.value).replace(/\s/g, "");
    const parsed = /^(\d+(?:[.,]\d+)?)(₽|rub|руб(?:лей|ля|ль|\.)?)$/.exec(value);
    return (
      currency === "RUB" &&
      !!parsed &&
      row.amountEnabled !== false &&
      row.amountTo !== null &&
      Number(parsed[1]!.replace(",", ".")) === row.amountTo
    );
  }
  if (row.ratePercent === null || row.durationMode === "custom") return false;
  if (
    /^(подписка|пакет услуг)$/.test(name) &&
    /\d|стоим|плат|комисс|спис|удерж|расход|затрат/.test(normalize(parameter.value))
  )
    return false;
  if (
    /^(сумма покупок(?: в месяц)?|сумма трат(?: в месяц)?|уровень в программе|уровень в программе лояльности|категория клиента|пакет услуг|подписка)$/.test(
      name
    )
  )
    return !/формул|пропорц|за кажд|завис|рассчит|[=*]/.test(normalize(parameter.value));
  return (
    /^(размер надбавки|состав надбавок)$/.test(name) &&
    !/формул|за кажд|пропорц|[=*]/.test(normalize(parameter.value))
  );
}

// Editorial eligibility is a condition of the selected rate, not an unsupported yield formula.
// Unknown formulas and caps not represented by amountTo retain their existing safety flag.
export function normalizeDraftParameters(
  values: Pick<ProductEditorValues, "rates" | "currencyCode">
) {
  let moved = 0;
  for (const row of values.rates) {
    const conditions = [...(row.conditions ?? [])];
    row.parameters = (row.parameters ?? []).filter((parameter) => {
      if (
        !parameter.name.trim() ||
        !parameter.value.trim() ||
        !encodedCondition(parameter, row, values.currencyCode)
      )
        return true;
      const duplicate = conditions.some(
        (item) =>
          normalize(item.title) === normalize(parameter.name) &&
          normalize(item.description) === normalize(parameter.value)
      );
      if (!duplicate && conditions.length >= 30) return true;
      if (!duplicate) {
        const prefix = `ai-param-${parameter.id.slice(0, 70)}`;
        let id = prefix;
        let suffix = 0;
        while (conditions.some((item) => item.id === id)) id = `${prefix}-${++suffix}`;
        conditions.push({ id, title: parameter.name, description: parameter.value });
      }
      moved++;
      return false;
    });
    if (conditions.length || row.conditions) row.conditions = conditions;
  }
  return moved;
}
