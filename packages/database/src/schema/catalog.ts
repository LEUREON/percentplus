import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";

import { crmUsers } from "./identity.js";

export const catalogSchema = pgSchema("catalog");

export const banks = catalogSchema.table(
  "bank",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    shortName: text("short_name"),
    legalName: text("legal_name"),
    licenseNumber: text("license_number"),
    bic: text("bic"),
    inn: text("inn"),
    websiteUrl: text("website_url"),
    logoUrl: text("logo_url"),
    logoFileId: bigint("logo_file_id", { mode: "bigint" }),
    rating: numeric("rating", { precision: 2, scale: 1 }),
    description: text("description"),
    isDepositInsuranceMember: boolean("is_deposit_insurance_member"),
    status: text("status").default("draft").notNull(),
    checkedAt: timestamp("checked_at", { mode: "date", withTimezone: true }),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdBy: bigint("created_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    updatedBy: bigint("updated_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("bank_public_id_uidx").on(table.publicId),
    uniqueIndex("bank_active_slug_uidx")
      .on(table.slug)
      .where(sql`${table.archivedAt} is null`),
    uniqueIndex("bank_active_license_number_uidx")
      .on(table.licenseNumber)
      .where(sql`${table.licenseNumber} is not null and ${table.archivedAt} is null`),
    uniqueIndex("bank_active_bic_uidx")
      .on(table.bic)
      .where(sql`${table.bic} is not null and ${table.archivedAt} is null`),
    uniqueIndex("bank_active_inn_uidx")
      .on(table.inn)
      .where(sql`${table.inn} is not null and ${table.archivedAt} is null`),
    index("bank_public_active_cursor_idx")
      .on(table.publicId)
      .where(sql`${table.status} = 'active' and ${table.archivedAt} is null`),
    index("bank_status_updated_at_idx").on(table.status, table.updatedAt.desc()),
    index("bank_created_by_idx").on(table.createdBy),
    index("bank_updated_by_idx").on(table.updatedBy),
    check("bank_slug_format_chk", sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`),
    check("bank_name_not_blank_chk", sql`btrim(${table.name}) <> ''`),
    check("bank_status_chk", sql`${table.status} in ('draft', 'active', 'archived')`),
    check("bank_revision_positive_chk", sql`${table.revision} > 0`),
    check(
      "bank_rating_range_chk",
      sql`${table.rating} is null or (${table.rating} >= 0 and ${table.rating} <= 5)`
    ),
    check("bank_bic_format_chk", sql`${table.bic} is null or ${table.bic} ~ '^[0-9]{9}$'`),
    check(
      "bank_inn_format_chk",
      sql`${table.inn} is null or ${table.inn} ~ '^(?:[0-9]{10}|[0-9]{12})$'`
    )
  ]
);

export const depositProducts = catalogSchema.table(
  "deposit_product",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    bankId: bigint("bank_id", { mode: "bigint" })
      .notNull()
      .references(() => banks.id, { onDelete: "restrict" }),
    publicId: uuid("public_id").defaultRandom().notNull(),
    slug: text("slug").notNull(),
    externalCode: text("external_code"),
    name: text("name").notNull(),
    summary: text("summary"),
    description: text("description"),
    audience: text("audience").default("individual").notNull(),
    productType: text("product_type").default("deposit").notNull(),
    status: text("status").default("draft").notNull(),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdBy: bigint("created_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    updatedBy: bigint("updated_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("deposit_product_public_id_uidx").on(table.publicId),
    uniqueIndex("deposit_product_active_bank_slug_uidx")
      .on(table.bankId, table.slug)
      .where(sql`${table.archivedAt} is null`),
    uniqueIndex("deposit_product_bank_external_code_uidx")
      .on(table.bankId, table.externalCode)
      .where(sql`${table.externalCode} is not null`),
    index("deposit_product_public_active_bank_idx")
      .on(table.bankId, table.id)
      .where(sql`${table.status} = 'active' and ${table.archivedAt} is null`),
    index("deposit_product_public_active_type_idx")
      .on(table.productType, table.id)
      .where(sql`${table.status} = 'active' and ${table.archivedAt} is null`),
    index("deposit_product_bank_id_idx").on(table.bankId),
    index("deposit_product_status_updated_at_idx").on(table.status, table.updatedAt.desc()),
    index("deposit_product_created_by_idx").on(table.createdBy),
    index("deposit_product_updated_by_idx").on(table.updatedBy),
    check("deposit_product_slug_format_chk", sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`),
    check("deposit_product_name_not_blank_chk", sql`btrim(${table.name}) <> ''`),
    check("deposit_product_audience_chk", sql`${table.audience} = 'individual'`),
    check("deposit_product_type_chk", sql`${table.productType} in ('deposit', 'savings_account')`),
    check("deposit_product_status_chk", sql`${table.status} in ('draft', 'active', 'archived')`),
    check("deposit_product_revision_positive_chk", sql`${table.revision} > 0`)
  ]
);

