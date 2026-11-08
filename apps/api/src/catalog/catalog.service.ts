import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { Inject, Injectable, InternalServerErrorException } from "@nestjs/common";
import type {
  CursorPage,
  DepositOfferEditorialDetails,
  PublicBankDirectoryItem,
  PublicBankDetails,
  PublicDepositListQuery,
  PublicDepositOfferDetails,
  PublicDepositRateHistoryPoint,
  PublicDepositOfferListItem,
  PublicDepositProductDetails,
  PublicRateBand
} from "@bank-scanner/contracts/catalog";
import {
  effectiveDepositRateDecimal,
  readDepositTerms
} from "@bank-scanner/contracts/deposit-rate";
import {
  normalizeProductEditorValues,
  rateSectionTitles,
  productActionUrl,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import { currentOpeningDate } from "@bank-scanner/contracts/product-editor-periods";
import {
  editorEstimate as editorCalculation,
  rateAccrualRules,
  rateInterestPayment,
  headlineRate,
  matchingEditorRows
} from "@bank-scanner/contracts/product-editor-public";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  banks,
  depositOffers,
  depositOfferVersions,
  depositOfferVersionVerifications,
  depositProducts,
  interestRateBands
} from "@bank-scanner/database/schema";

import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { findMatchingBankSlugs } from "./bank-aliases.js";
import {
  decodeCatalogSortCursor,
  decodePublicCursor,
  encodeCatalogSortCursor,
  encodePublicCursor
} from "./catalog-query.js";
import type { BankListQuery, CatalogSortCursor } from "./catalog-query.js";
import { depositTermDayRange } from "./catalog-term.js";

interface OfferRow {
  allRegions: boolean;
  autoRenewalAvailable: boolean;
  bankInsuranceMember: boolean | null;
  bankLogoUrl: string | null;
  bankName: string;
  bankRating: string | null;
  bankSlug: string;
  capitalizationAvailable: boolean;
  currencyCode: string;
  earlyTerminationRule: string;
  earlyTerminationRate: string | null;
  extraConditions: unknown;
  premium: boolean;
  premiumOnly: boolean;
  showEffectiveRate: boolean;
  minAmountOffline: string | null;
  earlyTerminationText: string | null;
  replenishmentConditionText: string | null;
  partialWithdrawalConditionText: string | null;
  capitalizationConditionText: string | null;
  autoRenewalConditionText: string | null;
  replenishmentHasAddl: boolean;
  partialWithdrawalHasAddl: boolean;
  capitalizationHasAddl: boolean;
  autoRenewalHasAddl: boolean;
  capitalizationInterval: number | null;
  includeCapitalizationInRate: boolean;
  salaryClientsAllowed: boolean;
  pensionersAllowed: boolean;
  interestPaymentFrequency: string;
  maxAmount: string | null;
  maxTermDays: number;
  minAmount: string;
  minTermDays: number;
  offerId: bigint;
  offerPublicId: string;
  offerSlug: string;
  openingChannel: string;
  partialWithdrawalAvailable: boolean;
  productDescription: string | null;
  productName: string;
  productSeoDescription: string | null;
  productSeoTitle: string | null;
  productSlug: string;
  productType: string;
  replenishmentAvailable: boolean;
  residentOnly: boolean;
  sourceCheckedAt: Date | null;
  sourceNeedsReview: boolean;
  sourceUrl: string | null;
  productLinks: unknown;
  specialConditions: string | null;
  sortValue: string;
  validFrom: Date | null;
  versionId: bigint;
}

function afterSortCursor(
  sortExpression: SQL,
  publicIdExpression: SQL,
  cursor: CatalogSortCursor,
  descending: boolean
): SQL {
  const sortComparison = descending
    ? sql`${sortExpression} < ${cursor.value}`
    : sql`${sortExpression} > ${cursor.value}`;

  return sql`(${sortComparison} or (${sortExpression} = ${cursor.value} and ${publicIdExpression} > ${cursor.publicId}))`;
}

interface RateRow {
  amountFrom: string;
  amountTo: string | null;
  conditionGroup: string | null;
  effectiveRate: string | null;
  nominalRate: string;
  offerVersionId: bigint;
  rateKind: string;
  termFromDays: number;
  termToDays: number;
}

function resolveEffectiveRate(
  row: OfferRow,
  rateBand: PublicRateBand,
  termDays = Math.min(
    rateBand.termToDays,
    Math.max(
      rateBand.termFromDays,
      row.productType === "savings_account" ? 30 : rateBand.termFromDays
    )
  )
): PublicRateBand {
  return {
    ...rateBand,
    effectiveRate: effectiveDepositRateDecimal({
      capitalizationAvailable: row.capitalizationAvailable && row.includeCapitalizationInRate,
      capitalizationInterval: row.capitalizationInterval,
      terms: readDepositTerms(
        (row.extraConditions as Record<string, unknown> | null)?.terms ??
          (row.productType === "savings_account" ? { balanceBasis: "unknown" } : {})
      ),
      interestPaymentFrequency: row.interestPaymentFrequency,
      nominalRate: rateBand.nominalRate,
      termDays
    })
  };
}

function requirePublishedDate(value: Date | null, field: string): Date {
  if (value === null) {
    throw new InternalServerErrorException(`Published catalog field "${field}" is missing.`);
  }

  return value;
}

function requirePublishedString(value: string | null, field: string): string {
  if (value === null) {
    throw new InternalServerErrorException(`Published catalog field "${field}" is missing.`);
  }

  return value;
}

function objectValue(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function optionalText(value: unknown, maximum = 3_000): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim().slice(0, maximum)
    : null;
}

const presentationIcons = new Set([
  "bank",
  "calendar",
  "cashOut",
  "check",
  "info",
  "refresh",
  "star",
  "wallet",
  "warning"
]);
const presentationFeatureKeys = new Set([
  "auto_renewal",
  "capitalization",
  "interest_payment",
  "minimum_amount",
  "partial_withdrawal",
  "replenishment"
]);
const presentationMetricKeys = new Set(["income", "rate", "term"]);

