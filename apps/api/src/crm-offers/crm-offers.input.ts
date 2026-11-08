import { BadRequestException } from "@nestjs/common";
import { depositTermLabels, readDepositTerms } from "@bank-scanner/contracts/deposit-rate";

export interface OfferCreateInput {
  depositProductPublicId: string;
  externalCode?: string | null | undefined;
  slug: string;
}

export interface OfferPatchInput {
  externalCode?: string | null | undefined;
  revision: bigint;
  slug?: string | undefined;
}

export interface VersionValuesInput {
  rateBands?: RateBandValuesInput[] | undefined;
  allRegions?: boolean | undefined;
  autoRenewalAvailable?: boolean | undefined;
  capitalizationAvailable?: boolean | undefined;
  currencyCode: string;
  earlyTerminationRate?: string | null | undefined;
  earlyTerminationRule: "custom" | "demand_rate" | "not_allowed" | "preferential" | "special_conditions";
  earlyTerminationText?: string | null | undefined;
  extraConditions?: Record<string, unknown> | undefined;
  interestPaymentFrequency: "annually" | "at_maturity" | "monthly" | "quarterly" | "upfront";
  maxAmount?: string | null | undefined;
  maxTermDays: number;
  minAmount: string;
  minAmountOffline?: string | null | undefined;
  minTermDays: number;
  openingChannel: "any" | "atm" | "branch" | "mobile" | "online";
  partialWithdrawalAvailable?: boolean | undefined;
  replenishmentAvailable?: boolean | undefined;
  residentOnly?: boolean | undefined;
  sourceCheckedAt?: Date | null | undefined;
  sourceUrl?: string | null | undefined;
  specialConditions?: string | null | undefined;
  premium?: boolean | undefined;
  premiumOnly?: boolean | undefined;
  productLinks?: { label: string; url: string; isPrimary?: boolean }[] | undefined;
  showEffectiveRate?: boolean | undefined;
  replenishmentConditionText?: string | null | undefined;
  partialWithdrawalConditionText?: string | null | undefined;
  capitalizationConditionText?: string | null | undefined;
  autoRenewalConditionText?: string | null | undefined;
  replenishmentHasAddl?: boolean | undefined;
  partialWithdrawalHasAddl?: boolean | undefined;
  capitalizationHasAddl?: boolean | undefined;
  autoRenewalHasAddl?: boolean | undefined;
  capitalizationInterval?: number | undefined;
  includeCapitalizationInRate?: boolean | undefined;
  salaryClientsAllowed?: boolean | undefined;
  pensionersAllowed?: boolean | undefined;
  conditions?:
    | Array<{ title: string; description: string; displayPriority?: number | undefined; required?: boolean; affectsRate?: boolean }>
    | undefined;
}

export type VersionPatchInput = Partial<VersionValuesInput> & { revision: bigint };

export interface RateBandValuesInput {
  amountFrom: string;
  amountTo?: string | null | undefined;
  conditionGroup?: string | null | undefined;
  displayPriority?: number | undefined;
  effectiveRate?: string | null | undefined;
  nominalRate: string;
  pensionAllClients?: boolean | undefined;
  rateKind?: "base" | "conditional" | "pensioner" | "promotional" | "salary" | "premium" | "custom" | undefined;
  termFromDays: number;
  termToDays: number;
}

export type RateBandPatchInput = Partial<RateBandValuesInput> & {
  revision: bigint;
  versionRevision: bigint;
};

const publicIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const amountPattern = /^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?$/;
const ratePattern = /^(?:0|[1-9][0-9]{0,2})(?:\.[0-9]{1,4})?$/;

function invalid(detail: string): never {
  throw new BadRequestException({
    detail,
    status: 400,
    title: "Invalid CRM request",
    type: "about:blank"
  });
}

function record(body: unknown): Record<string, unknown> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return invalid("The request body must be a JSON object.");
  }

  return body as Record<string, unknown>;
}

function requiredString(body: Record<string, unknown>, field: string, maximum: number): string {
  const value = body[field];

  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > maximum) {
    return invalid(`Field "${field}" must contain from 1 to ${maximum} characters.`);
  }

  return value.trim();
}

function optionalString(
  body: Record<string, unknown>,
  field: string,
  maximum: number
): string | null | undefined {
  const value = body[field];

  if (value === undefined || value === null) {
    return value;
  }

  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > maximum) {
    return invalid(`Field "${field}" must be null or contain from 1 to ${maximum} characters.`);
  }

  return value.trim();
}

