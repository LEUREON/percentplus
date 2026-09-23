import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { auditLogs } from "./audit.js";
import { bankComplaints } from "./complaints.js";
import {
  banks,
  depositOffers,
  depositOfferVersions,
  depositProducts,
  interestRateBands,
} from "./catalog.js";
import {
  authSessions,
  crmUserRoles,
  crmUsers,
  customerAccounts,
  customerSessions,
  permissions,
  rolePermissions,
  roles
} from "./identity.js";
import { bankReviews,
  bankReviewReactions,
  bankReviewReads,
  bankReviewComments,
  bankReviewCommentReactions, bankReviewReactions, bankReviewReads, bankReviewComments, bankReviewCommentReactions } from "./reviews.js";
import { bankLogoFiles, customerAvatarFiles, siteSettings } from "./content.js";
import { customerDepositFavorites } from "./favorites.js";
import {
  consentRecords,
  consultationComments,
  consultationRequests,
  consultationRequestTopics
} from "./consultations.js";

const tableConfigs = [
  auditLogs,
  bankComplaints,
  bankLogoFiles,
  customerAvatarFiles,
  banks,
  depositOffers,
  depositOfferVersions,
  depositProducts,
  interestRateBands,
  consultationRequests,
  consultationRequestTopics,
  consentRecords,
  consultationComments,
  bankReviews,
  bankReviewReactions,
  bankReviewReads,
  bankReviewComments,
  bankReviewCommentReactions,
  siteSettings,
  authSessions,
  customerAccounts,
  customerSessions,
  customerDepositFavorites,
  crmUserRoles,
  crmUsers,
  permissions,
  rolePermissions,
  roles
].map(getTableConfig);

describe("initial database schema", () => {
  it("exports all current tables", () => {
    expect(tableConfigs.map(({ name, schema }) => `${schema}.${name}`).sort()).toEqual([
      "audit.audit_log",
      "catalog.bank",
      "catalog.bank_complaint",
      "catalog.bank_review",
      "catalog.bank_review_comment",
      "catalog.bank_review_comment_reaction",
      "catalog.bank_review_reaction",
      "catalog.bank_review_read",
      "catalog.deposit_offer",
      "catalog.deposit_offer_version",
      "catalog.deposit_product",
      "catalog.interest_rate_band",
      "consultations.consent_record",
      "consultations.consultation_comment",
      "consultations.consultation_request",
      "consultations.consultation_request_topic",
      "content.bank_logo_file",
      "content.customer_avatar_file",
      "content.site_setting",
      "identity.auth_session",
      "identity.crm_user",
      "identity.crm_user_role",
      "identity.customer_account",
      "identity.customer_deposit_favorite",
      "identity.customer_session",
      "identity.permission",
      "identity.role",
      "identity.role_permission"
    ]);
  });

  it("defines an index for every declared foreign key column", () => {
    for (const table of tableConfigs) {
      for (const foreignKey of table.foreignKeys) {
        const foreignKeyColumns = foreignKey.reference().columns;
        const indexedColumnGroups = [
          ...table.indexes.map((tableIndex) => tableIndex.config.columns),
          ...table.primaryKeys.map((primaryKey) => primaryKey.columns)
        ];
        const isCovered = indexedColumnGroups.some((indexColumns) => {
          const leadingIndexColumns = indexColumns.slice(0, foreignKeyColumns.length);

          return foreignKeyColumns.every((foreignKeyColumn) =>
            leadingIndexColumns.some(
              (indexColumn) => "name" in indexColumn && indexColumn.name === foreignKeyColumn.name
            )
          );
        });

        expect(
          isCovered,
          `${table.schema}.${table.name}: ${foreignKeyColumns.map(({ name }) => name).join(", ")}`
        ).toBe(true);
      }
    }
  });

  it("keeps the audit log intentionally small and append-oriented", () => {
    const auditConfig = getTableConfig(auditLogs);

    expect(auditConfig.columns.map(({ name }) => name)).not.toContain("updated_at");
    expect(auditConfig.indexes).toHaveLength(4);
  });
});
