import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
export const AI_DRAFT_SECTIONS = [
  {
    id: "basics",
    label: "Суммы и открытие",
    keys: ["openingChannel", "minAmountOnline", "minAmountBranch", "minAmountAtm", "residentOnly"]
  },
  {
    id: "payment",
    label: "Начисление и выплата процентов",
    keys: ["interestPayment", "accrualRules"]
  },
  { id: "operations", label: "Пополнение, снятие и продление", keys: ["operations"] },
  { id: "closure", label: "Досрочное закрытие", keys: ["earlyClosure"] },
  { id: "conditions", label: "Общие условия", keys: ["conditions"] },
  {
    id: "rates",
    label: "Тип продукта, валюта и все варианты ставок",
    keys: ["productType", "currencyCode", "rates"]
  }
] as const;
export function mergeAiProductDraft(
  current: ProductEditorValues,
  generated: ProductEditorValues,
  selected: string[]
): ProductEditorValues {
  const patch: Partial<ProductEditorValues> = {};
  for (const section of AI_DRAFT_SECTIONS)
    if (selected.includes(section.id))
      for (const key of section.keys) Object.assign(patch, { [key]: generated[key] });
  // Preserve all existing links; a typed source may supply an initially empty primary link.
  const actionLinks = current.actionLinks.every((link) => !link.url.trim())
    ? generated.actionLinks
    : current.actionLinks;
  return {
    ...current,
    ...patch,
    actionLinks,
    bankPublicId: current.bankPublicId,
    name: current.name
  };
}