function color(value: unknown, fallback = "#dfe8df"): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function presentation(
  value: unknown,
  defaultCategory: "Счёт" | "Вклад"
): DepositOfferEditorialDetails["presentation"] {
  const source = objectValue(value);
  const features = Array.isArray(source.features) ? source.features : [];
  const metrics = Array.isArray(source.metrics) ? source.metrics : [];
  const parsedFeatures = features.slice(0, 6).flatMap((item) => {
    const feature = objectValue(item);
    const key = typeof feature.key === "string" ? feature.key : "";
    const icon = typeof feature.icon === "string" ? feature.icon : "";
    const label = optionalText(feature.label, 80);
    return presentationFeatureKeys.has(key) && presentationIcons.has(icon) && label !== null
      ? [
          {
            borderColor: color(feature.borderColor),
            icon: icon as DepositOfferEditorialDetails["presentation"]["features"][number]["icon"],
            key: key as DepositOfferEditorialDetails["presentation"]["features"][number]["key"],
            label
          }
        ]
      : [];
  });
  const parsedMetrics = metrics.slice(0, 3).flatMap((item) => {
    const metric = objectValue(item);
    const key = typeof metric.key === "string" ? metric.key : "";
    const label = optionalText(metric.label, 80);
    return presentationMetricKeys.has(key) && label !== null
      ? [
          {
            borderColor: color(metric.borderColor),
            key: key as DepositOfferEditorialDetails["presentation"]["metrics"][number]["key"],
            label
          }
        ]
      : [];
  });
  return {
    categoryLabel: optionalText(source.categoryLabel, 60) ?? defaultCategory,
    conditionBorderColor: color(source.conditionBorderColor, "#f1dfbd"),
    conditionIcon: presentationIcons.has(String(source.conditionIcon))
      ? (source.conditionIcon as DepositOfferEditorialDetails["presentation"]["conditionIcon"])
      : "warning",
    conditionLabel:
      optionalText(source.conditionLabel, 120) ?? "Дополнительные условия не требуются",
    features:
      parsedFeatures.length > 0
        ? parsedFeatures
        : [
            {
              borderColor: "#dfe8df",
              icon: "calendar",
              key: "interest_payment",
              label: "Выплата процентов"
            },
            { borderColor: "#dfe8df", icon: "refresh", key: "replenishment", label: "Пополнение" },
            {
              borderColor: "#dfe8df",
              icon: "cashOut",
              key: "partial_withdrawal",
              label: "Частичное снятие"
            },
            {
              borderColor: "#dfe8df",
              icon: "bank",
              key: "minimum_amount",
              label: "Минимальная сумма"
            }
          ],
    metrics:
      parsedMetrics.length > 0
        ? parsedMetrics
        : [
            { borderColor: "#cce7d0", key: "rate", label: "Ставка" },
            { borderColor: "#dfe8df", key: "term", label: "Срок" },
            { borderColor: "#dfe8df", key: "income", label: "Доход" }
          ]
  };
}

function publishedReviewAverageRating(): SQL<string | null> {
  return sql<string | null>`(
    select round(avg(review.rating), 2)::text
    from catalog.bank_review review
    join identity.customer_account customer on customer.id = review.customer_id
    where review.bank_id = "catalog"."bank"."id"
      and review.status = 'published'
      and review.archived_at is null
      and customer.status = 'active'
      and customer.archived_at is null
  )`;
}

function editorialDetails(
  value: unknown,
  productType: string = "deposit"
): DepositOfferEditorialDetails {
  const source = objectValue(value);
  const opening = objectValue(source.opening);
  const conditions = Array.isArray(source.conditions) ? source.conditions : [];
  const nuances = Array.isArray(source.nuances) ? source.nuances : [];
  const branchMinAmountValue = opening.branchMinAmount;
  const atmMinAmount = optionalText(opening.atmMinAmount);
  const audiences = objectValue(source.audiences);

  return {
    audiences: {
      pension: audiences.pension === true,
      premium: audiences.premium === true,
      salary: audiences.salary === true
    },
    showEffectiveRate: source.showEffectiveRate !== false,
    autoRenewalNote: optionalText(source.autoRenewalNote),
    conditions: conditions.slice(0, 50).flatMap((item) => {
      const condition = objectValue(item);
      const title = optionalText(condition.title, 180);
      const description = optionalText(condition.description);
      const buttonLabel = optionalText(condition.buttonLabel ?? condition.actionLabel, 180);
      const rawUrl = optionalText(condition.buttonUrl ?? condition.actionUrl, 8000);
      const buttonUrl = rawUrl ? productActionUrl(rawUrl) : null;

      return title === null || description === null
        ? []
        : [
            {
              affectsRate: condition.affectsRate !== false,
              description,
              required: condition.required !== false,
              title,
              ...(buttonLabel && buttonUrl
                ? { buttonLabel, buttonUrl, actionLabel: buttonLabel, actionUrl: buttonUrl }
                : {})
            }
          ];
    }),
    earlyTerminationNote: optionalText(source.earlyTerminationNote),
    eligibilityNote: optionalText(source.eligibilityNote),
    interestNote: optionalText(source.interestNote),
    nuances: nuances
      .slice(0, 24)
      .flatMap((item) => (optionalText(item, 600) === null ? [] : [optionalText(item, 600)!])),
    opening: {
      branchMinAmount:
        typeof branchMinAmountValue === "string" && /^\d+(?:\.\d{1,2})?$/.test(branchMinAmountValue)
          ? branchMinAmountValue
          : null,
      ...(atmMinAmount && /^\d+(?:\.\d{1,2})?$/.test(atmMinAmount) ? { atmMinAmount } : {}),
      channels: Array.isArray(opening.channels)
        ? opening.channels
            .slice(0, 8)
            .flatMap((item) => (optionalText(item, 80) === null ? [] : [optionalText(item, 80)!]))
        : [],
      note: optionalText(opening.note, 600)
    },
    partialWithdrawalNote: optionalText(source.partialWithdrawalNote),
    presentation: presentation(
      source.presentation,
      productType === "savings_account" ? "Счёт" : "Вклад"
    ),
    replenishmentNote: optionalText(source.replenishmentNote),
    schemaVersion: source.schemaVersion === 2 ? 2 : 1
  };
}

@Injectable()
export class CatalogService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async listBanks(query: BankListQuery): Promise<CursorPage<PublicBankDirectoryItem>> {
    const cursor = decodePublicCursor(query.cursor);
    const conditions: SQL[] = [eq(banks.status, "active"), isNull(banks.archivedAt)];

    if (cursor !== undefined) {
      conditions.push(gt(banks.publicId, cursor));
    }

    if (query.query !== undefined) {
      const rawQuery = query.query.trim();
      const q = `%${rawQuery}%`;
      const matchingSlugs = findMatchingBankSlugs(rawQuery);
      const searchFilters = [
        ilike(banks.name, q),
        ilike(banks.shortName, q),
        ilike(banks.legalName, q),
        ilike(banks.slug, q)
      ];
      if (matchingSlugs.length > 0) {
        searchFilters.push(inArray(banks.slug, matchingSlugs));
      }
      conditions.push(or(...searchFilters)!);
    }