function requiredInteger(
  body: Record<string, unknown>,
  field: string,
  minimum: number,
  maximum: number
): number {
  const value = body[field];

  if (!Number.isInteger(value) || (value as number) < minimum || (value as number) > maximum) {
    return invalid(`Field "${field}" must be an integer from ${minimum} to ${maximum}.`);
  }

  return value as number;
}

function optionalInteger(
  body: Record<string, unknown>,
  field: string,
  minimum: number,
  maximum: number
): number | undefined {
  return body[field] === undefined ? undefined : requiredInteger(body, field, minimum, maximum);
}

function optionalBoolean(body: Record<string, unknown>, field: string): boolean | undefined {
  const value = body[field];

  if (value === undefined || typeof value === "boolean") {
    return value;
  }

  return invalid(`Field "${field}" must be boolean.`);
}

function revision(body: Record<string, unknown>, field = "revision"): bigint {
  const value = body[field];

  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) {
    return invalid(`Field "${field}" must be a positive integer encoded as a string.`);
  }

  return BigInt(value);
}

function requiredDecimal(
  body: Record<string, unknown>,
  field: string,
  pattern: RegExp,
  maximum?: number
): string {
  const value = body[field];

  if (
    typeof value !== "string" ||
    !pattern.test(value) ||
    (maximum !== undefined && Number(value) > maximum)
  ) {
    return invalid(`Field "${field}" has an invalid decimal value.`);
  }

  return value;
}

function optionalDecimal(
  body: Record<string, unknown>,
  field: string,
  pattern: RegExp,
  maximum?: number
): string | null | undefined {
  if (body[field] === undefined || body[field] === null) {
    return body[field] as null | undefined;
  }

  return requiredDecimal(body, field, pattern, maximum);
}

function oneOf<const TValue extends string>(
  body: Record<string, unknown>,
  field: string,
  values: readonly TValue[]
): TValue {
  const value = body[field];

  if (typeof value !== "string" || !values.includes(value as TValue)) {
    return invalid(`Field "${field}" has an unsupported value.`);
  }

  return value as TValue;
}

function optionalDate(body: Record<string, unknown>, field: string): Date | null | undefined {
  const value = body[field];

  if (value === undefined || value === null) {
    return value;
  }

  if (typeof value !== "string") {
    return invalid(`Field "${field}" must be an ISO 8601 timestamp or null.`);
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return invalid(`Field "${field}" must be an ISO 8601 timestamp or null.`);
  }

  return parsed;
}

function optionalUrl(body: Record<string, unknown>, field: string): string | null | undefined {
  const value = optionalString(body, field, 2_048);

  if (value === undefined || value === null) {
    return value;
  }

  try {
    const url = new URL(value);

    if (!["http:", "https:"].includes(url.protocol)) {
      return invalid(`Field "${field}" must use HTTP or HTTPS.`);
    }
  } catch {
    return invalid(`Field "${field}" must be a valid URL.`);
  }

  return value;
}

function extraConditions(body: Record<string, unknown>): Record<string, unknown> | undefined {
  const value = body.extraConditions;

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return invalid('Field "extraConditions" must be a JSON object.');
  }

  if (JSON.stringify(value).length > 20_000) {
    return invalid('Field "extraConditions" is too large.');
  }

  if ("terms" in value) {
    const terms = value.terms;
    if (!terms || typeof terms !== "object" || Array.isArray(terms)) return invalid('Field "terms" must be an object.');
    const row = terms as Record<string, unknown>;
    if (row.rateModel !== undefined && !["fixed", "stepped", "indexed"].includes(String(row.rateModel))) return invalid("Unknown rate model.");
    if (row.balanceBasis !== undefined && !["standard", "daily", "minimum_monthly", "average_monthly", "unknown"].includes(String(row.balanceBasis))) return invalid("Unknown balance basis.");
    for (const key of Object.keys(depositTermLabels)) {
      if (row[key] !== undefined && (typeof row[key] !== "string" || row[key].length > 1000)) return invalid(`Invalid terms field: ${key}.`);
    }
    if (row.periods !== undefined && (!Array.isArray(row.periods) || row.periods.length > 50 || row.periods.some(period => !period || typeof period !== "object" || ["fromDay", "toDay", "rate"].some(key => typeof period[key] !== "number" || !Number.isFinite(period[key]))))) return invalid("Invalid rate periods.");
    return { ...value, terms: readDepositTerms(terms) };
  }
  return value as Record<string, unknown>;
}

