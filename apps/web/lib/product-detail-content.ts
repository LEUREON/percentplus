import type {
  ProductEditorValues,
  ProductOperation,
  ProductRateRow
} from "@bank-scanner/contracts/product-editor";
import {
  paymentLabel,
  destinationLabel,
  rateAccrualRules,
  rateInterestPayment,
  accrualBalanceLabel
} from "@bank-scanner/contracts/product-editor-public";

export function descriptionLines(...lines: (string | undefined)[]): string {
  return [...new Set(lines.map((line) => line?.trim()).filter(Boolean))].join("\n");
}
export function operationContent(operation: ProductOperation, renewal = false) {
  if (!operation.enabled)
    return {
      status: renewal ? "Не предусмотрена" : "Не предусмотрено",
      compact: "Нет",
      description: "",
      warning: false
    };
  const generic = /^(доступно|предусмотрен[ао]?|можно|да)[.!]?$/i;
  const description = descriptionLines(
    generic.test(operation.text.trim()) ? "" : operation.text,
    operation.hasConditions ? operation.conditions : ""
  );
  return {
    status: renewal ? "Предусмотрена" : "Доступно",
    compact: operation.hasConditions ? "Доступно, но есть условия" : "Доступно",
    description,
    warning: operation.hasConditions
  };
}
export function interestContent(values: ProductEditorValues, row?: ProductRateRow) {
  const rules = row ? rateAccrualRules(values, row) : values.accrualRules;
  const { frequency, frequencyDescription, destination, destinationDescription } = row
    ? rateInterestPayment(values, row)
    : values.interestPayment;
  return {
    balance: accrualBalanceLabel(rules?.balance ?? "daily"),
    balanceDescription:
      rules?.balance === "minimum_monthly"
        ? `Начисление на минимальный остаток за календарный месяц. ${rules.openingMonth === "full_only" ? "В месяц открытия проценты не начисляются; начисление начинается со следующего месяца." : "В месяц открытия проценты начисляются за дни после открытия."}`
        : "",
    frequency: frequency === "custom" ? "По условиям банка" : paymentLabel(values, row),
    destination: destination === "custom" ? "По условиям банка" : destinationLabel(values),
    frequencyDescription: frequencyDescription.trim(),
    destinationDescription: destinationDescription.trim()
  };
}