    const rows = await this.connection.database
      .select({
        description: banks.description,
        hasActiveDeposits: sql<boolean>`exists (
          select 1
          from catalog.deposit_product product
          join catalog.deposit_offer offer
            on offer.deposit_product_id = product.id
          join catalog.deposit_offer_version version
            on version.id = offer.current_published_version_id
          where product.bank_id = "catalog"."bank"."id"
            and product.status = 'active'
            and product.archived_at is null
            and offer.status = 'active'
            and offer.archived_at is null
            and version.publication_status = 'published'
            and version.valid_to is null
        )`,
        isDepositInsuranceMember: banks.isDepositInsuranceMember,
        legalName: banks.legalName,
        logoUrl: banks.logoUrl,
        name: banks.name,
        publicId: banks.publicId,
        productCount: sql<number>`(
          select count(distinct product.id)::int
          from catalog.deposit_product product
          join catalog.deposit_offer offer
            on offer.deposit_product_id = product.id
          join catalog.deposit_offer_version version
            on version.id = offer.current_published_version_id
          where product.bank_id = "catalog"."bank"."id"
            and product.status = 'active'
            and product.archived_at is null
            and offer.status = 'active'
            and offer.archived_at is null
            and version.publication_status = 'published'
            and version.valid_to is null
        )`,
        rating: publishedReviewAverageRating(),
        reviewAverageRating: publishedReviewAverageRating(),
        reviewCount: sql<number>`(
          select count(*)::int
          from catalog.bank_review review
          join identity.customer_account customer on customer.id = review.customer_id
          where review.bank_id = "catalog"."bank"."id"
            and review.status = 'published'
            and review.archived_at is null
            and customer.status = 'active'
            and customer.archived_at is null
        )`,
        shortName: banks.shortName,
        slug: banks.slug,
        websiteUrl: banks.websiteUrl
      })
      .from(banks)
      .where(and(...conditions))
      .orderBy(asc(banks.publicId))
      .limit(query.limit + 1);

    const hasNextPage = rows.length > query.limit;
    const items = rows.slice(0, query.limit);
    const lastItem = items.at(-1);

