import { facetLabel, type DepositFacetCatalog } from "./deposit-facets";

export interface DepositFilterChoice {
  id: string;
  ids: string[];
  label: string;
  description: string;
}

// Only structured, comparable properties belong in the public filter interface.
// Free-form bank conditions remain on product cards and keep working in old links.
export const DEPOSIT_FILTER_CHOICES: DepositFilterChoice[] = [
  {
    id: "replenishment",
    ids: ["management:replenishment"],
    label: "Можно пополнять",
    description: "Добавлять деньги после открытия"
  },
  {
    id: "withdrawal",
    ids: ["management:partialWithdrawal"],
    label: "Можно снимать",
    description: "Частично снимать деньги"
  },
  {
    id: "monthly",
    ids: ["payment:monthly", "payment:calendar_monthly"],
    label: "Выплата каждый месяц",
    description: "Получать проценты ежемесячно"
  },
  {
    id: "fixed",
    ids: ["rate:fixed"],
    label: "Ставка не меняется",
    description: "Фиксированная ставка на весь срок"
  },
  {
    id: "capitalization",
    ids: ["management:capitalization"],
    label: "С капитализацией",
    description: "Проценты добавляются к сумме и тоже приносят доход"
  },
  {
    id: "renewal",
    ids: ["management:autoRenewal"],
    label: "Автоматическое продление",
    description: "Банк продлит вклад после окончания срока"
  },
  {
    id: "base",
    ids: ["client:base"],
    label: "Без специального статуса",
    description: "Без специального статуса клиента; другие требования могут быть в карточке"
  },
  {
    id: "new",
    ids: ["client:new_customer"],
    label: "Я новый клиент",
    description: "Обычные предложения и специальные ставки для новых клиентов"
  },
  {
    id: "salary",
    ids: ["client:salary"],
    label: "Получаю зарплату в банке",
    description: "Условия для зарплатных клиентов"
  },
  {
    id: "pension",
    ids: ["client:pensioner"],
    label: "Получаю пенсию в банке",
    description: "Условия для пенсионных клиентов"
  },
  {
    id: "premium",
    ids: ["client:premium"],
    label: "Есть премиум-обслуживание",
    description: "Может потребоваться платный пакет или определённая сумма"
  },
  {
    id: "nonResident",
    ids: ["access:nonResident"],
    label: "Я нерезидент",
    description: "Продукты, доступные нерезидентам"
  },
  {
    id: "maturity",
    ids: ["payment:at_maturity"],
    label: "В конце срока",
    description: "Получить проценты при завершении вклада"
  },
  {
    id: "dailyPayment",
    ids: ["payment:daily"],
    label: "Каждый день",
    description: "Ежедневная выплата процентов"
  },
  {
    id: "quarterly",
    ids: ["payment:quarterly"],
    label: "Каждый квартал",
    description: "Выплата раз в три месяца"
  },
  {
    id: "annually",
    ids: ["payment:annually"],
    label: "Каждый год",
    description: "Ежегодная выплата процентов"
  },
  {
    id: "upfront",
    ids: ["payment:upfront"],
    label: "В начале срока",
    description: "Выплата при открытии вклада"
  },
  {
    id: "customPayment",
    ids: ["payment:custom"],
    label: "По отдельному графику",
    description: "График выплаты указан в карточке"
  },
  {
    id: "dailyBalance",
    ids: ["balance:daily"],
    label: "На ежедневный остаток",
    description: "Банк учитывает сумму на счёте каждый день"
  },
  {
    id: "minimumBalance",
    ids: ["balance:minimum_monthly"],
    label: "На минимальный остаток",
    description: "На наименьшую сумму на счёте за месяц"
  },
  {
    id: "principal",
    ids: ["balance:principal"],
    label: "На сумму вклада",
    description: "По правилам начисления выбранного вклада"
  },
  {
    id: "preferential",
    ids: ["closure:preferential"],
    label: "Льготное досрочное закрытие",
    description: "Банк сохраняет часть процентов — проверьте условия"
  }
];

export const QUICK_FILTER_IDS = ["replenishment", "withdrawal", "monthly", "fixed"];

export type FilterChoiceMode = "any" | "yes" | "no";
export function filterChoiceMode(choice: DepositFilterChoice, ids: string[]): FilterChoiceMode {
  if (choice.ids.some((id) => ids.includes(id))) return "yes";
  return choice.ids.some((id) => ids.includes(`not:${id}`)) ? "no" : "any";
}
export function filterChoiceSelected(choice: DepositFilterChoice, ids: string[]): boolean {
  return filterChoiceMode(choice, ids) === "yes";
}
export function setFilterChoiceMode(
  choice: DepositFilterChoice,
  ids: string[],
  mode: FilterChoiceMode
): string[] {
  const next = ids.filter(
    (id) => !choice.ids.includes(id) && !choice.ids.some((value) => id === `not:${value}`)
  );
  return mode === "any"
    ? next
    : [...next, ...choice.ids.map((id) => (mode === "yes" ? id : `not:${id}`))];
}
export function availableFilterChoices(catalog: DepositFacetCatalog, selected: string[] = []) {
  const available = new Set(catalog.options.map((option) => option.id));
  return DEPOSIT_FILTER_CHOICES.filter((choice) =>
    choice.ids.some(
      (id) => available.has(id) || selected.includes(id) || selected.includes(`not:${id}`)
    )
  );
}
export function toggleFilterChoice(choice: DepositFilterChoice, ids: string[]): string[] {
  return setFilterChoiceMode(choice, ids, filterChoiceMode(choice, ids) !== "any" ? "any" : "yes");
}

/** Combine equivalent schedules into one removable selection, including legacy URLs. */
export function selectedFilterChoices(ids: string[], catalog: DepositFacetCatalog) {
  const remaining = new Set(ids);
  const selections: { id: string; ids: string[]; label: string }[] = [];
  for (const choice of DEPOSIT_FILTER_CHOICES) {
    const selected = choice.ids.filter((id) => remaining.has(id));
    if (!selected.length) continue;
    selections.push({ id: choice.id, ids: selected, label: choice.label });
    selected.forEach((id) => remaining.delete(id));
  }
  for (const choice of DEPOSIT_FILTER_CHOICES) {
    const excluded = choice.ids.map((id) => `not:${id}`).filter((id) => remaining.has(id));
    if (!excluded.length) continue;
    selections.push({ id: `not:${choice.id}`, ids: excluded, label: `Исключено: ${choice.label}` });
    excluded.forEach((id) => remaining.delete(id));
  }
  for (const id of remaining) {
    selections.push({
      id,
      ids: [id],
      label: catalog.options.find((option) => option.id === id)?.label ?? facetLabel(id)
    });
  }
  return selections;
}
