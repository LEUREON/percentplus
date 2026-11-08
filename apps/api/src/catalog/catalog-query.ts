import { BadRequestException } from "@nestjs/common";
import type {
  DepositEarlyTerminationRule,
  DepositInterestPaymentFrequency,
  DepositProductType,
  DepositSort,
  InvestmentCapitalProtection,
  InvestmentLiquidity,
  InvestmentProductType,
  InvestmentRiskLevel,
  InvestmentSort,
  PublicDepositListQuery,
  PublicInvestmentListQuery
} from "@bank-scanner/contracts/catalog";

export interface BankListQuery {
  cursor?: string;
  limit: number;
  query?: string;
}

const publicIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const decimalPattern = /^(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,4})?$/;
const depositSorts = new Set<DepositSort>([
  "rate_desc",
  "income_desc",
  "rate_asc",
  "amount_asc",
  "term_asc"
]);
const depositPaymentFrequencies = new Set<DepositInterestPaymentFrequency>([
  "daily",
  "monthly",
  "calendar_monthly",
  "quarterly",
  "annually",
  "at_maturity",
  "upfront"
]);
const depositEarlyTerminationRules = new Set<DepositEarlyTerminationRule>([
  "demand_rate",
  "preferential",
  "custom"
]);
const depositProductTypes = new Set<DepositProductType>(["deposit", "savings_account"]);
const investmentSorts = new Set<InvestmentSort>(["yield_desc", "amount_asc", "horizon_asc"]);

export interface CatalogSortCursor {
  publicId: string;
  value: string;
}

function badRequest(detail: string): BadRequestException {
  return new BadRequestException({
    detail,
    status: 400,
    title: "Invalid query parameter",
    type: "about:blank"
  });
}

function readSingle(query: Record<string, unknown>, key: string): string | undefined {
  const value = query[key];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw badRequest(`Parameter "${key}" must be provided once as a string.`);
  }

  return value;
}

function parseLimit(value: string | undefined): number {
  if (value === undefined) {
    return 20;
  }

  if (!/^[0-9]+$/.test(value)) {
    throw badRequest('Parameter "limit" must be an integer from 1 to 100.');
  }

  const limit = Number(value);

  if (limit < 1 || limit > 100) {
    throw badRequest('Parameter "limit" must be an integer from 1 to 100.');
  }

  return limit;
}

function parseBoolean(value: string | undefined, key: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === "true") {
    return true;
  }

  if (value === "false") {
    return false;
  }

  throw badRequest(`Parameter "${key}" must be "true" or "false".`);
}

function parseDecimal(
  value: string | undefined,
  key: string,
  maximum?: number
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!decimalPattern.test(value) || (maximum !== undefined && Number(value) > maximum)) {
    throw badRequest(`Parameter "${key}" has an invalid decimal value.`);
  }

  return value;
}

export function encodePublicCursor(publicId: string): string {
  return Buffer.from(JSON.stringify({ publicId }), "utf8").toString("base64url");
}

export function decodePublicCursor(cursor: string | undefined): string | undefined {
  if (cursor === undefined) {
    return undefined;
  }

  try {
    const decoded: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));

    if (
      typeof decoded === "object" &&
      decoded !== null &&
      "publicId" in decoded &&
      typeof decoded.publicId === "string" &&
      publicIdPattern.test(decoded.publicId)
    ) {
      return decoded.publicId;
    }
  } catch {
    // Converted to a stable public 400 response below.
  }

  throw badRequest('Parameter "cursor" is invalid or was created by another endpoint.');
}

export function encodeCatalogSortCursor(
  kind: "deposits" | "investments",
  sort: DepositSort | InvestmentSort,
  value: string,
  publicId: string
): string {
  return Buffer.from(JSON.stringify({ kind, publicId, sort, value }), "utf8").toString("base64url");
}

