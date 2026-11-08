import { BadRequestException } from "@nestjs/common";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { parseEditorValues } from "../crm-catalog/product-editor.input.js";
import { DRAFT_RATE_TEMPLATE } from "./product-draft-prompt.js";

const labels: Record<string, string> = {
  schemaVersion: "Версия карточки",
  bankPublicId: "Банк",
  name: "Название",
  productType: "Тип продукта",
  currencyCode: "Валюта",
  openingChannel: "Способ открытия",
  minAmountOnline: "Минимум онлайн",
  minAmountBranch: "Минимум в отделении",
  minAmountAtm: "Минимум в банкомате",
  residentOnly: "Резидентство",
  id: "Идентификатор",
  variantName: "Название варианта",
  variantDescription: "Описание варианта",
  sectionTitle: "Разделитель",
  rateKind: "Категория ставки",
  customTitle: "Название ставки",
  titles: "Названия",
  descriptions: "Описания",
  conditions: "Условия",
  parameters: "Дополнительные параметры",
  termMode: "Режим срока",
  termFromDays: "Срок от",
  termToDays: "Срок до",
  amountFrom: "Сумма от",
  amountTo: "Сумма до",
  ratePercent: "Годовая ставка",
  rateFixed: "Фиксация ставки",
  rateMode: "Режим ставки",
  durationMode: "Действие ставки",
  cbrOffset: "Надбавка к ставке ЦБ",
  boundsMode: "Границы суммы и срока",
  amountEnabled: "Ограничение суммы",
  termEnabled: "Ограничение срока",
  channelEnabled: "Ограничение открытия",
  includeCapitalization: "Капитализация",
  capitalizationFrequency: "Период капитализации",
  calculationDays: "Период расчёта",
  manualReturn: "Доходность",
  periods: "Периоды ставки",
  accrualRules: "Правила начисления",
  interestPayment: "Выплата процентов",
  operations: "Операции",
  earlyClosure: "Досрочное закрытие",
  actionLinks: "Ссылки",
  tiers: "Диапазоны ставки",
  openingDate: "Дата открытия",
  periodDescription: "Описание периодов",
  checkAmount: "Сумма для расчёта",
  checkChannel: "Открытие для расчёта",
  customRateDescription: "Особые условия расчёта"
};
const invalid = (candidate: unknown) => {
  try {
    parseEditorValues(candidate);
    return false;
  } catch (error) {
    if (error instanceof BadRequestException) return true;
    throw error;
  }
};
export class DraftFieldFormatError extends BadRequestException {
  constructor(readonly field: string, row?: number) {
    super(
      `Ответ ИИ: ${row === undefined ? "карточка" : `ставка №${row}`}, поле «${labels[field] ?? "Формат данных"}» не соответствует формату редактора. Карточка не изменена.`
    );
  }
}

function fail(field: string, row?: number): never {
  throw new DraftFieldFormatError(field, row);
}

// Diagnostic probes use the same authoritative editor validator, only after it rejects a response.
// They never repair, coerce, truncate, save or accept the model's financial values.
export function validateDraftValues(
  candidate: Record<string, unknown>,
  original: ProductEditorValues
) {
  try {
    return parseEditorValues(candidate);
  } catch (error) {
    if (!(error instanceof BadRequestException)) throw error;
    if (JSON.stringify(candidate).length > 300_000)
      throw new BadRequestException(
        "Ответ ИИ: карточка превышает 300 000 символов. Сократите описания или уточните разделы документа. Карточка не изменена."
      );
    const baseline = { ...original, rates: [] };
    for (const key of new Set([...Object.keys(baseline), ...Object.keys(candidate)])) {
      if (key !== "rates" && invalid({ ...baseline, [key]: candidate[key] })) fail(key);
    }
    if (!Array.isArray(candidate.rates) || candidate.rates.length > 200)
      throw new BadRequestException(
        "Ответ ИИ: список ставок должен содержать не более 200 строк. Карточка не изменена."
      );
    const ids = new Set<unknown>();
    for (const [index, raw] of candidate.rates.entries()) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("", index + 1);
      const row = raw as Record<string, unknown>;
      if (ids.has(row.id)) fail("id", index + 1);
      ids.add(row.id);
      if (!invalid({ ...baseline, rates: [row] })) continue;
      for (const key of new Set([...Object.keys(DRAFT_RATE_TEMPLATE), ...Object.keys(row)])) {
        if (invalid({ ...baseline, rates: [{ ...DRAFT_RATE_TEMPLATE, [key]: row[key] }] }))
          fail(key, index + 1);
      }
      fail("", index + 1);
    }
    fail("");
  }
}