    return {
      items,
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && lastItem !== undefined ? encodePublicCursor(lastItem.publicId) : null
      }
    };
  }

  async getBank(bankSlug: string): Promise<PublicBankDetails | undefined> {
    const rows = await this.connection.database
      .select({
        description: banks.description,
        hasActiveDeposits: sql<boolean>`exists (
          select 1
          from catalog.deposit_product product
          join catalog.deposit_offer offer
            on offer.deposit_product_id = product.id
          where product.bank_id = "catalog"."bank"."id"
            and product.status = 'active'
            and product.archived_at is null
            and offer.status = 'active'
            and offer.archived_at is null
            and offer.current_published_version_id is not null
        )`,
        isDepositInsuranceMember: banks.isDepositInsuranceMember,
        legalName: banks.legalName,
        logoUrl: banks.logoUrl,
        name: banks.name,
        publicId: banks.publicId,
        rating: publishedReviewAverageRating(),
        shortName: banks.shortName,
        slug: banks.slug,
        websiteUrl: banks.websiteUrl
      })
      .from(banks)
      .where(and(eq(banks.slug, bankSlug), eq(banks.status, "active"), isNull(banks.archivedAt)))
      .limit(1);

    return rows[0];
  }

  private async listByCalculatedIncome(
    query: PublicDepositListQuery
  ): Promise<CursorPage<PublicDepositOfferListItem>> {
    // Period schedules and per-row capitalization use the same engine as the CRM
    // and calculator. Sort before slicing so every page has the correct order.
    const cursor = decodeCatalogSortCursor(query.cursor, "deposits", query.sort);
    const withoutCursor = { ...query };
    delete withoutCursor.cursor;
    const rows = await this.selectOfferRows(withoutCursor, []);
    const rates = await this.loadRates(
      rows.map((r) => r.versionId),
      query
    );
    const entries = rows
      .map((row) => {
        const item = this.toListItem(row, rates.get(row.versionId.toString()) ?? [], query);
        const values = item.offer.editorValues;
        let income = Math.max(0, Number(row.sortValue));
        if (values) {
          const r = matchingEditorRows(
            values,
            Number(query.amount ?? 500000),
            item.offer.editorTermDays,
            item.offer.editorChannel
          )
            .filter((r) => item.offer.editorRateIds?.includes(r.id))
            .sort((a, b) => (headlineRate(b) ?? -1) - (headlineRate(a) ?? -1))[0];
          const days =
            item.offer.editorTermDays ??
            (values.productType === "deposit" && r?.termMode === "exact"
              ? r.termFromDays
              : (r?.calculationDays ?? r?.termFromDays)) ??
            30;
          const value = r
            ? editorCalculation(
                values,
                r,
                days,
                currentOpeningDate(),
                Number(query.amount ?? 500000)
              ).value
            : null;
          income = value === null ? 0 : Math.round((Number(query.amount ?? 500000) * value) / 100);
        }
        return { item, income };
      })
      .sort((a, b) => b.income - a.income || a.item.publicId.localeCompare(b.item.publicId));
    const after = cursor
      ? entries.filter(
          (e) =>
            e.income < Number(cursor.value) ||
            (e.income === Number(cursor.value) && e.item.publicId > cursor.publicId)
        )
      : entries;
    const page = after.slice(0, query.limit),
      last = page.at(-1);
    const hasNextPage = after.length > query.limit;
    return {
      items: page.map((e) => e.item),
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && last
            ? encodeCatalogSortCursor(
                "deposits",
                query.sort,
                String(last.income),
                last.item.publicId
              )
            : null
      }
    };
  }

  async listDepositOffers(
    query: PublicDepositListQuery
  ): Promise<CursorPage<PublicDepositOfferListItem>> {
    if (query.sort === "income_desc") return this.listByCalculatedIncome(query);
    const rows = await this.selectOfferRows(query, [], query.limit + 1);
    const hasNextPage = rows.length > query.limit;
    const pageRows = rows.slice(0, query.limit);
    const rates = await this.loadRates(
      pageRows.map(({ versionId }) => versionId),
      query
    );
    const items = pageRows.map((row) =>
      this.toListItem(row, rates.get(row.versionId.toString()) ?? [], query)
    );
    const lastRow = pageRows.at(-1);

    return {
      items,
      pageInfo: {
        hasNextPage,
        nextCursor:
          hasNextPage && lastRow !== undefined
            ? encodeCatalogSortCursor(
                "deposits",
                query.sort,
                String(lastRow.sortValue),
                lastRow.offerPublicId
              )
            : null
      }
    };
  }

  async listDepositCurrencies(): Promise<string[]> {
    const availableRate = this.connection.database
      .select({ id: interestRateBands.id })
      .from(interestRateBands)
      .where(
        and(
          eq(interestRateBands.offerVersionId, depositOfferVersions.id),
          eq(interestRateBands.currencyCode, depositOfferVersions.currencyCode)
        )
      );
    const rows = await this.connection.database
      .selectDistinct({ currencyCode: depositOfferVersions.currencyCode })
      .from(depositOffers)
      .innerJoin(
        depositOfferVersions,
        eq(depositOfferVersions.id, depositOffers.currentPublishedVersionId)
      )
      .innerJoin(depositProducts, eq(depositProducts.id, depositOffers.depositProductId))
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .where(
        and(
          eq(banks.status, "active"),
          isNull(banks.archivedAt),
          eq(depositProducts.status, "active"),
          isNull(depositProducts.archivedAt),
          eq(depositOffers.status, "active"),
          isNull(depositOffers.archivedAt),
          eq(depositOfferVersions.publicationStatus, "published"),
          isNull(depositOfferVersions.validTo),
          exists(availableRate)
        )
      )
      .orderBy(asc(depositOfferVersions.currencyCode));

    return rows.map(({ currencyCode }) => currencyCode);
  }

  async getDepositOffer(publicId: string): Promise<PublicDepositOfferDetails | undefined> {
    const rows = await this.selectOfferRows(
      { limit: 1, sort: "rate_desc" },
      [eq(depositOffers.publicId, publicId)],
      1
    );
    const row = rows[0];

    if (row === undefined) {
      return undefined;
    }

    const [rates, rateHistory] = await Promise.all([
      this.loadRates([row.versionId], { limit: 1, sort: "rate_desc" }),
      this.loadRateHistory(row.offerId)
    ]);

    return this.toDetails(row, rates.get(row.versionId.toString()) ?? [], rateHistory);
  }

  async getDepositProduct(
    bankSlug: string,
    productSlug: string
  ): Promise<PublicDepositProductDetails | undefined> {
    const products = await this.connection.database
      .select({
        bankInsuranceMember: banks.isDepositInsuranceMember,
        bankLogoUrl: banks.logoUrl,
        bankName: banks.name,
        bankPublicId: banks.publicId,
        bankRating: publishedReviewAverageRating(),
        bankShortName: banks.shortName,
        bankSlug: banks.slug,
        description: depositProducts.description,
        name: depositProducts.name,
        productId: depositProducts.id,
        publicId: depositProducts.publicId,
        slug: depositProducts.slug,
        seoDescription: depositProducts.seoDescription
      })
      .from(depositProducts)
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .where(
        and(
          eq(banks.slug, bankSlug),
          eq(banks.status, "active"),
          isNull(banks.archivedAt),
          eq(depositProducts.slug, productSlug),
          eq(depositProducts.status, "active"),
          isNull(depositProducts.archivedAt)
        )
      )
      .limit(1);
    const product = products[0];

    if (product === undefined) {
      return undefined;
    }

    const offerRows = await this.selectOfferRows(
      { limit: 100, sort: "rate_desc" },
      [eq(depositProducts.id, product.productId)],
      100
    );
    const rates = await this.loadRates(
      offerRows.map(({ versionId }) => versionId),
      { limit: 100, sort: "rate_desc" }
    );

    return {
      bank: {
        hasActiveDeposits: offerRows.length > 0,
        isDepositInsuranceMember: product.bankInsuranceMember,
        logoUrl: product.bankLogoUrl,
        name: product.bankName,
        publicId: product.bankPublicId,
        rating: product.bankRating,
        shortName: product.bankShortName,
        slug: product.bankSlug
      },
      description: product.description,
      name: product.name,
      offers: offerRows.map((row) =>
        this.toDetails(row, rates.get(row.versionId.toString()) ?? [])
      ),
      publicId: product.publicId,
      slug: product.slug,
      seoDescription: product.seoDescription
    };
  }

  private editorBandCondition(query: PublicDepositListQuery, bandId: SQL): SQL {
    const values = sql`${depositOfferVersions.extraConditions}->'editorValues'`;
    const channel = sql`case when editor_row->>'channelEnabled' = 'false' then 'any' else coalesce(editor_row->>'openingChannel', 'any') end`;
    const productChannel = sql`${values}->>'openingChannel'`;
    const effectiveChannel = sql`case when ${channel} = 'any' then ${productChannel} else ${channel} end`;
    const requested = query.openingChannel;
    const channelFilter = requested === "online" || requested === "branch" || requested === "atm";
    const actualChannel = channelFilter ? sql`${requested}` : effectiveChannel;
    const minimum = sql`case ${actualChannel}
      when 'online' then (${values}->>'minAmountOnline')::numeric
      when 'branch' then (${values}->>'minAmountBranch')::numeric
      when 'atm' then coalesce((${values}->>'minAmountAtm')::numeric, (editor_row->>'amountFrom')::numeric)
      else least((${values}->>'minAmountOnline')::numeric, (${values}->>'minAmountBranch')::numeric) end`;
    return sql`((${values} is null ${query.accrualBalance ? sql`and ${depositOfferVersions.extraConditions}->'terms'->>'balanceBasis' = ${query.accrualBalance}` : sql``}) or exists (
      select 1 from jsonb_array_elements(${values}->'rates') editor_row
      where editor_row->>'id' = ${bandId}
        and (${channel} = 'any' or ${productChannel} = 'any' or ${channel} = ${productChannel})
        ${channelFilter ? sql`and (${effectiveChannel} = ${requested} ${requested === "atm" ? sql`` : sql`or ${effectiveChannel} = 'any'`})` : sql``}
        ${query.amount !== undefined ? sql`and ${query.amount}::numeric >= ${minimum}` : sql``}
        ${query.accrualBalance ? sql`and coalesce(editor_row->'accrualRules'->>'balance', ${values}->'accrualRules'->>'balance', 'daily') = ${query.accrualBalance}` : sql``}
        ${
          query.interestPaymentFrequency === "monthly"
            ? sql`and coalesce(editor_row->'interestPayment'->>'frequency', ${values}->'interestPayment'->>'frequency') in ('monthly', 'calendar_monthly')`
            : query.interestPaymentFrequency
              ? sql`and coalesce(editor_row->'interestPayment'->>'frequency', ${values}->'interestPayment'->>'frequency') = ${query.interestPaymentFrequency}`
              : sql``
        }
    ))`;
  }

  private buildRateConditions(query: PublicDepositListQuery, correlateToVersion: boolean): SQL[] {
    const conditions: SQL[] = [];

    if (correlateToVersion) {
      conditions.push(eq(interestRateBands.offerVersionId, depositOfferVersions.id));
    }

    if (query.currency !== undefined) {
      conditions.push(eq(interestRateBands.currencyCode, query.currency));
    }

    if (query.amount !== undefined) {
      conditions.push(lte(interestRateBands.amountFrom, query.amount));
      conditions.push(
        or(isNull(interestRateBands.amountTo), gte(interestRateBands.amountTo, query.amount))!
      );
    }

    if (query.termDays !== undefined) {
      conditions.push(
        or(
          ...query.termDays.map((termDays) => {
            const termRange = depositTermDayRange(termDays);
            return and(
              lte(interestRateBands.termFromDays, termRange.toDays),
              gte(interestRateBands.termToDays, termRange.fromDays)
            )!;
          })
        )!
      );
    } else {
      if (query.termFromDays !== undefined) {
        const termFromRange = depositTermDayRange(query.termFromDays);
        conditions.push(gte(interestRateBands.termToDays, termFromRange.fromDays));
      }
      if (query.termToDays !== undefined) {
        const termToRange = depositTermDayRange(query.termToDays);
        conditions.push(lte(interestRateBands.termFromDays, termToRange.toDays));
      }
    }

    if (query.rateFrom !== undefined) {
      conditions.push(gte(interestRateBands.nominalRate, query.rateFrom));
    }
    if (query.rateTo !== undefined) {
      conditions.push(lte(interestRateBands.nominalRate, query.rateTo));
    }

    conditions.push(this.editorBandCondition(query, sql`${interestRateBands.conditionGroup}`));
    return conditions;
  }

  private matchedRateExpression(query: PublicDepositListQuery, income = false): SQL<string> {
    const conditions: SQL[] = [
      sql`rate.offer_version_id = ${depositOfferVersions.id}`,
      this.editorBandCondition(query, sql`rate.condition_group`)
    ];

    if (query.currency !== undefined) {
      conditions.push(sql`rate.currency_code = ${query.currency}`);
    }
    if (query.amount !== undefined) {
      conditions.push(sql`rate.amount_from <= ${query.amount}`);
      conditions.push(sql`(rate.amount_to is null or rate.amount_to >= ${query.amount})`);
    }
    if (query.termDays !== undefined) {
      const termConditions = query.termDays.map((termDays) => {
        const termRange = depositTermDayRange(termDays);
        return sql`(rate.term_from_days <= ${termRange.toDays} and rate.term_to_days >= ${termRange.fromDays})`;
      });
      conditions.push(sql`(${sql.join(termConditions, sql` or `)})`);
    } else {
      if (query.termFromDays !== undefined) {
        const termFromRange = depositTermDayRange(query.termFromDays);
        conditions.push(sql`rate.term_to_days >= ${termFromRange.fromDays}`);
      }
      if (query.termToDays !== undefined) {
        const termToRange = depositTermDayRange(query.termToDays);
        conditions.push(sql`rate.term_from_days <= ${termToRange.toDays}`);
      }
    }
    if (query.rateFrom !== undefined) {
      conditions.push(sql`rate.nominal_rate >= ${query.rateFrom}`);
    }
    if (query.rateTo !== undefined) {
      conditions.push(sql`rate.nominal_rate <= ${query.rateTo}`);
    }

    const selectedTerm = query.termDays?.length
      ? sql`coalesce(${sql.join(
          query.termDays.map((days) => {
            const range = depositTermDayRange(days);
            return sql`case when rate.term_from_days <= ${range.toDays} and rate.term_to_days >= ${range.fromDays}
        then least(rate.term_to_days, greatest(rate.term_from_days, ${days}::numeric)) end`;
          }),
          sql`, `
        )}, rate.term_from_days)`
      : sql`least(rate.term_to_days, greatest(rate.term_from_days, ${query.termFromDays ?? sql`case when ${depositProducts.productType} = 'savings_account' then 30 else 1 end`}::numeric))`;
    const interval = sql`coalesce(${depositOfferVersions.capitalizationInterval}::numeric,
      case ${depositOfferVersions.interestPaymentFrequency}
        when 'monthly' then 365.0/12 when 'quarterly' then 365.0/4 when 'annually' then 365.0 end)`;
    const yieldValue = sql`case when ${depositOfferVersions.capitalizationAvailable}
      and ${depositOfferVersions.includeCapitalizationInRate} and ${interval} is not null
      then power(1 + rate.nominal_rate / 100 * ${interval} / 365, floor(${selectedTerm} / ${interval}))
        * (1 + rate.nominal_rate / 100 * mod(${selectedTerm}, ${interval}) / 365) - 1
      else rate.nominal_rate / 100 * ${selectedTerm} / 365 end`;
    const terms = sql`${depositOfferVersions.extraConditions}->'terms'`;
    const capitalizes = sql`(${depositOfferVersions.capitalizationAvailable} and ${depositOfferVersions.includeCapitalizationInRate})`;
    // Keep income sorting consistent with the public calculator. Unknown income sorts last.
    const incomeYield = sql`case
      when coalesce(${terms}->>'rateModel', 'fixed') = 'indexed'
        or coalesce(${terms}->>'balanceBasis', case when ${depositProducts.productType} = 'savings_account' then 'unknown' else 'standard' end) not in ('standard', 'daily')
        or coalesce(${terms}->>'maximumInterestBalance', '') <> ''
        or coalesce(${terms}->>'calendarTerm', '') <> '' then null
      when ${terms}->>'rateModel' = 'stepped' then case when ${capitalizes}
        or (coalesce((${terms}->'periods'->-1->>'toDay')::numeric, 0) < ${selectedTerm} and coalesce(${terms}->>'followingRate', '') = '') then null
        else (select sum(greatest(0, least((p->>'toDay')::numeric, ${selectedTerm}) - (p->>'fromDay')::numeric + 1) * (p->>'rate')::numeric / 36500)
          from jsonb_array_elements(${terms}->'periods') p)
          + greatest(0, ${selectedTerm} - (${terms}->'periods'->-1->>'toDay')::numeric) * coalesce(nullif(${terms}->>'followingRate', '')::numeric, 0) / 36500 end
      else ${yieldValue} end`;
    const result = income
      ? sql`coalesce(round(${query.amount ?? sql`${depositOfferVersions.minAmount}`}::numeric * (${incomeYield}), 0), -1)`
      : sql`rate.nominal_rate`;
    return sql<string>`(
      select ${result}
      from catalog.interest_rate_band rate
      where ${and(...conditions)}
      order by rate.nominal_rate desc, rate.display_priority asc
      limit 1
    )`;
  }

  private async selectOfferRows(
    query: PublicDepositListQuery,
    extraConditions: SQL[],
    limit?: number
  ): Promise<OfferRow[]> {
    const cursor = decodeCatalogSortCursor(query.cursor, "deposits", query.sort);
    const matchedRate = this.matchedRateExpression(query);
    const sortExpression =
      query.sort === "amount_asc"
        ? sql<string>`${depositOfferVersions.minAmount}`
        : query.sort === "term_asc"
          ? sql<string>`${depositOfferVersions.minTermDays}`
          : query.sort === "income_desc"
            ? this.matchedRateExpression(query, true)
            : matchedRate;
    const descending = query.sort === "rate_desc" || query.sort === "income_desc";
    const rateMatch = this.connection.database
      .select({ id: interestRateBands.id })
      .from(interestRateBands)
      .where(and(...this.buildRateConditions(query, true)));
    const conditions: SQL[] = [
      eq(banks.status, "active"),
      isNull(banks.archivedAt),
      eq(depositProducts.status, "active"),
      isNull(depositProducts.archivedAt),
      eq(depositOffers.status, "active"),
      isNull(depositOffers.archivedAt),
      eq(depositOfferVersions.publicationStatus, "published"),
      isNull(depositOfferVersions.validTo),
      exists(rateMatch),
      ...extraConditions
    ];

    if (cursor !== undefined) {
      conditions.push(
        afterSortCursor(sortExpression, sql`${depositOffers.publicId}`, cursor, descending)
      );
    }

    if (query.currency !== undefined) {
      conditions.push(eq(depositOfferVersions.currencyCode, query.currency));
    }

    if (query.bankSlugs !== undefined) {
      conditions.push(inArray(banks.slug, query.bankSlugs));
    }

    if (query.productType !== undefined) {
      conditions.push(eq(depositProducts.productType, query.productType));
    }

    if (query.insuredOnly === true) {
      conditions.push(eq(banks.isDepositInsuranceMember, true));
    }
    if (query.nonResident === true) {
      conditions.push(eq(depositOfferVersions.residentOnly, false));
    }

    if (query.openingChannel !== undefined) {
      if (query.openingChannel === "online") {
        conditions.push(inArray(depositOfferVersions.openingChannel, ["online", "mobile", "any"]));
      } else if (query.openingChannel === "branch") {
        conditions.push(inArray(depositOfferVersions.openingChannel, ["branch", "any"]));
      } else if (query.openingChannel === "atm") {
        conditions.push(or(
          eq(depositOfferVersions.openingChannel, "atm"),
          and(
            eq(depositOfferVersions.openingChannel, "any"),
            sql`${depositOfferVersions.extraConditions}->'opening'->'channels' ? 'atm'`
          )
        )!);
      } else {
        conditions.push(eq(depositOfferVersions.openingChannel, query.openingChannel));
      }
    }

    if (query.capitalization !== undefined) {
      conditions.push(eq(depositOfferVersions.capitalizationAvailable, query.capitalization));
    }

    if (query.autoRenewal !== undefined) {
      conditions.push(eq(depositOfferVersions.autoRenewalAvailable, query.autoRenewal));
    }

    if (query.interestPaymentFrequency !== undefined) {
      conditions.push(
        sql`(${depositOfferVersions.extraConditions}->'editorValues' is not null or ${depositOfferVersions.interestPaymentFrequency} = ${query.interestPaymentFrequency})`
      );
    }

    if (query.earlyTerminationRule !== undefined) {
      conditions.push(eq(depositOfferVersions.earlyTerminationRule, query.earlyTerminationRule));
    }

    if (query.replenishment !== undefined) {
      conditions.push(eq(depositOfferVersions.replenishmentAvailable, query.replenishment));
    }

    if (query.partialWithdrawal !== undefined) {
      conditions.push(eq(depositOfferVersions.partialWithdrawalAvailable, query.partialWithdrawal));
    }

    if (query.withoutSubscription === true) {
      conditions.push(
        sql`(${depositOfferVersions.extraConditions}->'terms'->>'requiresSubscription') IS NULL OR (${depositOfferVersions.extraConditions}->'terms'->>'requiresSubscription') != 'true'`
      );
    }
    if (query.withoutSpending === true) {
      conditions.push(
        sql`(${depositOfferVersions.extraConditions}->'terms'->>'requiresSpending') IS NULL OR (${depositOfferVersions.extraConditions}->'terms'->>'requiresSpending') != 'true'`
      );
    }
    if (query.withoutNewMoney === true) {
      conditions.push(
        sql`(${depositOfferVersions.extraConditions}->'terms'->>'requiresNewMoney') IS NULL OR (${depositOfferVersions.extraConditions}->'terms'->>'requiresNewMoney') != 'true'`
      );
    }
    if (query.withoutNewCustomer === true) {
      conditions.push(
        sql`(${depositOfferVersions.extraConditions}->'terms'->>'requiresNewCustomer') IS NULL OR (${depositOfferVersions.extraConditions}->'terms'->>'requiresNewCustomer') != 'true'`
      );
    }

    const lastVerifiedAt =
      sql`greatest(${depositOfferVersions.sourceCheckedAt}, ${depositOfferVersionVerifications.verifiedAt})`;
    const selection = this.connection.database
      .select({
        allRegions: depositOfferVersions.allRegions,
        autoRenewalAvailable: depositOfferVersions.autoRenewalAvailable,
        bankInsuranceMember: banks.isDepositInsuranceMember,
        bankLogoUrl: banks.logoUrl,
        bankName: banks.name,
        bankRating: publishedReviewAverageRating(),
        bankSlug: banks.slug,
        capitalizationAvailable: depositOfferVersions.capitalizationAvailable,
        currencyCode: depositOfferVersions.currencyCode,
        earlyTerminationRate: depositOfferVersions.earlyTerminationRate,
        earlyTerminationRule: depositOfferVersions.earlyTerminationRule,
        extraConditions: depositOfferVersions.extraConditions,
        premium: depositOfferVersions.premium,
        premiumOnly: depositOfferVersions.premiumOnly,
        showEffectiveRate: depositOfferVersions.showEffectiveRate,
        minAmountOffline: depositOfferVersions.minAmountOffline,
        earlyTerminationText: depositOfferVersions.earlyTerminationText,
        replenishmentConditionText: depositOfferVersions.replenishmentConditionText,
        partialWithdrawalConditionText: depositOfferVersions.partialWithdrawalConditionText,
        capitalizationConditionText: depositOfferVersions.capitalizationConditionText,
        autoRenewalConditionText: depositOfferVersions.autoRenewalConditionText,
        replenishmentHasAddl: depositOfferVersions.replenishmentHasAddl,
        partialWithdrawalHasAddl: depositOfferVersions.partialWithdrawalHasAddl,
        capitalizationHasAddl: depositOfferVersions.capitalizationHasAddl,
        autoRenewalHasAddl: depositOfferVersions.autoRenewalHasAddl,
        capitalizationInterval: depositOfferVersions.capitalizationInterval,
        includeCapitalizationInRate: depositOfferVersions.includeCapitalizationInRate,
        salaryClientsAllowed: depositOfferVersions.salaryClientsAllowed,
        pensionersAllowed: depositOfferVersions.pensionersAllowed,
        interestPaymentFrequency: depositOfferVersions.interestPaymentFrequency,
        maxAmount: depositOfferVersions.maxAmount,
        maxTermDays: depositOfferVersions.maxTermDays,
        minAmount: depositOfferVersions.minAmount,
        minTermDays: depositOfferVersions.minTermDays,
        offerId: depositOffers.id,
        offerPublicId: depositOffers.publicId,
        offerSlug: depositOffers.slug,
        openingChannel: depositOfferVersions.openingChannel,
        partialWithdrawalAvailable: depositOfferVersions.partialWithdrawalAvailable,
        productDescription: depositProducts.description,
        productName: depositProducts.name,
        productSeoDescription: depositProducts.seoDescription,
        productSeoTitle: depositProducts.seoTitle,
        productSlug: depositProducts.slug,
        productType: depositProducts.productType,
        replenishmentAvailable: depositOfferVersions.replenishmentAvailable,
        residentOnly: depositOfferVersions.residentOnly,
        sourceCheckedAt: lastVerifiedAt.mapWith(depositOfferVersions.sourceCheckedAt),
        sourceNeedsReview: sql<boolean>`${lastVerifiedAt} < statement_timestamp() - interval '30 days'`,
        sourceUrl: depositOfferVersions.sourceUrl,
        productLinks: depositOfferVersions.productLinks,
        specialConditions: depositOfferVersions.specialConditions,
        sortValue: sortExpression,
        validFrom: depositOfferVersions.validFrom,
        versionId: depositOfferVersions.id
      })
      .from(depositOffers)
      .innerJoin(
        depositOfferVersions,
        eq(depositOfferVersions.id, depositOffers.currentPublishedVersionId)
      )
      .leftJoin(
        depositOfferVersionVerifications,
        eq(depositOfferVersionVerifications.offerVersionId, depositOfferVersions.id)
      )
      .innerJoin(depositProducts, eq(depositProducts.id, depositOffers.depositProductId))
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .where(and(...conditions))
      .orderBy(
        descending ? desc(sortExpression) : asc(sortExpression),
        asc(depositOffers.publicId)
      );
    return limit === undefined ? selection : selection.limit(limit);
  }

  private async loadRates(
    versionIds: bigint[],
    query: PublicDepositListQuery
  ): Promise<Map<string, PublicRateBand[]>> {
    if (versionIds.length === 0) {
      return new Map();
    }

    const conditions = [
      inArray(interestRateBands.offerVersionId, versionIds),
      ...this.buildRateConditions(query, false)
    ];
    const rows: RateRow[] = await this.connection.database
      .select({
        amountFrom: interestRateBands.amountFrom,
        amountTo: interestRateBands.amountTo,
        conditionGroup: interestRateBands.conditionGroup,
        effectiveRate: interestRateBands.effectiveRate,
        nominalRate: interestRateBands.nominalRate,
        offerVersionId: interestRateBands.offerVersionId,
        rateKind: interestRateBands.rateKind,
        termFromDays: interestRateBands.termFromDays,
        termToDays: interestRateBands.termToDays
      })
      .from(interestRateBands)
      .innerJoin(
        depositOfferVersions,
        eq(depositOfferVersions.id, interestRateBands.offerVersionId)
      )
      .where(and(...conditions))
      .orderBy(
        asc(interestRateBands.offerVersionId),
        desc(interestRateBands.nominalRate),
        asc(interestRateBands.displayPriority)
      );
    const result = new Map<string, PublicRateBand[]>();

    for (const row of rows) {
      const key = row.offerVersionId.toString();
      const rateBands = result.get(key) ?? [];

      rateBands.push({
        amountFrom: row.amountFrom,
        amountTo: row.amountTo,
        conditionGroup: row.conditionGroup,
        effectiveRate: row.effectiveRate,
        nominalRate: row.nominalRate,
        rateKind: row.rateKind,
        termFromDays: row.termFromDays,
        termToDays: row.termToDays
      });
      result.set(key, rateBands);
    }

    return result;
  }

  private toListItem(
    row: OfferRow,
    rateBands: PublicRateBand[],
    query?: PublicDepositListQuery
  ): PublicDepositOfferListItem {
    const rawEditorValues = objectValue(row.extraConditions).editorValues as
      ProductEditorValues | undefined;
    const editorValues =
      rawEditorValues?.schemaVersion === 1
        ? normalizeProductEditorValues(rawEditorValues)
        : undefined;
    const sections = rateSectionTitles(editorValues?.rates ?? []);
    rateBands = rateBands.map((band) => {
      const rate = editorValues?.rates.find((r) => r.id === band.conditionGroup);
      return rate
        ? {
            ...band,
            ...(sections.get(rate.id) ? { sectionTitle: sections.get(rate.id)! } : {}),
            accrualRules: rateAccrualRules(editorValues!, rate),
            interestPayment: {
              frequency: rateInterestPayment(editorValues!, rate).frequency,
              frequencyDescription: rateInterestPayment(editorValues!, rate).frequencyDescription
            },
            variantName:
              rate.variantName || rate.customTitle || rate.titles[rate.rateKind] || "Базовая",
            conditions: (rate.conditions ?? []).map((c) => ({
              ...c,
              required: true,
              affectsRate: true
            }))
          }
        : band;
    });
    const sourceRate = rateBands[0];
    const details = editorialDetails(row.extraConditions, row.productType);

    if (sourceRate === undefined) {
      throw new InternalServerErrorException(
        "Published offer has no rate matching its catalog query."
      );
    }

    const selectedTermDays = query?.termDays?.find((termDays) => {
      const termRange = depositTermDayRange(termDays);
      return (
        sourceRate.termFromDays <= termRange.toDays && sourceRate.termToDays >= termRange.fromDays
      );
    });
    const matchedTermDays = Math.min(
      sourceRate.termToDays,
      Math.max(
        sourceRate.termFromDays,
        selectedTermDays ??
          query?.termFromDays ??
          (row.productType === "savings_account" ? 30 : sourceRate.termFromDays)
      )
    );
    const editorRow = editorValues?.rates.find((r) => r.id === sourceRate.conditionGroup);
    const editorDays =
      editorRow && editorValues
        ? query?.termDays || query?.termFromDays
          ? matchedTermDays
          : ((editorValues.productType === "deposit" && editorRow.termMode === "exact"
              ? editorRow.termFromDays
              : (editorRow.calculationDays ?? editorRow.termFromDays)) ?? 30)
        : matchedTermDays;
    const editorResult =
      editorValues && editorRow
        ? editorCalculation(
            editorValues,
            editorRow,
            editorDays,
            currentOpeningDate(),
            Number(query?.amount ?? 500000)
          )
        : null;
    const yieldValue = editorResult?.value ?? null;
    const matchedRate = editorRow
      ? { ...sourceRate, effectiveRate: yieldValue === null ? null : yieldValue.toFixed(4) }
      : resolveEffectiveRate(row, sourceRate, matchedTermDays);

    return {
      bank: {
        isDepositInsuranceMember: row.bankInsuranceMember,
        logoUrl: row.bankLogoUrl,
        name: row.bankName,
        rating: row.bankRating,
        slug: row.bankSlug
      },
      offer: {
        ...(editorValues
          ? {
              editorValues,
              editorRateIds: rateBands.map((b) => b.conditionGroup ?? ""),
              matchedRateId: sourceRate.conditionGroup ?? "",
              termReturnPercent: yieldValue === null ? null : yieldValue.toFixed(4),
              editorChannel:
                query?.openingChannel === "branch" ||
                query?.openingChannel === "online" ||
                query?.openingChannel === "atm"
                  ? query.openingChannel
                  : ("any" as const),
              ...(query?.termDays || query?.termFromDays ? { editorTermDays: matchedTermDays } : {})
            }
          : {}),
        audiences: {
          pension: row.pensionersAllowed ?? details.audiences.pension,
          premium: row.premium ?? details.audiences.premium,
          salary: row.salaryClientsAllowed ?? details.audiences.salary
        },
        showEffectiveRate: row.showEffectiveRate ?? details.showEffectiveRate,
        residentOnly: row.residentOnly,
        terms: readDepositTerms(
          editorValues && editorRow
            ? {
                ...objectValue(objectValue(row.extraConditions).terms),
                balanceBasis:
                  rateAccrualRules(editorValues, editorRow).balance === "principal"
                    ? "standard"
                    : rateAccrualRules(editorValues, editorRow).balance
              }
            : ((row.extraConditions as Record<string, unknown> | null)?.terms ??
                (row.productType === "savings_account" ? { balanceBasis: "unknown" } : {}))
        ),
        productLinks: Array.isArray(row.productLinks)
          ? (row.productLinks as { label: string; url: string; isPrimary?: boolean }[])
          : [],
        autoRenewalAvailable: row.autoRenewalAvailable,
        branchMinAmount: row.minAmountOffline ?? details.opening.branchMinAmount,
        ...(details.opening.atmMinAmount ? { atmMinAmount: details.opening.atmMinAmount } : {}),
        capitalizationAvailable: row.capitalizationAvailable,
        checkedAt: requirePublishedDate(row.sourceCheckedAt, "source_checked_at").toISOString(),
        conditionTitle: editorValues
          ? (sourceRate.conditions?.[0]?.title ?? null)
          : (details.conditions.find((condition) => condition.required && condition.affectsRate)
              ?.title ??
            details.conditions.find((condition) => condition.required)?.title ??
            null),
        conditions: editorValues ? (sourceRate.conditions ?? []) : details.conditions,
        currencyCode: row.currencyCode,
        earlyTerminationRule: row.earlyTerminationRule,
        effectiveRate: matchedRate.effectiveRate,
        interestPaymentFrequency:
          editorValues && editorRow
            ? rateInterestPayment(editorValues, editorRow).frequency
            : row.interestPaymentFrequency,
        matchedRate: matchedRate.nominalRate,
        matchedTermDays: editorResult?.days ?? editorDays,
        maxAmount: row.maxAmount,
        maxTermDays: row.maxTermDays,
        minAmount: row.minAmount,
        minTermDays: row.minTermDays,
        openingChannel: row.openingChannel,
        openingChannels: details.opening.channels,
        partialWithdrawalAvailable: row.partialWithdrawalAvailable,
        presentation: details.presentation,
        rates: rateBands,
        replenishmentAvailable: row.replenishmentAvailable,
        sourceNeedsReview: row.sourceNeedsReview,
        sourceUrl: requirePublishedString(row.sourceUrl, "source_url"),
        specialConditions: row.specialConditions,
        premium: row.premium,
        premiumOnly: row.premiumOnly,
        minAmountOffline: row.minAmountOffline,
        earlyTerminationText: row.earlyTerminationText,
        replenishmentConditionText: row.replenishmentConditionText,
        partialWithdrawalConditionText: row.partialWithdrawalConditionText,
        capitalizationConditionText: row.capitalizationConditionText,
        autoRenewalConditionText: row.autoRenewalConditionText,
        replenishmentHasAddl: row.replenishmentHasAddl,
        partialWithdrawalHasAddl: row.partialWithdrawalHasAddl,
        capitalizationHasAddl: row.capitalizationHasAddl,
        autoRenewalHasAddl: row.autoRenewalHasAddl,
        capitalizationInterval: row.capitalizationInterval,
        includeCapitalizationInRate: row.includeCapitalizationInRate,
        salaryClientsAllowed: row.salaryClientsAllowed,
        pensionersAllowed: row.pensionersAllowed
      },
      product: {
        name: row.productName,
        productType: row.productType as PublicDepositOfferListItem["product"]["productType"],
        slug: row.productSlug,
        seoDescription: row.productSeoDescription
      },
      publicId: row.offerPublicId,
      slug: row.offerSlug
    };
  }

  private toDetails(
    row: OfferRow,
    rateBands: PublicRateBand[],
    rateHistory: PublicDepositRateHistoryPoint[] = []
  ): PublicDepositOfferDetails {
    const resolvedRateBands = rateBands.map((rateBand) => resolveEffectiveRate(row, rateBand));
    const listItem = this.toListItem(row, resolvedRateBands);

    return {
      ...listItem,
      offer: {
        ...listItem.offer,
        allRegions: row.allRegions,
        autoRenewalAvailable: row.autoRenewalAvailable,
        details: {
          ...editorialDetails(row.extraConditions, row.productType),
          conditions: listItem.offer.conditions
        },
        earlyTerminationRate: row.earlyTerminationRate,
        rateBands: listItem.offer.rates,
        rateHistory,
        residentOnly: row.residentOnly,
        specialConditions: row.specialConditions,
        validFrom: requirePublishedDate(row.validFrom, "valid_from").toISOString()
      },
      product: {
        ...listItem.product,
        description: row.productDescription,
        seoDescription: row.productSeoDescription,
        seoTitle: row.productSeoTitle
      }
    };
  }

  private async loadRateHistory(offerId: bigint): Promise<PublicDepositRateHistoryPoint[]> {
    const rows = await this.connection.database
      .select({
        effectiveFrom: sql<string>`coalesce(
          ${depositOfferVersions.validFrom},
          ${depositOfferVersions.publishedAt},
          ${depositOfferVersions.createdAt}
        )`,
        nominalRate: sql<string>`max(${interestRateBands.nominalRate})::text`
      })
      .from(depositOfferVersions)
      .innerJoin(interestRateBands, eq(interestRateBands.offerVersionId, depositOfferVersions.id))
      .where(
        and(
          eq(depositOfferVersions.depositOfferId, offerId),
          inArray(depositOfferVersions.publicationStatus, ["archived", "published"])
        )
      )
      .groupBy(
        depositOfferVersions.id,
        depositOfferVersions.validFrom,
        depositOfferVersions.publishedAt,
        depositOfferVersions.createdAt
      )
      .orderBy(
        asc(sql`coalesce(
        ${depositOfferVersions.validFrom},
        ${depositOfferVersions.publishedAt},
        ${depositOfferVersions.createdAt}
      )`)
      )
      .limit(24);

    return rows.map((row) => ({
      effectiveFrom: new Date(row.effectiveFrom).toISOString(),
      nominalRate: row.nominalRate
    }));
  }
}