export function decodeCatalogSortCursor(
  cursor: string | undefined,
  kind: "deposits" | "investments",
  sort: DepositSort | InvestmentSort
): CatalogSortCursor | undefined {
  if (cursor === undefined) return undefined;

  try {
    const decoded: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      typeof decoded === "object" &&
      decoded !== null &&
      "kind" in decoded &&
      decoded.kind === kind &&
      "sort" in decoded &&
      decoded.sort === sort &&
      "value" in decoded &&
      typeof decoded.value === "string" &&
      decimalPattern.test(decoded.value) &&
      "publicId" in decoded &&
      typeof decoded.publicId === "string" &&
      publicIdPattern.test(decoded.publicId)
    ) {
      return { publicId: decoded.publicId, value: decoded.value };
    }
  } catch {
    // Converted to a stable public 400 response below.
  }

  throw badRequest('Parameter "cursor" is invalid for the selected catalog sorting.');
}

export function parsePublicId(value: string): string {
  if (!publicIdPattern.test(value)) {
    throw badRequest("Path publicId must be a UUID.");
  }

  return value;
}

export function parseSlug(value: string, label: string): string {
  if (!slugPattern.test(value)) {
    throw badRequest(`${label} has an invalid slug.`);
  }

  return value;
}

export function parseBankListQuery(query: Record<string, unknown>): BankListQuery {
  const search = readSingle(query, "query")?.trim();
  const cursor = readSingle(query, "cursor");

  if (search !== undefined && (search.length === 0 || search.length > 100)) {
    throw badRequest('Parameter "query" must contain from 1 to 100 characters.');
  }

  return {
    ...(cursor === undefined ? {} : { cursor }),
    limit: parseLimit(readSingle(query, "limit")),
    ...(search === undefined ? {} : { query: search })
  };
}

