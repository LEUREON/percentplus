import { BadRequestException } from "@nestjs/common";

export interface BankCreateInput {
  bic?: string | null | undefined;
  checkedAt?: Date | null | undefined;
  description?: string | null | undefined;
  inn?: string | null | undefined;
  isDepositInsuranceMember?: boolean | null | undefined;
  legalName?: string | null | undefined;
  licenseNumber?: string | null | undefined;
  logoUrl?: string | null | undefined;
  name: string;
  rating?: string | null | undefined;
  shortName?: string | null | undefined;
  slug: string;
  status?: "active" | "draft" | undefined;
  websiteUrl?: string | null | undefined;
}

export type BankPatchInput = Partial<BankCreateInput> & { revision: bigint };

export interface ProductCreateInput {
  bankPublicId: string;
  description?: string | null | undefined;
  externalCode?: string | null | undefined;
  name: string;
  productType: "deposit" | "savings_account";
  seoDescription?: string | null | undefined;
  seoTitle?: string | null | undefined;
  slug: string;
  status?: "active" | "draft" | undefined;
  summary?: string | null | undefined;
}

export type ProductPatchInput = Partial<Omit<ProductCreateInput, "bankPublicId">> & {
  revision: bigint;
};

export interface InvestmentVersionValuesInput {
  capitalProtection: "full" | "none" | "partial";
  currencyCode: string;
  description?: string | null | undefined;
  expectedYieldFrom?: string | null | undefined;
  expectedYieldTo?: string | null | undefined;
  horizonFromMonths: number;
  horizonToMonths: number;
  liquidity: "high" | "locked" | "low" | "medium";
  managementFee?: string | null | undefined;
  minAmount: string;
  name: string;
  productType: "bond" | "brokerage_strategy" | "mutual_fund" | "other" | "structured_product";
  qualifiedInvestorRequired: boolean;
  riskLevel: "high" | "low" | "medium";
  sourceUrl: string;
  specialConditions?: string | null | undefined;
  summary?: string | null | undefined;
}

export interface InvestmentProductCreateInput extends InvestmentVersionValuesInput {
  bankPublicId: string;
  externalCode?: string | null | undefined;
  slug: string;
}

export type InvestmentVersionPatchInput = Partial<InvestmentVersionValuesInput> & {
  revision: bigint;
};

export interface InvestmentRejectInput {
  comment: string;
  revision: bigint;
}

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const publicIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

function optionalBoolean(body: Record<string, unknown>, field: string): boolean | null | undefined {
  const value = body[field];

  if (value === undefined || value === null || typeof value === "boolean") {
    return value;
  }

  return invalid(`Field "${field}" must be boolean or null.`);
}

function optionalHttpUrl(body: Record<string, unknown>, field: string): string | null | undefined {
  const value = optionalString(body, field, 2_048);

  if (value === undefined || value === null) return value;

  try {
    const parsed = new URL(value);
    if (["http:", "https:"].includes(parsed.protocol)) return value;
  } catch {
    // Use the common validation error below instead of exposing parser details.
  }

  return invalid(`Field "${field}" must be a valid HTTP or HTTPS URL.`);
}

function optionalLogoUrl(body: Record<string, unknown>): string | null | undefined {
  const value = optionalString(body, "logoUrl", 2_048);

  if (value === undefined || value === null) return value;
  const uploadPrefix = "/media/bank-logos/";
  if (value === "/sber-logo.svg") return value;
  if (value.startsWith(uploadPrefix) && publicIdPattern.test(value.slice(uploadPrefix.length))) {
    return value;
  }
  if (/^\/banks\/[a-z0-9-]+\.(?:png|webp)$/.test(value)) return value;
  if (/^\/banks\/[a-z0-9-]+\.svg(?:#mark)?$/.test(value)) return value;

  return optionalHttpUrl(body, "logoUrl");
}

function optionalDate(body: Record<string, unknown>, field: string): Date | null | undefined {
  const value = body[field];

  if (value === undefined || value === null) return value;
  if (typeof value !== "string") return invalid(`Field "${field}" must be an ISO date or null.`);

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return invalid(`Field "${field}" must be an ISO date or null.`);
  }

  return parsed;
}

function requiredBoolean(body: Record<string, unknown>, field: string): boolean {
  const value = body[field];
  if (typeof value !== "boolean") return invalid(`Field "${field}" must be boolean.`);
  return value;
}

function positiveInteger(body: Record<string, unknown>, field: string, maximum: number): number {
  const value = body[field];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > maximum) {
    return invalid(`Field "${field}" must be an integer from 1 to ${maximum}.`);
  }
  return value;
}

function decimalString(
  body: Record<string, unknown>,
  field: string,
  maximum: number,
  optional = false
): string | null | undefined {
  const value = body[field];
  if (optional && (value === undefined || value === null)) return value;
  if (typeof value !== "string" || !/^(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,4})?$/.test(value)) {
    return invalid(`Field "${field}" must be a non-negative decimal encoded as a string.`);
  }
  if (Number(value) > maximum) return invalid(`Field "${field}" is too large.`);
  return value;
}