function parseConditions(
  body: Record<string, unknown>
):
  | Array<{
      title: string;
      description: string;
      displayPriority?: number;
      required?: boolean;
      affectsRate?: boolean;
      buttonLabel?: string;
      buttonUrl?: string;
      actionLabel?: string;
      actionUrl?: string;
    }>
  | undefined {
  const value = body.conditions;

  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value)) {
    return invalid('Field "conditions" must be an array.');
  }

  if (value.length > 50) {
    return invalid('Field "conditions" cannot have more than 50 items.');
  }

  return value.map((item, index) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      return invalid(`Item at index ${index} in "conditions" must be an object.`);
    }

    const itemBody = item as Record<string, unknown>;
    const displayPriority = optionalInteger(itemBody, "displayPriority", 0, 10_000);
    const rawLabel =
      optionalString(itemBody, "buttonLabel", 180) ?? optionalString(itemBody, "actionLabel", 180);
    const buttonLabel = rawLabel ? rawLabel : undefined;
    const rawUrl =
      optionalString(itemBody, "buttonUrl", 8000) ?? optionalString(itemBody, "actionUrl", 8000);
    const buttonUrl = rawUrl ? rawUrl : undefined;
    return {
      title: requiredString(itemBody, "title", 500),
      description: requiredString(itemBody, "description", 10_000),
      required: optionalBoolean(itemBody, "required") ?? true,
      affectsRate: optionalBoolean(itemBody, "affectsRate") ?? true,
      ...(displayPriority !== undefined ? { displayPriority } : {}),
      ...(buttonLabel !== undefined ? { buttonLabel, actionLabel: buttonLabel } : {}),
      ...(buttonUrl !== undefined ? { buttonUrl, actionUrl: buttonUrl } : {})
    };
  });
}

export function parseUuid(value: string, label = "Path publicId"): string {
  if (!publicIdPattern.test(value)) {
    return invalid(`${label} must be a UUID.`);
  }

  return value;
}

export function parseVersionNumber(value: string): number {
  if (!/^[1-9][0-9]*$/.test(value)) {
    return invalid("Path version must be a positive integer.");
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed > 2_147_483_647) {
    return invalid("Path version is outside the supported range.");
  }

  return parsed;
}

export function parseOfferCreate(bodyValue: unknown): OfferCreateInput {
  const body = record(bodyValue);
  const productPublicId = requiredString(body, "depositProductPublicId", 36);
  const slug = requiredString(body, "slug", 120);

  if (!publicIdPattern.test(productPublicId)) {
    return invalid('Field "depositProductPublicId" must be a UUID.');
  }

  if (!slugPattern.test(slug)) {
    return invalid('Field "slug" must contain lowercase Latin letters, digits and hyphens.');
  }

  return {
    depositProductPublicId: productPublicId,
    externalCode: optionalString(body, "externalCode", 200),
    slug
  };
}

export function parseOfferPatch(bodyValue: unknown): OfferPatchInput {
  const body = record(bodyValue);
  const slugValue = body.slug;

  if (
    slugValue !== undefined &&
    (typeof slugValue !== "string" || !slugPattern.test(slugValue) || slugValue.length > 120)
  ) {
    return invalid('Field "slug" must contain lowercase Latin letters, digits and hyphens.');
  }

  return {
    externalCode: optionalString(body, "externalCode", 200),
    revision: revision(body),
    ...(slugValue === undefined ? {} : { slug: slugValue })
  };
}

