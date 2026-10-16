import { BadRequestException } from "@nestjs/common";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { depositOfferVersions, interestRateBands } from "@bank-scanner/database/schema";
import { parseEditorValues } from "../crm-catalog/product-editor.input.js";
import { publicationData } from "../crm-catalog/product-editor-publication.js";

export const OFFERS_IMPORT_BODY_LIMIT = 32 * 1024 * 1024;
export const versionFields = [
  "currencyCode",
  "minAmount",
  "minAmountOffline",
  "maxAmount",
  "minTermDays",
  "maxTermDays",
  "openingChannel",
  "residentOnly",
  "allRegions",
  "interestPaymentFrequency",
  "capitalizationAvailable",
  "replenishmentAvailable",
  "partialWithdrawalAvailable",
  "autoRenewalAvailable",
  "earlyTerminationRule",
  "earlyTerminationRate",
  "earlyTerminationText",
  "premium",
  "premiumOnly",
  "showEffectiveRate",
  "replenishmentConditionText",
  "partialWithdrawalConditionText",
  "capitalizationConditionText",
  "autoRenewalConditionText",
  "replenishmentHasAddl",
  "partialWithdrawalHasAddl",
  "capitalizationHasAddl",
  "autoRenewalHasAddl",
  "capitalizationInterval",
  "includeCapitalizationInRate",
  "salaryClientsAllowed",
  "pensionersAllowed",
  "specialConditions",
  "extraConditions",
  "productLinks",
  "sourceUrl",
  "sourceCheckedAt"
] as const;
export type VersionPayload = Pick<
  typeof depositOfferVersions.$inferInsert,
  (typeof versionFields)[number]