export const depositOffers = catalogSchema.table(
  "deposit_offer",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    depositProductId: bigint("deposit_product_id", { mode: "bigint" })
      .notNull()
      .references(() => depositProducts.id, { onDelete: "restrict" }),
    publicId: uuid("public_id").defaultRandom().notNull(),
    slug: text("slug").notNull(),
    externalCode: text("external_code"),
    currentPublishedVersionId: bigint("current_published_version_id", {
      mode: "bigint"
    }),
    status: text("status").default("draft").notNull(),
    popularityScore: numeric("popularity_score", { precision: 12, scale: 4 })
      .default("0")
      .notNull(),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdBy: bigint("created_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    updatedBy: bigint("updated_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("deposit_offer_public_id_uidx").on(table.publicId),
    uniqueIndex("deposit_offer_active_product_slug_uidx")
      .on(table.depositProductId, table.slug)
      .where(sql`${table.archivedAt} is null`),
    uniqueIndex("deposit_offer_product_external_code_uidx")
      .on(table.depositProductId, table.externalCode)
      .where(sql`${table.externalCode} is not null`),
    index("deposit_offer_public_active_cursor_idx")
      .on(table.publicId)
      .where(
        sql`${table.status} = 'active' and ${table.archivedAt} is null and ${table.currentPublishedVersionId} is not null`
      ),
    index("deposit_offer_deposit_product_id_idx").on(table.depositProductId),
    index("deposit_offer_current_published_version_id_idx").on(table.currentPublishedVersionId),
    index("deposit_offer_status_updated_at_idx").on(table.status, table.updatedAt.desc()),
    index("deposit_offer_created_by_idx").on(table.createdBy),
    index("deposit_offer_updated_by_idx").on(table.updatedBy),
    check("deposit_offer_slug_format_chk", sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`),
    check("deposit_offer_status_chk", sql`${table.status} in ('draft', 'active', 'archived')`),
    check("deposit_offer_popularity_nonnegative_chk", sql`${table.popularityScore} >= 0`),
    check("deposit_offer_revision_positive_chk", sql`${table.revision} > 0`)
  ]
);

export const depositOfferVersions = catalogSchema.table(
  "deposit_offer_version",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    depositOfferId: bigint("deposit_offer_id", { mode: "bigint" })
      .notNull()
      .references(() => depositOffers.id, { onDelete: "restrict" }),
    versionNumber: integer("version_number").notNull(),
    publicationStatus: text("publication_status").default("draft").notNull(),
    currencyCode: char("currency_code", { length: 3 }).notNull(),
    openingChannel: text("opening_channel").notNull(),
    residentOnly: boolean("resident_only").default(true).notNull(),
    allRegions: boolean("all_regions").default(true).notNull(),
    minTermDays: integer("min_term_days").notNull(),
    maxTermDays: integer("max_term_days").notNull(),
    minAmount: numeric("min_amount", { precision: 18, scale: 2 }).notNull(),
    maxAmount: numeric("max_amount", { precision: 18, scale: 2 }),
    interestPaymentFrequency: text("interest_payment_frequency").notNull(),
    capitalizationAvailable: boolean("capitalization_available").default(false).notNull(),
    replenishmentAvailable: boolean("replenishment_available").default(false).notNull(),
    partialWithdrawalAvailable: boolean("partial_withdrawal_available").default(false).notNull(),
    autoRenewalAvailable: boolean("auto_renewal_available").default(false).notNull(),
    earlyTerminationRule: text("early_termination_rule").notNull(),
    earlyTerminationRate: numeric("early_termination_rate", {
      precision: 7,
      scale: 4
    }),
    earlyTerminationText: text("early_termination_text"),
    minAmountOffline: numeric("min_amount_offline", { precision: 18, scale: 2 }),
    premium: boolean("premium").default(false).notNull(),
    premiumOnly: boolean("premium_only").default(false).notNull(),
    showEffectiveRate: boolean("show_effective_rate").default(false).notNull(),
    replenishmentConditionText: text("replenishment_condition_text"),
    partialWithdrawalConditionText: text("partial_withdrawal_condition_text"),
    capitalizationConditionText: text("capitalization_condition_text"),
    autoRenewalConditionText: text("auto_renewal_condition_text"),
    replenishmentHasAddl: boolean("replenishment_has_addl").default(false).notNull(),
    partialWithdrawalHasAddl: boolean("partial_withdrawal_has_addl").default(false).notNull(),
    capitalizationHasAddl: boolean("capitalization_has_addl").default(false).notNull(),
    autoRenewalHasAddl: boolean("auto_renewal_has_addl").default(false).notNull(),
    capitalizationInterval: integer("capitalization_interval").default(1),
    includeCapitalizationInRate: boolean("include_capitalization_in_rate").default(false).notNull(),
    salaryClientsAllowed: boolean("salary_clients_allowed").default(false).notNull(),
    pensionersAllowed: boolean("pensioners_allowed").default(false).notNull(),
    specialConditions: text("special_conditions"),
    extraConditions: jsonb("extra_conditions")
      .default(sql`'{}'::jsonb`)
      .notNull(),
    productLinks: jsonb("product_links")
      .default(sql`'[]'::jsonb`)
      .notNull(),
    sourceUrl: text("source_url"),
    sourceCheckedAt: timestamp("source_checked_at", {
      mode: "date",
      withTimezone: true
    }),
    sourceHash: text("source_hash"),
    validFrom: timestamp("valid_from", { mode: "date", withTimezone: true }),
    validTo: timestamp("valid_to", { mode: "date", withTimezone: true }),
    submittedAt: timestamp("submitted_at", { mode: "date", withTimezone: true }),
    submittedBy: bigint("submitted_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    reviewedAt: timestamp("reviewed_at", { mode: "date", withTimezone: true }),
    reviewedBy: bigint("reviewed_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    reviewComment: text("review_comment"),
    publishedAt: timestamp("published_at", { mode: "date", withTimezone: true }),
    publishedBy: bigint("published_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    createdBy: bigint("created_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    updatedBy: bigint("updated_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("deposit_offer_version_offer_number_uidx").on(
      table.depositOfferId,
      table.versionNumber
    ),
    uniqueIndex("deposit_offer_version_id_offer_uidx").on(table.id, table.depositOfferId),
    index("deposit_offer_version_status_updated_at_idx").on(
      table.publicationStatus,
      table.updatedAt.desc()
    ),
    uniqueIndex("deposit_offer_version_current_published_uidx")
      .on(table.depositOfferId, table.validFrom.desc())
      .where(sql`${table.publicationStatus} = 'published' and ${table.validTo} is null`),
    index("deposit_offer_version_public_amount_sort_idx")
      .on(table.minAmount, table.depositOfferId)
      .where(sql`${table.publicationStatus} = 'published' and ${table.validTo} is null`),
    index("deposit_offer_version_public_term_sort_idx")
      .on(table.minTermDays, table.depositOfferId)
      .where(sql`${table.publicationStatus} = 'published' and ${table.validTo} is null`),
    uniqueIndex("deposit_offer_version_id_currency_uidx").on(table.id, table.currencyCode),
    index("deposit_offer_version_submitted_by_idx").on(table.submittedBy),
    index("deposit_offer_version_reviewed_by_idx").on(table.reviewedBy),
    index("deposit_offer_version_published_by_idx").on(table.publishedBy),
    index("deposit_offer_version_created_by_idx").on(table.createdBy),
    index("deposit_offer_version_updated_by_idx").on(table.updatedBy),
    check("deposit_offer_version_number_positive_chk", sql`${table.versionNumber} > 0`),
    check(
      "deposit_offer_version_publication_status_chk",
      sql`${table.publicationStatus} in ('draft', 'in_review', 'approved', 'published', 'rejected', 'archived')`
    ),
    check("deposit_offer_version_currency_code_chk", sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
    check(
      "deposit_offer_version_opening_channel_chk",
      sql`${table.openingChannel} in ('online', 'branch', 'mobile', 'any')`
    ),
    check(
      "deposit_offer_version_term_range_chk",
      sql`${table.minTermDays} > 0 and ${table.maxTermDays} >= ${table.minTermDays}`
    ),
    check(
      "deposit_offer_version_amount_range_chk",
      sql`${table.minAmount} >= 0 and (${table.maxAmount} is null or ${table.maxAmount} >= ${table.minAmount})`
    ),
    check(
      "deposit_offer_version_payment_frequency_chk",
      sql`${table.interestPaymentFrequency} in ('monthly', 'quarterly', 'annually', 'at_maturity', 'upfront')`
    ),
    check(
      "deposit_offer_version_early_termination_rule_chk",
      sql`${table.earlyTerminationRule} in ('demand_rate', 'preferential', 'custom', 'special_conditions', 'not_allowed')`
    ),
    check(
      "deposit_offer_version_early_termination_rate_chk",
      sql`${table.earlyTerminationRate} is null or (${table.earlyTerminationRate} >= 0 and ${table.earlyTerminationRate} <= 100)`
    ),
    check(
      "deposit_offer_version_validity_chk",
      sql`${table.validTo} is null or (${table.validFrom} is not null and ${table.validTo} > ${table.validFrom})`
    ),
    check("deposit_offer_version_revision_positive_chk", sql`${table.revision} > 0`)
  ]
);

export const interestRateBands = catalogSchema.table(
  "interest_rate_band",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    offerVersionId: bigint("offer_version_id", { mode: "bigint" })
      .notNull()
      .references(() => depositOfferVersions.id, { onDelete: "cascade" }),
    currencyCode: char("currency_code", { length: 3 }).notNull(),
    amountFrom: numeric("amount_from", { precision: 18, scale: 2 }).notNull(),
    amountTo: numeric("amount_to", { precision: 18, scale: 2 }),
    termFromDays: integer("term_from_days").notNull(),
    termToDays: integer("term_to_days").notNull(),
    nominalRate: numeric("nominal_rate", { precision: 7, scale: 4 }).notNull(),
    effectiveRate: numeric("effective_rate", { precision: 7, scale: 4 }),
    rateKind: text("rate_kind").default("base").notNull(),
    conditionGroup: text("condition_group"),
    pensionAllClients: boolean("pension_all_clients").default(true).notNull(),
    displayPriority: integer("display_priority").default(0).notNull(),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("interest_rate_band_public_id_uidx").on(table.publicId),
    index("interest_rate_band_offer_version_id_idx").on(table.offerVersionId),
    index("interest_rate_band_currency_nominal_rate_idx").on(
      table.currencyCode,
      table.nominalRate.desc()
    ),
    index("interest_rate_band_currency_term_idx").on(
      table.currencyCode,
      table.termFromDays,
      table.termToDays
    ),
    index("interest_rate_band_currency_amount_idx").on(
      table.currencyCode,
      table.amountFrom,
      table.amountTo
    ),
    index("interest_rate_band_public_match_idx").on(
      table.offerVersionId,
      table.currencyCode,
      table.termFromDays,
      table.amountFrom,
      table.nominalRate.desc()
    ),
    uniqueIndex("interest_rate_band_exact_range_uidx").on(
      table.offerVersionId,
      table.currencyCode,
      table.amountFrom,
      table.amountTo,
      table.termFromDays,
      table.termToDays,
      table.rateKind,
      table.conditionGroup
    ),
    check("interest_rate_band_currency_code_chk", sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
    check(
      "interest_rate_band_amount_range_chk",
      sql`${table.amountFrom} >= 0 and (${table.amountTo} is null or ${table.amountTo} >= ${table.amountFrom})`
    ),
    check(
      "interest_rate_band_term_range_chk",
      sql`${table.termFromDays} > 0 and ${table.termToDays} >= ${table.termFromDays}`
    ),
    check(
      "interest_rate_band_nominal_rate_chk",
      sql`${table.nominalRate} >= 0 and ${table.nominalRate} <= 100`
    ),
    check(
      "interest_rate_band_effective_rate_chk",
      sql`${table.effectiveRate} is null or (${table.effectiveRate} >= 0 and ${table.effectiveRate} <= 100)`
    ),
    check(
      "interest_rate_band_rate_kind_chk",
      sql`${table.rateKind} in ('base', 'conditional', 'promotional', 'salary', 'pensioner', 'premium', 'custom')`
    ),
    check(
      "interest_rate_band_display_priority_nonnegative_chk",
      sql`${table.displayPriority} >= 0`
    ),
    check("interest_rate_band_revision_positive_chk", sql`${table.revision} > 0`)
  ]
);

export const investmentProducts = catalogSchema.table(
  "investment_product",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    bankId: bigint("bank_id", { mode: "bigint" })
      .notNull()
      .references(() => banks.id, { onDelete: "restrict" }),
    publicId: uuid("public_id").defaultRandom().notNull(),
    slug: text("slug").notNull(),
    externalCode: text("external_code"),
    currentPublishedVersionId: bigint("current_published_version_id", { mode: "bigint" }),
    status: text("status").default("draft").notNull(),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdBy: bigint("created_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    updatedBy: bigint("updated_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("investment_product_public_id_uidx").on(table.publicId),
    uniqueIndex("investment_product_active_bank_slug_uidx")
      .on(table.bankId, table.slug)
      .where(sql`${table.archivedAt} is null`),
    uniqueIndex("investment_product_bank_external_code_uidx")
      .on(table.bankId, table.externalCode)
      .where(sql`${table.externalCode} is not null and ${table.archivedAt} is null`),
    index("investment_product_public_active_cursor_idx")
      .on(table.publicId)
      .where(
        sql`${table.status} = 'active' and ${table.archivedAt} is null and ${table.currentPublishedVersionId} is not null`
      ),
    index("investment_product_bank_id_idx").on(table.bankId),
    index("investment_product_current_published_version_id_idx").on(
      table.currentPublishedVersionId
    ),
    index("investment_product_status_updated_at_idx").on(table.status, table.updatedAt.desc()),
    index("investment_product_created_by_idx").on(table.createdBy),
    index("investment_product_updated_by_idx").on(table.updatedBy),
    check("investment_product_slug_format_chk", sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`),
    check("investment_product_status_chk", sql`${table.status} in ('draft', 'active', 'archived')`),
    check("investment_product_revision_positive_chk", sql`${table.revision} > 0`)
  ]
);