function parseVersionValues(body: Record<string, unknown>): VersionValuesInput {
  const currencyCode = requiredString(body, "currencyCode", 3).toUpperCase();
  const minTermDays = requiredInteger(body, "minTermDays", 1, 36_500);
  const maxTermDays = requiredInteger(body, "maxTermDays", 1, 36_500);
  const minAmount = requiredDecimal(body, "minAmount", amountPattern);
  const maxAmount = optionalDecimal(body, "maxAmount", amountPattern);
  const earlyTerminationRate = optionalDecimal(body, "earlyTerminationRate", ratePattern, 100);

  if (!/^[A-Z]{3}$/.test(currencyCode)) {
    return invalid('Field "currencyCode" must contain three uppercase Latin letters.');
  }

  if (maxTermDays < minTermDays) {
    return invalid('"maxTermDays" must be greater than or equal to "minTermDays".');
  }

  if (maxAmount !== undefined && maxAmount !== null && Number(maxAmount) < Number(minAmount)) {
    return invalid('"maxAmount" must be greater than or equal to "minAmount".');
  }

  return {
    rateBands: parseVersionRateBands(body.rateBands),
    allRegions: optionalBoolean(body, "allRegions"),
    autoRenewalAvailable: optionalBoolean(body, "autoRenewalAvailable"),
    capitalizationAvailable: optionalBoolean(body, "capitalizationAvailable"),
    currencyCode,
    earlyTerminationRate,
    earlyTerminationRule: oneOf(body, "earlyTerminationRule", [
      "demand_rate",
      "preferential",
      "custom",
      "special_conditions",
      "not_allowed"
    ]),
    earlyTerminationText: optionalString(body, "earlyTerminationText", 2000),
    extraConditions: extraConditions(body),
    interestPaymentFrequency: oneOf(body, "interestPaymentFrequency", [
      "monthly",
      "quarterly",
      "annually",
      "at_maturity",
      "upfront"
    ]),
    maxAmount,
    maxTermDays,
    minAmount,
    minAmountOffline: optionalDecimal(body, "minAmountOffline", amountPattern),
    minTermDays,
    openingChannel: oneOf(body, "openingChannel", ["online", "branch", "mobile", "atm", "any"]),
    partialWithdrawalAvailable: optionalBoolean(body, "partialWithdrawalAvailable"),
    replenishmentAvailable: optionalBoolean(body, "replenishmentAvailable"),
    residentOnly: optionalBoolean(body, "residentOnly"),
    sourceCheckedAt: optionalDate(body, "sourceCheckedAt"),
    sourceUrl: optionalUrl(body, "sourceUrl"),
    specialConditions: optionalString(body, "specialConditions", 10_000),
    premium: optionalBoolean(body, "premium"),
    premiumOnly: optionalBoolean(body, "premiumOnly"),
    showEffectiveRate: optionalBoolean(body, "showEffectiveRate"),
    replenishmentConditionText: optionalString(body, "replenishmentConditionText", 2000),
    partialWithdrawalConditionText: optionalString(body, "partialWithdrawalConditionText", 2000),
    capitalizationConditionText: optionalString(body, "capitalizationConditionText", 2000),
    autoRenewalConditionText: optionalString(body, "autoRenewalConditionText", 2000),
    replenishmentHasAddl: optionalBoolean(body, "replenishmentHasAddl"),
    partialWithdrawalHasAddl: optionalBoolean(body, "partialWithdrawalHasAddl"),
    capitalizationHasAddl: optionalBoolean(body, "capitalizationHasAddl"),
    autoRenewalHasAddl: optionalBoolean(body, "autoRenewalHasAddl"),
    capitalizationInterval: optionalInteger(body, "capitalizationInterval", 1, 4000),
    includeCapitalizationInRate: optionalBoolean(body, "includeCapitalizationInRate"),
    salaryClientsAllowed: optionalBoolean(body, "salaryClientsAllowed"),
    pensionersAllowed: optionalBoolean(body, "pensionersAllowed"),
    productLinks: parseProductLinks(body.productLinks),
    conditions: parseConditions(body)
  };
}

function parseVersionRateBands(value: unknown): RateBandValuesInput[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 500) return invalid('Field "rateBands" must contain at most 500 rows.');
  return value.map((item) => parseRateValues(record(item)));
}

function parseProductLinks(value: unknown): VersionValuesInput["productLinks"] {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 20) return invalid('Field "productLinks" must contain at most 20 links.');
  const links = value.map((item) => {
    const link = record(item);
    const url = optionalUrl(link, "url");
    if (!url) return invalid('Every product link requires an HTTP or HTTPS URL.');
    return { label: requiredString(link, "label", 200), url, isPrimary: optionalBoolean(link, "isPrimary") ?? false };
  });
  if (links.filter((link) => link.isPrimary).length > 1) return invalid('Only one product link can be primary.');
  return links;
}

export function parseVersionCreate(bodyValue: unknown): VersionValuesInput {
  return parseVersionValues(record(bodyValue));
}