function enumValue<TValue extends string>(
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

function httpUrl(body: Record<string, unknown>, field: string): string {
  const value = requiredString(body, field, 2_048);
  try {
    const parsed = new URL(value);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return invalid(`Field "${field}" must use HTTP or HTTPS.`);
    }
  } catch {
    return invalid(`Field "${field}" must be a valid URL.`);
  }
  return value;
}

function slug(body: Record<string, unknown>): string {
  const value = requiredString(body, "slug", 120);

  if (!slugPattern.test(value)) {
    return invalid('Field "slug" must contain lowercase Latin letters, digits and hyphens.');
  }

  return value;
}

function status(body: Record<string, unknown>): "active" | "draft" | undefined {
  const value = body.status;

  if (value === undefined || value === "active" || value === "draft") {
    return value;
  }

  return invalid('Field "status" must be "draft" or "active".');
}

function revision(body: Record<string, unknown>): bigint {
  const value = body.revision;

  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) {
    return invalid('Field "revision" must be a positive integer encoded as a string.');
  }

  return BigInt(value);
}

export function parsePublicId(value: string): string {
  if (!publicIdPattern.test(value)) {
    return invalid("Path publicId must be a UUID.");
  }

  return value;
}

export function parseInvestmentVersionNumber(value: string): number {
  if (!/^[1-9][0-9]*$/.test(value)) return invalid("Path version must be a positive integer.");
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) return invalid("Path version is too large.");
  return parsed;
}

export function parseBankCreate(bodyValue: unknown): BankCreateInput {
  const body = record(bodyValue);
  const websiteUrl = optionalHttpUrl(body, "websiteUrl");
  const logoUrl = optionalLogoUrl(body);
  const bic = optionalString(body, "bic", 9);
  const inn = optionalString(body, "inn", 12);
  const rating = decimalString(body, "rating", 5, true);

  if (bic !== undefined && bic !== null && !/^[0-9]{9}$/.test(bic)) {
    return invalid('Field "bic" must contain exactly 9 digits.');
  }

  if (inn !== undefined && inn !== null && !/^(?:[0-9]{10}|[0-9]{12})$/.test(inn)) {
    return invalid('Field "inn" must contain 10 or 12 digits.');
  }

  return {
    bic,
    checkedAt: optionalDate(body, "checkedAt"),
    description: optionalString(body, "description", 10_000),
    inn,
    isDepositInsuranceMember: optionalBoolean(body, "isDepositInsuranceMember"),
    legalName: optionalString(body, "legalName", 500),
    licenseNumber: optionalString(body, "licenseNumber", 100),
    logoUrl,
    name: requiredString(body, "name", 500),
    rating,
    shortName: optionalString(body, "shortName", 250),
    slug: slug(body),
    status: status(body),
    websiteUrl
  };
}

export function parseBankPatch(bodyValue: unknown): BankPatchInput {
  const body = record(bodyValue);
  const parsed = parseBankCreate({
    ...body,
    name: body.name ?? "placeholder",
    slug: body.slug ?? "placeholder"
  });
  const result: BankPatchInput = { revision: revision(body) };

  for (const field of [
    "bic",
    "checkedAt",
    "description",
    "inn",
    "isDepositInsuranceMember",
    "legalName",
    "licenseNumber",
    "logoUrl",
    "name",
    "rating",
    "shortName",
    "slug",
    "status",
    "websiteUrl"
  ] as const) {
    if (body[field] !== undefined) {
      Object.assign(result, { [field]: parsed[field] });
    }
  }

  return result;
}

export function parseProductCreate(bodyValue: unknown): ProductCreateInput {
  const body = record(bodyValue);
  const bankPublicId = requiredString(body, "bankPublicId", 36);

  if (!publicIdPattern.test(bankPublicId)) {
    return invalid('Field "bankPublicId" must be a UUID.');
  }

  return {
    bankPublicId,
    description: optionalString(body, "description", 10_000),
    externalCode: optionalString(body, "externalCode", 200),
    name: requiredString(body, "name", 500),
    productType: enumValue({ ...body, productType: body.productType ?? "deposit" }, "productType", [
      "deposit",
      "savings_account"
    ] as const),
    seoDescription: optionalString(body, "seoDescription", 500),
    seoTitle: optionalString(body, "seoTitle", 250),
    slug: slug(body),
    status: status(body),
    summary: optionalString(body, "summary", 1_000)
  };
}