export function parseDepositListQuery(query: Record<string, unknown>): PublicDepositListQuery {
  const accrualBalance = readSingle(query, "accrualBalance");
  if (
    accrualBalance !== undefined &&
    !["daily", "minimum_monthly", "principal"].includes(accrualBalance)
  )
    throw badRequest('Parameter "accrualBalance" has an unsupported value.');
  const currency = readSingle(query, "currency")?.toUpperCase();
  const termDaysRaw = readSingle(query, "termDays");
  const termFromDaysRaw = readSingle(query, "termFromDays");
  const termToDaysRaw = readSingle(query, "termToDays");
  const openingChannel = readSingle(query, "openingChannel");
  const bankRaw = readSingle(query, "bank");
  const amount = parseDecimal(readSingle(query, "amount"), "amount");
  const autoRenewal = parseBoolean(readSingle(query, "autoRenewal"), "autoRenewal");
  const capitalization = parseBoolean(readSingle(query, "capitalization"), "capitalization");
  const cursor = readSingle(query, "cursor");
  const earlyTerminationRule = readSingle(query, "earlyTerminationRule");
  const insuredOnly = parseBoolean(readSingle(query, "insuredOnly"), "insuredOnly");
  const nonResident = parseBoolean(readSingle(query, "nonResident"), "nonResident");
  const withoutSubscription = parseBoolean(
    readSingle(query, "withoutSubscription"),
    "withoutSubscription"
  );
  const withoutSpending = parseBoolean(readSingle(query, "withoutSpending"), "withoutSpending");
  const withoutNewMoney = parseBoolean(readSingle(query, "withoutNewMoney"), "withoutNewMoney");
  const withoutNewCustomer = parseBoolean(
    readSingle(query, "withoutNewCustomer"),
    "withoutNewCustomer"
  );
  const interestPaymentFrequency = readSingle(query, "interestPaymentFrequency");
  const partialWithdrawal = parseBoolean(
    readSingle(query, "partialWithdrawal"),
    "partialWithdrawal"
  );
  const productType = readSingle(query, "productType");
  const rateFrom = parseDecimal(readSingle(query, "rateFrom"), "rateFrom", 100);
  const rateTo = parseDecimal(readSingle(query, "rateTo"), "rateTo", 100);
  const replenishment = parseBoolean(readSingle(query, "replenishment"), "replenishment");
  const sortValue = readSingle(query, "sort") ?? "rate_desc";

  if (!depositSorts.has(sortValue as DepositSort)) {
    throw badRequest('Parameter "sort" has an unsupported value.');
  }

  if (currency !== undefined && !/^[A-Z]{3}$/.test(currency)) {
    throw badRequest('Parameter "currency" must be a three-letter ISO code.');
  }

  function parseTerm(value: string | undefined, parameter: string): number | undefined {
    if (value === undefined) return undefined;
    if (!/^[0-9]+$/.test(value)) {
      throw badRequest(`Parameter "${parameter}" must be a positive integer.`);
    }
    const parsed = Number(value);
    if (parsed < 1 || parsed > 36_500) {
      throw badRequest(`Parameter "${parameter}" must be from 1 to 36500.`);
    }
    return parsed;
  }

  function parseTermList(value: string | undefined): number[] | undefined {
    if (value === undefined) return undefined;
    const values = value.split(",");
    if (values.length > 16 || values.some((item) => item.length === 0)) {
      throw badRequest('Parameter "termDays" must contain from 1 to 16 terms.');
    }
    return Array.from(new Set(values.map((item) => parseTerm(item, "termDays")!)));
  }

  const termDays = parseTermList(termDaysRaw);
  const termFromDays = parseTerm(termFromDaysRaw, "termFromDays");
  const termToDays = parseTerm(termToDaysRaw, "termToDays");

  if (termDays !== undefined && (termFromDays !== undefined || termToDays !== undefined)) {
    throw badRequest('Parameter "termDays" cannot be combined with a term range.');
  }
  if (termFromDays !== undefined && termToDays !== undefined && termFromDays > termToDays) {
    throw badRequest('Parameter "termFromDays" must not exceed "termToDays".');
  }
  if (rateFrom !== undefined && rateTo !== undefined && Number(rateFrom) > Number(rateTo)) {
    throw badRequest('Parameter "rateFrom" must not exceed "rateTo".');
  }

  if (
    openingChannel !== undefined &&
    !["any", "atm", "branch", "mobile", "online"].includes(openingChannel)
  ) {
    throw badRequest('Parameter "openingChannel" has an unsupported value.');
  }

  if (
    interestPaymentFrequency !== undefined &&
    !depositPaymentFrequencies.has(interestPaymentFrequency as DepositInterestPaymentFrequency)
  ) {
    throw badRequest('Parameter "interestPaymentFrequency" has an unsupported value.');
  }

  if (
    earlyTerminationRule !== undefined &&
    !depositEarlyTerminationRules.has(earlyTerminationRule as DepositEarlyTerminationRule)
  ) {
    throw badRequest('Parameter "earlyTerminationRule" has an unsupported value.');
  }

  if (productType !== undefined && !depositProductTypes.has(productType as DepositProductType)) {
    throw badRequest('Parameter "productType" has an unsupported value.');
  }

  const bankSlugs = bankRaw
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (bankSlugs?.some((slug) => !slugPattern.test(slug)) === true) {
    throw badRequest('Parameter "bank" contains an invalid slug.');
  }

  return {
    ...(amount === undefined ? {} : { amount }),
    ...(autoRenewal === undefined ? {} : { autoRenewal }),
    ...(bankSlugs === undefined || bankSlugs.length === 0 ? {} : { bankSlugs }),
    ...(capitalization === undefined ? {} : { capitalization }),
    ...(currency === undefined ? {} : { currency }),
    ...(cursor === undefined ? {} : { cursor }),
    ...(earlyTerminationRule === undefined
      ? {}
      : { earlyTerminationRule: earlyTerminationRule as DepositEarlyTerminationRule }),
    ...(insuredOnly === undefined ? {} : { insuredOnly }),
    ...(nonResident === undefined ? {} : { nonResident }),
    ...(interestPaymentFrequency === undefined
      ? {}
      : {
          interestPaymentFrequency: interestPaymentFrequency as DepositInterestPaymentFrequency
        }),
    ...(accrualBalance === undefined
      ? {}
      : { accrualBalance: accrualBalance as "daily" | "minimum_monthly" | "principal" }),
    limit: parseLimit(readSingle(query, "limit")),
    ...(openingChannel === undefined ? {} : { openingChannel }),
    ...(partialWithdrawal === undefined ? {} : { partialWithdrawal }),
    ...(productType === undefined ? {} : { productType: productType as DepositProductType }),
    ...(rateFrom === undefined ? {} : { rateFrom }),
    ...(rateTo === undefined ? {} : { rateTo }),
    ...(replenishment === undefined ? {} : { replenishment }),
    sort: sortValue as DepositSort,
    ...(termDays === undefined ? {} : { termDays }),
    ...(termFromDays === undefined ? {} : { termFromDays }),
    ...(termToDays === undefined ? {} : { termToDays }),
    ...(withoutSubscription === undefined ? {} : { withoutSubscription }),
    ...(withoutSpending === undefined ? {} : { withoutSpending }),
    ...(withoutNewMoney === undefined ? {} : { withoutNewMoney }),
    ...(withoutNewCustomer === undefined ? {} : { withoutNewCustomer })
  };
}