export function parseVersionPatch(bodyValue: unknown): VersionPatchInput {
  const body = record(bodyValue);
  const defaults = {
    currencyCode: body.currencyCode ?? "RUB",
    earlyTerminationRule: body.earlyTerminationRule ?? "demand_rate",
    interestPaymentFrequency: body.interestPaymentFrequency ?? "at_maturity",
    maxTermDays: body.maxTermDays ?? 1,
    minAmount: body.minAmount ?? "0",
    minTermDays: body.minTermDays ?? 1,
    openingChannel: body.openingChannel ?? "any"
  };
  const parsed = parseVersionValues({ ...body, ...defaults });
  const result: VersionPatchInput = { revision: revision(body) };

  for (const field of [
    "rateBands",
    "allRegions",
    "autoRenewalAvailable",
    "capitalizationAvailable",
    "currencyCode",
    "earlyTerminationRate",
    "earlyTerminationRule",
    "earlyTerminationText",
    "extraConditions",
    "interestPaymentFrequency",
    "maxAmount",
    "maxTermDays",
    "minAmount",
    "minAmountOffline",
    "minTermDays",
    "openingChannel",
    "partialWithdrawalAvailable",
    "replenishmentAvailable",
    "residentOnly",
    "sourceCheckedAt",
    "sourceUrl",
    "specialConditions",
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
    "replenishmentHasAddl",
    "partialWithdrawalHasAddl",
    "capitalizationHasAddl",
    "autoRenewalHasAddl",
    "capitalizationInterval",
    "includeCapitalizationInRate",
    "salaryClientsAllowed",
    "pensionersAllowed",
    "productLinks",
    "conditions"
  ] as const) {
    if (body[field] !== undefined) {
      Object.assign(result, { [field]: parsed[field] });
    }
  }

  return result;
}

function parseRateValues(body: Record<string, unknown>): RateBandValuesInput {
  const amountFrom = requiredDecimal(body, "amountFrom", amountPattern);
  const amountTo = optionalDecimal(body, "amountTo", amountPattern);
  const termFromDays = requiredInteger(body, "termFromDays", 1, 36_500);
  const termToDays = requiredInteger(body, "termToDays", 1, 36_500);

  if (amountTo !== undefined && amountTo !== null && Number(amountTo) < Number(amountFrom)) {
    return invalid('"amountTo" must be greater than or equal to "amountFrom".');
  }

  if (termToDays < termFromDays) {
    return invalid('"termToDays" must be greater than or equal to "termFromDays".');
  }

  return {
    amountFrom,
    amountTo,
    conditionGroup: optionalString(body, "conditionGroup", 200),
    displayPriority: optionalInteger(body, "displayPriority", 0, 10_000),
    effectiveRate: optionalDecimal(body, "effectiveRate", ratePattern, 100),
    nominalRate: requiredDecimal(body, "nominalRate", ratePattern, 100),
    pensionAllClients: typeof body.pensionAllClients === "boolean" ? body.pensionAllClients : true,
    rateKind:
      body.rateKind === undefined
        ? undefined
        : oneOf(body, "rateKind", ["base", "conditional", "promotional", "salary", "pensioner", "premium", "custom"]),
    termFromDays,
    termToDays
  };
}

export function parseRateBandCreate(
  bodyValue: unknown
): RateBandValuesInput & { versionRevision: bigint } {
  const body = record(bodyValue);

  return {
    ...parseRateValues(body),
    versionRevision: revision(body, "versionRevision")
  };
}

export function parseRateBandPatch(bodyValue: unknown): RateBandPatchInput {
  const body = record(bodyValue);
  const defaults = {
    amountFrom: body.amountFrom ?? "0",
    nominalRate: body.nominalRate ?? "0",
    termFromDays: body.termFromDays ?? 1,
    termToDays: body.termToDays ?? 1
  };
  const parsed = parseRateValues({ ...body, ...defaults });
  const result: RateBandPatchInput = {
    revision: revision(body),
    versionRevision: revision(body, "versionRevision")
  };

  for (const field of [
    "amountFrom",
    "amountTo",
    "conditionGroup",
    "displayPriority",
    "effectiveRate",
    "nominalRate",
    "pensionAllClients",
    "rateKind",
    "termFromDays",
    "termToDays"
  ] as const) {
    if (body[field] !== undefined) {
      Object.assign(result, { [field]: parsed[field] });
    }
  }

  return result;
}

export function parseTransition(bodyValue: unknown): { revision: bigint } {
  return { revision: revision(record(bodyValue)) };
}

export function parseReject(bodyValue: unknown): { comment: string; revision: bigint } {
  const body = record(bodyValue);

  return {
    comment: requiredString(body, "comment", 2_000),
    revision: revision(body)
  };
}
