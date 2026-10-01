import { depositTermsError } from "@bank-scanner/contracts/deposit-rate";
import type { ProductFormValues } from "../components/catalog-products-workspace";
import { rateBandsError, rateBounds, validAmount, validHttpUrl, validRate } from "./catalog-editor";

export const editorSteps = [
  "О продукте",
  "Ставка и доход",
  "Пополнение и снятие",
  "Условия и нюансы",
  "Проверка"
];
export const operationLabels = {
  capitalization: "Проценты добавляются к вкладу",
  replenishment: "Можно пополнять",
  withdrawal: "Можно снимать часть денег",
  renewal: "Есть автоматическое продление",
  earlyClosure: "Условия досрочного закрытия проверены",
  conditions: "Дополнительные условия проверены"
} as const;
export type EditorChecks = Record<keyof typeof operationLabels, boolean>;
export interface PublicationIssue {
  step: number;
  message: string;
}

export type PublicationValues = Pick<
  ProductFormValues,
  | "autoRenewalConditionText"
  | "autoRenewalHasAddl"
  | "bankPublicId"
  | "capitalizationConditionText"
  | "capitalizationHasAddl"
  | "capitalizationInterval"
  | "conditions"
  | "currencyCode"
  | "earlyTerminationRate"
  | "earlyTerminationRule"
  | "earlyTerminationText"
  | "editorChecks"
  | "minAmountOffline"
  | "name"
  | "partialWithdrawalConditionText"
  | "partialWithdrawalHasAddl"
  | "productLinks"
  | "rateBands"
  | "replenishmentConditionText"
  | "replenishmentHasAddl"
  | "slug"
  | "sourceCheckedAt"
  | "terms"
>;

/** Shared by the review screen and submit, so a green review cannot bypass a missing rule. */
export function publicationIssues(values: PublicationValues): PublicationIssue[] {
  const issues: PublicationIssue[] = [];
  const add = (step: number, message: string) => issues.push({ step, message });
  if (!values.bankPublicId || !values.name.trim())
    add(0, "Выберите банк и укажите название продукта.");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(values.slug))
    add(0, "Проверьте адрес карточки в дополнительной информации.");
  if (!/^[A-Z]{3}$/.test(values.currencyCode)) add(0, "Укажите трёхбуквенный код валюты.");
  const ratesError = rateBandsError(values.rateBands);
  if (ratesError) add(1, ratesError);
  const termsError = depositTermsError(
    values.terms,
    Number(rateBounds(values.rateBands)?.maxTermDays)
  );
  if (termsError) add(1, termsError);
  if (values.rateBands.some((band) => band.rateKind !== "base" && !band.conditionGroup.trim()))
    add(1, "Объясните, кому доступна каждая повышенная или специальная ставка.");
  if (!values.editorChecks.capitalization)
    add(1, "Уточните, добавляются ли проценты к сумме вклада.");
  if (
    values.capitalizationInterval &&
    (!/^\d+$/.test(values.capitalizationInterval) ||
      Number(values.capitalizationInterval) < 1 ||
      Number(values.capitalizationInterval) > 4000)
  )
    add(1, "Период капитализации — целое число от 1 до 4 000 дней.");
  if (values.minAmountOffline.trim() && !validAmount(values.minAmountOffline))
    add(0, "Проверьте минимальную сумму для открытия в офисе.");
  for (const key of ["replenishment", "withdrawal", "renewal", "earlyClosure"] as const) {
    if (!values.editorChecks[key])
      add(
        2,
        key === "earlyClosure"
          ? "Укажите, что произойдёт при досрочном закрытии."
          : `Ответьте на вопрос «${operationLabels[key]}?».`
      );
  }
  if (values.earlyTerminationRate.trim() && !validRate(values.earlyTerminationRate))
    add(2, "Ставка при досрочном закрытии должна быть от 0 до 100%.");
  if (
    values.editorChecks.earlyClosure &&
    values.earlyTerminationRule === "demand_rate" &&
    !values.earlyTerminationRate.trim() &&
    !values.earlyTerminationText.trim()
  )
    add(2, "Укажите ставку пересчёта или объясните порядок досрочного закрытия.");
  if (
    values.editorChecks.earlyClosure &&
    ["custom", "preferential", "special_conditions"].includes(values.earlyTerminationRule) &&
    !values.earlyTerminationText.trim()
  )
    add(2, "Объясните, что произойдёт с процентами при досрочном закрытии.");
  for (const [flag, text] of [
    ["replenishmentHasAddl", "replenishmentConditionText"],
    ["partialWithdrawalHasAddl", "partialWithdrawalConditionText"],
    ["capitalizationHasAddl", "capitalizationConditionText"],
    ["autoRenewalHasAddl", "autoRenewalConditionText"]
  ] as const) {
    if (values[flag] && !values[text].trim())
      add(
        flag === "capitalizationHasAddl" ? 1 : 2,
        "Раскройте отмеченные особые условия операции."
      );
  }
  if (!values.editorChecks.conditions)
    add(3, "Подтвердите, что проверили дополнительные условия по тарифу.");
  if (
    values.conditions.some((condition) => !condition.title.trim() || !condition.description.trim())
  )
    add(3, "Заполните название и объяснение каждого нюанса или удалите пустой.");
  for (const [flag, text, label] of [
    ["requiresNewMoney", "newMoney", "новые деньги"],
    ["requiresNewCustomer", "newCustomer", "нового клиента"],
    ["requiresSpending", "spending", "покупки по карте"],
    ["requiresSubscription", "subscription", "подписку"]
  ] as const) {
    if (values.terms[flag] && !values.terms[text].trim())
      add(3, `Раскройте условие про ${label}: что нужно сделать и что будет при невыполнении.`);
  }
  if (values.productLinks.some((link) => link.url.trim() && !validHttpUrl(link.url)))
    add(4, "Ссылки должны начинаться с https:// или http://.");
  if (!values.productLinks.some((link) => validHttpUrl(link.url)))
    add(4, "Добавьте ссылку на официальный тариф или страницу продукта.");
  const checked = Date.parse(`${values.sourceCheckedAt}:00+03:00`);
  if (!values.sourceCheckedAt || !Number.isFinite(checked) || checked > Date.now() + 60000)
    add(4, "Укажите фактическую дату проверки источника, не позднее текущей.");
  return issues;
}