export function parseInvestmentListQuery(
  query: Record<string, unknown>
): PublicInvestmentListQuery {
  const amount = parseDecimal(readSingle(query, "amount"), "amount");
  const bankRaw = readSingle(query, "bank");
  const capitalProtection = readSingle(query, "capitalProtection");
  const cursor = readSingle(query, "cursor");
  const horizonRaw = readSingle(query, "horizonMonths");
  const liquidity = readSingle(query, "liquidity");
  const productType = readSingle(query, "productType");
  const qualifiedInvestor = parseBoolean(
    readSingle(query, "qualifiedInvestor"),
    "qualifiedInvestor"
  );
  const riskLevel = readSingle(query, "riskLevel");
  const sortValue = readSingle(query, "sort") ?? "yield_desc";
  const yieldFrom = parseDecimal(readSingle(query, "yieldFrom"), "yieldFrom", 100);

  let horizonMonths: number | undefined;
  if (horizonRaw !== undefined) {
    if (!/^[0-9]+$/.test(horizonRaw)) {
      throw badRequest('Parameter "horizonMonths" must be a positive integer.');
    }
    horizonMonths = Number(horizonRaw);
    if (horizonMonths < 1 || horizonMonths > 1_200) {
      throw badRequest('Parameter "horizonMonths" must be from 1 to 1200.');
    }
  }

  if (riskLevel !== undefined && !["low", "medium", "high"].includes(riskLevel)) {
    throw badRequest('Parameter "riskLevel" has an unsupported value.');
  }
  if (capitalProtection !== undefined && !["full", "partial", "none"].includes(capitalProtection)) {
    throw badRequest('Parameter "capitalProtection" has an unsupported value.');
  }
  if (!investmentSorts.has(sortValue as InvestmentSort)) {
    throw badRequest('Parameter "sort" has an unsupported value.');
  }
  if (liquidity !== undefined && !["high", "medium", "low", "locked"].includes(liquidity)) {
    throw badRequest('Parameter "liquidity" has an unsupported value.');
  }
  if (
    productType !== undefined &&
    !["bond", "mutual_fund", "brokerage_strategy", "structured_product", "other"].includes(
      productType
    )
  ) {
    throw badRequest('Parameter "productType" has an unsupported value.');
  }

  const bankSlugs = bankRaw
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (bankSlugs?.some((value) => !slugPattern.test(value)) === true) {
    throw badRequest('Parameter "bank" contains an invalid slug.');
  }

  return {
    ...(amount === undefined ? {} : { amount }),
    ...(bankSlugs === undefined || bankSlugs.length === 0 ? {} : { bankSlugs }),
    ...(capitalProtection === undefined
      ? {}
      : { capitalProtection: capitalProtection as InvestmentCapitalProtection }),
    ...(cursor === undefined ? {} : { cursor }),
    ...(horizonMonths === undefined ? {} : { horizonMonths }),
    limit: parseLimit(readSingle(query, "limit")),
    ...(liquidity === undefined ? {} : { liquidity: liquidity as InvestmentLiquidity }),
    ...(productType === undefined ? {} : { productType: productType as InvestmentProductType }),
    ...(qualifiedInvestor === undefined ? {} : { qualifiedInvestor }),
    ...(riskLevel === undefined ? {} : { riskLevel: riskLevel as InvestmentRiskLevel }),
    sort: sortValue as InvestmentSort,
    ...(yieldFrom === undefined ? {} : { yieldFrom })
  };
}