export const investmentProductVersions = catalogSchema.table(
  "investment_product_version",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    investmentProductId: bigint("investment_product_id", { mode: "bigint" })
      .notNull()
      .references(() => investmentProducts.id, { onDelete: "restrict" }),
    versionNumber: integer("version_number").notNull(),
    publicationStatus: text("publication_status").default("draft").notNull(),
    name: text("name").notNull(),
    summary: text("summary"),
    description: text("description"),
    productType: text("product_type").notNull(),
    riskLevel: text("risk_level").notNull(),
    liquidity: text("liquidity").notNull(),
    capitalProtection: text("capital_protection").default("none").notNull(),
    currencyCode: char("currency_code", { length: 3 }).default("RUB").notNull(),
    minAmount: numeric("min_amount", { precision: 18, scale: 2 }).notNull(),
    horizonFromMonths: integer("horizon_from_months").notNull(),
    horizonToMonths: integer("horizon_to_months").notNull(),
    expectedYieldFrom: numeric("expected_yield_from", { precision: 7, scale: 4 }),
    expectedYieldTo: numeric("expected_yield_to", { precision: 7, scale: 4 }),
    managementFee: numeric("management_fee", { precision: 7, scale: 4 }),
    qualifiedInvestorRequired: boolean("qualified_investor_required").default(false).notNull(),
    specialConditions: text("special_conditions"),
    sourceUrl: text("source_url").notNull(),
    sourceCheckedAt: timestamp("source_checked_at", { mode: "date", withTimezone: true }),
    validFrom: timestamp("valid_from", { mode: "date", withTimezone: true }),
    validTo: timestamp("valid_to", { mode: "date", withTimezone: true }),
    submittedAt: timestamp("submitted_at", { mode: "date", withTimezone: true }),
    submittedBy: bigint("submitted_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    reviewedAt: timestamp("reviewed_at", { mode: "date", withTimezone: true }),
    reviewedBy: bigint("reviewed_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    reviewComment: text("review_comment"),
    publishedAt: timestamp("published_at", { mode: "date", withTimezone: true }),
    publishedBy: bigint("published_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    revision: bigint("revision", { mode: "bigint" })
      .default(sql`1`)
      .notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    createdBy: bigint("created_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    }),
    updatedBy: bigint("updated_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("investment_product_version_product_number_uidx").on(
      table.investmentProductId,
      table.versionNumber
    ),
    uniqueIndex("investment_product_version_id_product_uidx").on(
      table.id,
      table.investmentProductId
    ),
    index("investment_product_version_status_updated_at_idx").on(
      table.publicationStatus,
      table.updatedAt.desc()
    ),
    uniqueIndex("investment_product_version_current_published_uidx")
      .on(table.investmentProductId, table.validFrom.desc())
      .where(sql`${table.publicationStatus} = 'published' and ${table.validTo} is null`),
    index("investment_product_version_public_filter_idx")
      .on(table.riskLevel, table.liquidity, table.horizonFromMonths, table.minAmount)
      .where(sql`${table.publicationStatus} = 'published' and ${table.validTo} is null`),
    index("investment_product_version_public_amount_sort_idx")
      .on(table.minAmount, table.investmentProductId)
      .where(sql`${table.publicationStatus} = 'published' and ${table.validTo} is null`),
    index("investment_product_version_public_horizon_sort_idx")
      .on(table.horizonFromMonths, table.investmentProductId)
      .where(sql`${table.publicationStatus} = 'published' and ${table.validTo} is null`),
    index("investment_product_version_product_id_idx").on(table.investmentProductId),
    index("investment_product_version_submitted_by_idx").on(table.submittedBy),
    index("investment_product_version_reviewed_by_idx").on(table.reviewedBy),
    index("investment_product_version_published_by_idx").on(table.publishedBy),
    index("investment_product_version_created_by_idx").on(table.createdBy),
    index("investment_product_version_updated_by_idx").on(table.updatedBy),
    check("investment_product_version_number_positive_chk", sql`${table.versionNumber} > 0`),
    check(
      "investment_product_version_publication_status_chk",
      sql`${table.publicationStatus} in ('draft', 'in_review', 'approved', 'published', 'rejected', 'archived')`
    ),
    check("investment_product_version_name_not_blank_chk", sql`btrim(${table.name}) <> ''`),
    check(
      "investment_product_version_type_chk",
      sql`${table.productType} in ('bond', 'mutual_fund', 'brokerage_strategy', 'structured_product', 'other')`
    ),
    check(
      "investment_product_version_risk_level_chk",
      sql`${table.riskLevel} in ('low', 'medium', 'high')`
    ),
    check(
      "investment_product_version_liquidity_chk",
      sql`${table.liquidity} in ('high', 'medium', 'low', 'locked')`
    ),
    check(
      "investment_product_version_capital_protection_chk",
      sql`${table.capitalProtection} in ('none', 'partial', 'full')`
    ),
    check(
      "investment_product_version_currency_code_chk",
      sql`${table.currencyCode} ~ '^[A-Z]{3}$'`
    ),
    check("investment_product_version_min_amount_chk", sql`${table.minAmount} >= 0`),
    check(
      "investment_product_version_horizon_chk",
      sql`${table.horizonFromMonths} > 0 and ${table.horizonToMonths} >= ${table.horizonFromMonths}`
    ),
    check(
      "investment_product_version_expected_yield_chk",
      sql`(${table.expectedYieldFrom} is null or (${table.expectedYieldFrom} >= 0 and ${table.expectedYieldFrom} <= 1000))
        and (${table.expectedYieldTo} is null or (${table.expectedYieldTo} >= 0 and ${table.expectedYieldTo} <= 1000))
        and (${table.expectedYieldFrom} is null or ${table.expectedYieldTo} is null or ${table.expectedYieldTo} >= ${table.expectedYieldFrom})`
    ),
    check(
      "investment_product_version_management_fee_chk",
      sql`${table.managementFee} is null or (${table.managementFee} >= 0 and ${table.managementFee} <= 100)`
    ),
    check(
      "investment_product_version_validity_chk",
      sql`${table.validTo} is null or (${table.validFrom} is not null and ${table.validTo} > ${table.validFrom})`
    ),
    check("investment_product_version_revision_positive_chk", sql`${table.revision} > 0`)
  ]
);

export const depositOfferConditions = catalogSchema.table(
  "deposit_offer_condition",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    offerVersionId: bigint("offer_version_id", { mode: "bigint" })
      .notNull()
      .references(() => depositOfferVersions.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    displayPriority: integer("display_priority").default(0).notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("deposit_offer_condition_public_id_uidx").on(table.publicId),
    index("deposit_offer_condition_offer_version_id_idx").on(table.offerVersionId),
    check(
      "deposit_offer_condition_display_priority_nonnegative_chk",
      sql`${table.displayPriority} >= 0`
    )
  ]
);
