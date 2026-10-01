import type { ProductEditorValues, ProductOperation } from "@bank-scanner/contracts/product-editor";
import { paymentLabel, destinationLabel } from "@bank-scanner/contracts/product-editor-public";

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
export function interestContent(values: ProductEditorValues) {
  const { frequency, frequencyDescription, destination, destinationDescription } =
    values.interestPayment;
  return {
    frequency: frequency === "custom" ? "По условиям банка" : paymentLabel(values),
    destination: destination === "custom" ? "По условиям банка" : destinationLabel(values),
    frequencyDescription: descriptionLines(
      frequencyDescription,
      values.accrualRules?.balance === "minimum_monthly"
        ? `Начисление на минимальный остаток за календарный месяц. ${values.accrualRules.openingMonth === "full_only" ? "В месяц открытия проценты не начисляются; начисление начинается со следующего месяца." : "В месяц открытия проценты начисляются за дни после открытия."}`
        : ""
    ),
    destinationDescription: destinationDescription.trim()
  };
}