export function parseProductPatch(bodyValue: unknown): ProductPatchInput {
  const body = record(bodyValue);
  const parsed = parseProductCreate({
    ...body,
    bankPublicId: "018f4f72-3d9b-7d1a-8d11-87cb21f58f02",
    name: body.name ?? "placeholder",
    slug: body.slug ?? "placeholder"
  });
  const result: ProductPatchInput = { revision: revision(body) };

  for (const field of [
    "description",
    "externalCode",
    "name",
    "productType",
    "seoDescription",
    "seoTitle",
    "slug",
    "status",
    "summary"
  ] as const) {
    if (body[field] !== undefined) {
      Object.assign(result, { [field]: parsed[field] });
    }
  }

  return result;
}

export function parseInvestmentProductCreate(bodyValue: unknown): InvestmentProductCreateInput {
  const body = record(bodyValue);
  const bankPublicId = requiredString(body, "bankPublicId", 36);
  if (!publicIdPattern.test(bankPublicId)) {
    return invalid('Field "bankPublicId" must be a UUID.');
  }
  const horizonFromMonths = positiveInteger(body, "horizonFromMonths", 1_200);
  const horizonToMonths = positiveInteger(body, "horizonToMonths", 1_200);
  if (horizonToMonths < horizonFromMonths) {
    return invalid('Field "horizonToMonths" must not be less than "horizonFromMonths".');
  }
  const expectedYieldFrom = decimalString(body, "expectedYieldFrom", 1_000, true);
  const expectedYieldTo = decimalString(body, "expectedYieldTo", 1_000, true);
  if (
    expectedYieldFrom !== undefined &&
    expectedYieldFrom !== null &&
    expectedYieldTo !== undefined &&
    expectedYieldTo !== null &&
    Number(expectedYieldTo) < Number(expectedYieldFrom)
  ) {
    return invalid('Field "expectedYieldTo" must not be less than "expectedYieldFrom".');
  }

  const currencyCode = requiredString(body, "currencyCode", 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currencyCode)) {
    return invalid('Field "currencyCode" must be a three-letter ISO code.');
  }

  return {
    bankPublicId,
    capitalProtection: enumValue(body, "capitalProtection", ["none", "partial", "full"] as const),
    currencyCode,
    description: optionalString(body, "description", 10_000),
    expectedYieldFrom,
    expectedYieldTo,
    externalCode: optionalString(body, "externalCode", 200),
    horizonFromMonths,
    horizonToMonths,
    liquidity: enumValue(body, "liquidity", ["high", "medium", "low", "locked"] as const),
    managementFee: decimalString(body, "managementFee", 100, true),
    minAmount: decimalString(body, "minAmount", 999_999_999_999_999_999)!,
    name: requiredString(body, "name", 500),
    productType: enumValue(body, "productType", [
      "bond",
      "mutual_fund",
      "brokerage_strategy",
      "structured_product",
      "other"
    ] as const),
    qualifiedInvestorRequired: requiredBoolean(body, "qualifiedInvestorRequired"),
    riskLevel: enumValue(body, "riskLevel", ["low", "medium", "high"] as const),
    slug: slug(body),
    sourceUrl: httpUrl(body, "sourceUrl"),
    specialConditions: optionalString(body, "specialConditions", 10_000),
    summary: optionalString(body, "summary", 1_000)
  };
}

export function parseInvestmentVersionPatch(bodyValue: unknown): InvestmentVersionPatchInput {
  const body = record(bodyValue);
  const parsed = parseInvestmentProductCreate({
    ...body,
    bankPublicId: "018f4f72-3d9b-7d1a-8d11-87cb21f58f02",
    capitalProtection: body.capitalProtection ?? "none",
    currencyCode: body.currencyCode ?? "RUB",
    horizonFromMonths: body.horizonFromMonths ?? 1,
    horizonToMonths: body.horizonToMonths ?? body.horizonFromMonths ?? 1,
    liquidity: body.liquidity ?? "medium",
    minAmount: body.minAmount ?? "0",
    name: body.name ?? "placeholder",
    productType: body.productType ?? "other",
    qualifiedInvestorRequired: body.qualifiedInvestorRequired ?? false,
    riskLevel: body.riskLevel ?? "medium",
    slug: body.slug ?? "placeholder",
    sourceUrl: body.sourceUrl ?? "https://example.test/product"
  });
  const result: InvestmentVersionPatchInput = { revision: revision(body) };

  for (const field of [
    "capitalProtection",
    "currencyCode",
    "description",
    "expectedYieldFrom",
    "expectedYieldTo",
    "horizonFromMonths",
    "horizonToMonths",
    "liquidity",
    "managementFee",
    "minAmount",
    "name",
    "productType",
    "qualifiedInvestorRequired",
    "riskLevel",
    "sourceUrl",
    "specialConditions",
    "summary"
  ] as const) {
    if (body[field] !== undefined) Object.assign(result, { [field]: parsed[field] });
  }

  return result;
}

export function parseRevisionBody(bodyValue: unknown): bigint {
  return revision(record(bodyValue));
}

export function parseInvestmentReject(bodyValue: unknown): InvestmentRejectInput {
  const body = record(bodyValue);
  return {
    comment: requiredString(body, "comment", 2_000),
    revision: revision(body)
  };
}