>;
export type BandPayload = Omit<typeof interestRateBands.$inferInsert, "offerVersionId">;
export type TransferItem = Record<string, unknown> & {
  offerId?: string;
  bankPublicId?: string;
  bankName?: string;
  productPublicId?: string;
  productName?: string;
  productType?: "deposit" | "savings_account";
};
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new BadRequestException("Ожидается объект с данными продукта.");
  return value as Record<string, unknown>;
}
export function transferItems(data: unknown): TransferItem[] {
  const envelope = Array.isArray(data) ? null : record(data);
  if (envelope?.formatVersion !== undefined && ![1, 2].includes(Number(envelope.formatVersion)))
    throw new BadRequestException("Версия файла импорта не поддерживается.");
  const items = envelope ? envelope.items : data;
  if (!Array.isArray(items) || items.length > 5000)
    throw new BadRequestException("Файл должен содержать массив items (не более 5000 продуктов).");
  const ids = new Set<string>();
  return items.map((raw, index) => {
    const item = record(raw);
    for (const key of ["offerId", "bankPublicId", "productPublicId"])
      if (
        item[key] !== undefined &&
        (typeof item[key] !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item[key]))
      )
        throw new BadRequestException(`Продукт ${index + 1}: некорректный ${key}.`);
    for (const key of ["bankName", "productName"])
      if (item[key] !== undefined && (typeof item[key] !== "string" || item[key].length > 500))
        throw new BadRequestException(`Продукт ${index + 1}: некорректный ${key}.`);
    if (
      item.productType !== undefined &&
      !["deposit", "savings_account"].includes(String(item.productType))
    )
      throw new BadRequestException(`Продукт ${index + 1}: некорректный тип продукта.`);
    if (typeof item.offerId === "string") {
      if (ids.has(item.offerId))
        throw new BadRequestException(`Продукт ${index + 1}: ID вклада повторяется.`);
      ids.add(item.offerId);
    }
    return item as TransferItem;
  });
}
export function editorValuesOf(item: TransferItem): ProductEditorValues | null {
  if (item.extraConditions === undefined) return null;
  const extra = record(item.extraConditions);
  return extra.editorValues === undefined ? null : parseEditorValues(extra.editorValues);
}
export function pickVersionFields(value: Record<string, unknown>): Partial<VersionPayload> {
  return Object.fromEntries(
    versionFields.filter((key) => value[key] !== undefined).map((key) => [key, value[key]])
  ) as Partial<VersionPayload>;
}
function decimal(value: unknown, fallback: number, max = Number.MAX_SAFE_INTEGER): string {
  const raw = value ?? fallback;
  if (
    (typeof raw !== "number" && typeof raw !== "string") ||
    String(raw).trim() === "" ||
    !Number.isFinite(Number(raw)) ||
    Number(raw) < 0 ||
    Number(raw) > max
  )
    throw new BadRequestException("Некорректная сумма или ставка.");
  return String(raw);
}
function days(value: unknown): number {
  const raw = value ?? 1;
  if (
    (typeof raw !== "number" && typeof raw !== "string") ||
    !Number.isSafeInteger(Number(raw)) ||
    Number(raw) < 1 ||
    Number(raw) > 2147483647
  )
    throw new BadRequestException("Некорректный срок ставки.");
  return Number(raw);
}
export function importPayload(
  item: TransferItem,
  values: ProductEditorValues | null,
  current: Record<string, unknown> | null,
  now: Date
) {
  const version = { ...pickVersionFields(current ?? {}), ...pickVersionFields(item) };
  let bands: BandPayload[];
  let editorValues: ProductEditorValues | null = null;
  if (values) {
    const publication = publicationData(values);
    Object.assign(version, publication.version);
    version.extraConditions = {
      ...(item.extraConditions as Record<string, unknown>),
      ...publication.version.extraConditions
    };
    editorValues = publication.version.extraConditions.editorValues;
    const previousBands = new Map(
      (Array.isArray(item.rateBands) ? item.rateBands : []).map((raw) => {
        const band = record(raw);
        return [band.conditionGroup, band] as const;
      })
    );
    bands = publication.bands.map((band) => {
      const previous = previousBands.get(band.conditionGroup);
      const same =
        previous &&
        Number(previous.rate ?? previous.nominalRate) === Number(band.nominalRate) &&
        Number(previous.amountFrom) === Number(band.amountFrom) &&
        (previous.amountTo == null ? null : Number(previous.amountTo)) ===
          (band.amountTo == null ? null : Number(band.amountTo)) &&
        Number(previous.termFromDays) === band.termFromDays &&
        Number(previous.termToDays) === band.termToDays &&
        previous.rateKind === band.rateKind;
      return same
        ? {
            ...band,
            effectiveRate:
              previous.effectiveRate == null ? null : decimal(previous.effectiveRate, 0, 100),
            pensionAllClients: previous.pensionAllClients !== false
          }
        : band;
    });
  } else {
    if (!Array.isArray(item.rateBands) || !item.rateBands.length || item.rateBands.length > 1000)
      throw new BadRequestException("Укажите ставки продукта или extraConditions.editorValues.");
    const seen = new Set<string>();
    bands = item.rateBands
      .map((raw): BandPayload => {
        const band = record(raw);
        const amountFrom = decimal(band.amountFrom, 0);
        const amountTo = band.amountTo == null ? null : decimal(band.amountTo, 0);
        const termFromDays = days(band.termFromDays);
        const termToDays = days(band.termToDays ?? termFromDays);
        if (
          (amountTo !== null && Number(amountTo) < Number(amountFrom)) ||
          termToDays < termFromDays
        )
          throw new BadRequestException("Некорректные границы суммы или срока ставки.");
        const rateKind = String(band.rateKind ?? "base");
        if (
          ![
            "base",
            "conditional",
            "promotional",
            "salary",
            "pensioner",
            "premium",
            "custom"
          ].includes(rateKind)
        )
          throw new BadRequestException("Некорректная категория ставки.");
        if (band.conditionGroup != null && typeof band.conditionGroup !== "string")
          throw new BadRequestException("Некорректная группа ставки.");
        const displayPriority = band.displayPriority ?? 0;
        if (band.pensionAllClients !== undefined && typeof band.pensionAllClients !== "boolean")
          throw new BadRequestException("Некорректная доступность пенсионной ставки.");
        if (
          typeof displayPriority !== "number" ||
          !Number.isSafeInteger(displayPriority) ||
          displayPriority < 0
        )
          throw new BadRequestException("Некорректный порядок ставок.");
        return {
          currencyCode: String(version.currencyCode ?? "RUB"),
          amountFrom,
          amountTo,
          termFromDays,
          termToDays,
          rateKind,
          conditionGroup: (band.conditionGroup as string | null) ?? null,
          nominalRate: decimal(band.rate ?? band.nominalRate, 0, 100),
          effectiveRate: band.effectiveRate == null ? null : decimal(band.effectiveRate, 0, 100),
          pensionAllClients: band.pensionAllClients !== false,
          displayPriority
        };
      })
      .filter((band) => {
        const key = JSON.stringify([
          band.currencyCode,
          Number(band.amountFrom),
          band.amountTo == null ? null : Number(band.amountTo),
          band.termFromDays,
          band.termToDays,
          band.rateKind,
          band.conditionGroup
        ]);
        if (seen.has(key)) throw new BadRequestException("В файле повторяются диапазоны ставок.");
        seen.add(key);
        return true;
      });
  }
  version.currencyCode ??= "RUB";
  version.minAmount ??= "0";
  version.minTermDays ??= Math.min(...bands.map((band) => band.termFromDays));
  version.maxTermDays ??= Math.max(...bands.map((band) => band.termToDays));
  version.openingChannel ??= "any";
  if (version.openingChannel === "all") version.openingChannel = "any";
  version.interestPaymentFrequency ??= "at_maturity";
  if (version.interestPaymentFrequency === "end_of_term")
    version.interestPaymentFrequency = "at_maturity";
  if (!values && ["daily", "calendar_monthly", "custom"].includes(version.interestPaymentFrequency))
    throw new BadRequestException(
      "Для этой периодичности нужны параметры extraConditions.editorValues."
    );
  version.earlyTerminationRule ??= "not_allowed";
  const checkedAt = item.sourceCheckedAt ?? current?.sourceCheckedAt ?? now;
  version.sourceCheckedAt = checkedAt instanceof Date ? checkedAt : new Date(String(checkedAt));
  if (!Number.isFinite(version.sourceCheckedAt.getTime()))
    throw new BadRequestException("Некорректная дата проверки источника.");
  if (typeof version.sourceUrl !== "string" || !/^https?:\/\//i.test(version.sourceUrl))
    throw new BadRequestException("Укажите ссылку на источник продукта.");
  return { version: version as VersionPayload, bands, editorValues };
}
