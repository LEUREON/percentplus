import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import type {
  CrmInvestmentProduct,
  CrmInvestmentProductVersion,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  banks,
  investmentProducts,
  investmentProductVersions
} from "@bank-scanner/database/schema";

import type { CrmAuthContext } from "../auth/auth.types.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type {
  InvestmentProductCreateInput,
  InvestmentVersionPatchInput
} from "./crm-catalog.input.js";
import { investmentProductView, investmentVersionView } from "./crm-investment-products.view.js";

interface MutationMetadata {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
}

interface VersionRecord {
  product: typeof investmentProducts.$inferSelect;
  version: typeof investmentProductVersions.$inferSelect;
}

const editableStatuses = ["draft", "rejected"];
const openStatuses = ["draft", "in_review", "approved", "rejected"];

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

function copyVersionValues(row: typeof investmentProductVersions.$inferSelect) {
  return {
    capitalProtection: row.capitalProtection,
    currencyCode: row.currencyCode,
    description: row.description,
    expectedYieldFrom: row.expectedYieldFrom,
    expectedYieldTo: row.expectedYieldTo,
    horizonFromMonths: row.horizonFromMonths,
    horizonToMonths: row.horizonToMonths,
    liquidity: row.liquidity,
    managementFee: row.managementFee,
    minAmount: row.minAmount,
    name: row.name,
    productType: row.productType,
    qualifiedInvestorRequired: row.qualifiedInvestorRequired,
    riskLevel: row.riskLevel,
    sourceCheckedAt: row.sourceCheckedAt,
    sourceUrl: row.sourceUrl,
    specialConditions: row.specialConditions,
    summary: row.summary
  };
}

@Injectable()
export class CrmInvestmentProductsService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async list(): Promise<CrmListResponse<CrmInvestmentProduct>> {
    const productRows = await this.connection.database
      .select({
        bankName: banks.name,
        bankPublicId: banks.publicId,
        currentVersionNumber: investmentProductVersions.versionNumber,
        product: investmentProducts
      })
      .from(investmentProducts)
      .innerJoin(banks, eq(banks.id, investmentProducts.bankId))
      .leftJoin(
        investmentProductVersions,
        eq(investmentProductVersions.id, investmentProducts.currentPublishedVersionId)
      )
      .where(isNull(investmentProducts.archivedAt))
      .orderBy(asc(banks.name), asc(investmentProducts.slug))
      .limit(100);
    const productIds = productRows.map(({ product }) => product.id);
    const versions =
      productIds.length === 0
        ? []
        : await this.connection.database
            .select()
            .from(investmentProductVersions)
            .where(inArray(investmentProductVersions.investmentProductId, productIds))
            .orderBy(
              asc(investmentProductVersions.investmentProductId),
              desc(investmentProductVersions.versionNumber)
            );
    const latestByProduct = new Map<string, typeof investmentProductVersions.$inferSelect>();

    for (const version of versions) {
      const key = version.investmentProductId.toString();
      if (!latestByProduct.has(key)) latestByProduct.set(key, version);
    }

    return {
      items: productRows.flatMap((row) => {
        const latest = latestByProduct.get(row.product.id.toString());
        return latest === undefined
          ? []
          : [
              investmentProductView(
                row.product,
                { name: row.bankName, publicId: row.bankPublicId },
                latest,
                row.currentVersionNumber
              )
            ];
      })
    };
  }

  async get(publicId: string): Promise<CrmInvestmentProduct> {
    const record = await this.findProduct(publicId);
    if (record === undefined) throw new NotFoundException("Investment product was not found.");
    return investmentProductView(
      record.product,
      record.bank,
      record.latestVersion,
      record.currentVersionNumber
    );
  }

  async create(
    input: InvestmentProductCreateInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProduct> {
    const { bankPublicId, externalCode, slug, ...versionValues } = input;
    const bankRows = await this.connection.database
      .select({ id: banks.id, name: banks.name, publicId: banks.publicId })
      .from(banks)
      .where(and(eq(banks.publicId, bankPublicId), isNull(banks.archivedAt)))
      .limit(1);
    const bank = bankRows[0];
    if (bank === undefined) throw new NotFoundException("The selected bank was not found.");

    try {
      return await this.connection.database.transaction(async (transaction) => {
        const productRows = await transaction
          .insert(investmentProducts)
          .values({
            bankId: bank.id,
            createdBy: auth.user.id,
            externalCode,
            slug,
            status: "draft",
            updatedBy: auth.user.id
          })
          .returning();
        const product = productRows[0];
        if (product === undefined)
          throw new Error("Investment product insert did not return a record.");

        const versionRows = await transaction
          .insert(investmentProductVersions)
          .values({
            ...versionValues,
            createdBy: auth.user.id,
            investmentProductId: product.id,
            publicationStatus: "draft",
            sourceCheckedAt: new Date(),
            updatedBy: auth.user.id,
            versionNumber: 1
          })
          .returning();
        const version = versionRows[0];
        if (version === undefined)
          throw new Error("Investment product version insert did not return a record.");

        const view = investmentProductView(
          product,
          { name: bank.name, publicId: bank.publicId },
          version,
          null
        );
        await transaction.insert(auditLogs).values({
          action: "catalog.investment.created",
          actorUserId: auth.user.id,
          afterState: view,
          entityId: product.id,
          entityPublicId: product.publicId,
          entityType: "catalog.investment_product",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });
        return view;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          "This bank already has an investment product with that identifier."
        );
      }
      throw error;
    }
  }

  async listVersions(
    productPublicId: string
  ): Promise<CrmListResponse<CrmInvestmentProductVersion>> {
    const product = await this.requireProductRow(productPublicId);
    const versions = await this.connection.database
      .select()
      .from(investmentProductVersions)
      .where(eq(investmentProductVersions.investmentProductId, product.id))
      .orderBy(desc(investmentProductVersions.versionNumber))
      .limit(100);
    return {
      items: versions.map((version) =>
        investmentVersionView(version, { publicId: product.publicId, slug: product.slug })
      )
    };
  }

  async getVersion(
    productPublicId: string,
    versionNumber: number
  ): Promise<CrmInvestmentProductVersion> {
    const record = await this.requireVersion(productPublicId, versionNumber);
    return this.toVersionView(record);
  }

  async createVersion(
    productPublicId: string,
    productRevision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProductVersion> {
    const product = await this.requireProductRow(productPublicId);
    if (product.currentPublishedVersionId === null) {
      throw new ConflictException("Publish the first version before creating another one.");
    }

    return this.connection.database.transaction(async (transaction) => {
      await transaction.execute(
        sql`select id from catalog.investment_product where id = ${product.id} for update`
      );
      const lockedRows = await transaction
        .select()
        .from(investmentProducts)
        .where(eq(investmentProducts.id, product.id))
        .limit(1);
      const locked = lockedRows[0];
      if (locked === undefined || locked.revision !== productRevision) {
        throw new ConflictException(
          "The investment product was changed by another user. Reload and try again."
        );
      }

      const openRows = await transaction
        .select({ count: sql<number>`count(*)::int` })
        .from(investmentProductVersions)
        .where(
          and(
            eq(investmentProductVersions.investmentProductId, product.id),
            inArray(investmentProductVersions.publicationStatus, openStatuses)
          )
        );
      if ((openRows[0]?.count ?? 0) > 0) {
        throw new ConflictException("Finish the existing working version first.");
      }

      const sourceRows = await transaction
        .select()
        .from(investmentProductVersions)
        .where(eq(investmentProductVersions.id, locked.currentPublishedVersionId!))
        .limit(1);
      const source = sourceRows[0];
      if (source === undefined) throw new ConflictException("Published version was not found.");

      const numberRows = await transaction
        .select({
          next: sql<number>`(coalesce(max(${investmentProductVersions.versionNumber}), 0) + 1)::int`
        })
        .from(investmentProductVersions)
        .where(eq(investmentProductVersions.investmentProductId, product.id));
      const versionRows = await transaction
        .insert(investmentProductVersions)
        .values({
          ...copyVersionValues(source),
          createdBy: auth.user.id,
          investmentProductId: product.id,
          publicationStatus: "draft",
          updatedBy: auth.user.id,
          versionNumber: numberRows[0]?.next ?? 1
        })
        .returning();
      const version = versionRows[0];
      if (version === undefined)
        throw new Error("Investment product version insert did not return a record.");

      await transaction
        .update(investmentProducts)
        .set({
          revision: sql`${investmentProducts.revision} + 1`,
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(eq(investmentProducts.id, product.id));
      const view = investmentVersionView(version, {
        publicId: product.publicId,
        slug: product.slug
      });
      await transaction.insert(auditLogs).values({
        action: "catalog.investment.version.created",
        actorUserId: auth.user.id,
        afterState: view,
        entityId: version.id,
        entityPublicId: product.publicId,
        entityType: "catalog.investment_product_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return view;
    });
  }

  async updateVersion(
    productPublicId: string,
    versionNumber: number,
    input: InvestmentVersionPatchInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProductVersion> {
    const before = await this.requireVersion(productPublicId, versionNumber);
    if (!editableStatuses.includes(before.version.publicationStatus)) {
      throw new ConflictException("Only draft or rejected versions can be edited.");
    }
    const { revision, ...changes } = input;
    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(investmentProductVersions)
        .set({
          ...changes,
          publicationStatus: "draft",
          reviewComment: null,
          reviewedAt: null,
          reviewedBy: null,
          revision: sql`${investmentProductVersions.revision} + 1`,
          sourceCheckedAt: new Date(),
          submittedAt: null,
          submittedBy: null,
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(investmentProductVersions.id, before.version.id),
            eq(investmentProductVersions.revision, revision),
            inArray(investmentProductVersions.publicationStatus, editableStatuses)
          )
        )
        .returning();
      const version = rows[0];
      if (version === undefined) return undefined;
      await this.touchProduct(transaction, before.product.id, auth.user.id);
      const view = investmentVersionView(version, {
        publicId: before.product.publicId,
        slug: before.product.slug
      });
      await transaction.insert(auditLogs).values({
        action: "catalog.investment.version.updated",
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: this.toVersionView(before),
        entityId: version.id,
        entityPublicId: before.product.publicId,
        entityType: "catalog.investment_product_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return view;
    });
    if (updated === undefined) {
      throw new ConflictException(
        "The investment product version was changed by another user. Reload and try again."
      );
    }
    return updated;
  }

  async submit(
    productPublicId: string,
    versionNumber: number,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProductVersion> {
    const before = await this.requireVersion(productPublicId, versionNumber);
    if (before.version.publicationStatus !== "draft") {
      throw new ConflictException("Only a draft version can be submitted for review.");
    }
    if (before.version.sourceCheckedAt === null) {
      throw new ConflictException("The official source must be checked before review.");
    }
    return this.transition(
      before,
      revision,
      "in_review",
      {
        reviewComment: null,
        reviewedAt: null,
        reviewedBy: null,
        submittedAt: new Date(),
        submittedBy: auth.user.id
      },
      "catalog.investment.version.submitted",
      auth,
      metadata
    );
  }

  async approve(
    productPublicId: string,
    versionNumber: number,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProductVersion> {
    const before = await this.requireVersion(productPublicId, versionNumber);
    if (before.version.publicationStatus !== "in_review") {
      throw new ConflictException("Only a version in review can be approved.");
    }
    return this.transition(
      before,
      revision,
      "approved",
      { reviewComment: null, reviewedAt: new Date(), reviewedBy: auth.user.id },
      "catalog.investment.version.approved",
      auth,
      metadata
    );
  }

  async reject(
    productPublicId: string,
    versionNumber: number,
    revision: bigint,
    comment: string,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProductVersion> {
    const before = await this.requireVersion(productPublicId, versionNumber);
    if (before.version.publicationStatus !== "in_review") {
      throw new ConflictException("Only a version in review can be rejected.");
    }
    return this.transition(
      before,
      revision,
      "rejected",
      { reviewComment: comment, reviewedAt: new Date(), reviewedBy: auth.user.id },
      "catalog.investment.version.rejected",
      auth,
      metadata
    );
  }

  async publish(
    productPublicId: string,
    versionNumber: number,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProductVersion> {
    const before = await this.requireVersion(productPublicId, versionNumber);
    if (
      before.version.publicationStatus === "published" &&
      before.product.currentPublishedVersionId === before.version.id
    ) {
      return this.toVersionView(before);
    }
    if (before.version.publicationStatus !== "approved") {
      throw new ConflictException("Only an approved version can be published.");
    }
    if (before.version.sourceCheckedAt === null) {
      throw new ConflictException("The official source must be checked before publication.");
    }
    const now = new Date();
    return this.connection.database.transaction(async (transaction) => {
      await transaction.execute(
        sql`select id from catalog.investment_product where id = ${before.product.id} for update`
      );
      const lockedRows = await transaction
        .select({ currentPublishedVersionId: investmentProducts.currentPublishedVersionId })
        .from(investmentProducts)
        .where(eq(investmentProducts.id, before.product.id))
        .limit(1);
      const currentPublishedVersionId = lockedRows[0]?.currentPublishedVersionId ?? null;

      if (currentPublishedVersionId !== null && currentPublishedVersionId !== before.version.id) {
        await transaction
          .update(investmentProductVersions)
          .set({
            publicationStatus: "archived",
            revision: sql`${investmentProductVersions.revision} + 1`,
            updatedAt: now,
            updatedBy: auth.user.id,
            validTo: now
          })
          .where(
            and(
              eq(investmentProductVersions.id, currentPublishedVersionId),
              eq(investmentProductVersions.publicationStatus, "published"),
              isNull(investmentProductVersions.validTo)
            )
          );
      }

      const versionRows = await transaction
        .update(investmentProductVersions)
        .set({
          publicationStatus: "published",
          publishedAt: now,
          publishedBy: auth.user.id,
          revision: sql`${investmentProductVersions.revision} + 1`,
          updatedAt: now,
          updatedBy: auth.user.id,
          validFrom: now,
          validTo: null
        })
        .where(
          and(
            eq(investmentProductVersions.id, before.version.id),
            eq(investmentProductVersions.revision, revision),
            eq(investmentProductVersions.publicationStatus, "approved")
          )
        )
        .returning();
      const version = versionRows[0];
      if (version === undefined) {
        throw new ConflictException(
          "The investment product version was changed by another user. Reload and try again."
        );
      }

      await transaction
        .update(investmentProducts)
        .set({
          currentPublishedVersionId: version.id,
          revision: sql`${investmentProducts.revision} + 1`,
          status: "active",
          updatedAt: now,
          updatedBy: auth.user.id
        })
        .where(eq(investmentProducts.id, before.product.id));
      const view = investmentVersionView(version, {
        publicId: before.product.publicId,
        slug: before.product.slug
      });
      await transaction.insert(auditLogs).values({
        action: "catalog.investment.version.published",
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: this.toVersionView(before),
        entityId: version.id,
        entityPublicId: before.product.publicId,
        entityType: "catalog.investment_product_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return view;
    });
  }

  async archiveVersion(
    productPublicId: string,
    versionNumber: number,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProductVersion> {
    const before = await this.requireVersion(productPublicId, versionNumber);
    if (before.version.publicationStatus === "archived") return this.toVersionView(before);
    const now = new Date();
    return this.connection.database.transaction(async (transaction) => {
      await transaction.execute(
        sql`select id from catalog.investment_product where id = ${before.product.id} for update`
      );
      const rows = await transaction
        .update(investmentProductVersions)
        .set({
          publicationStatus: "archived",
          revision: sql`${investmentProductVersions.revision} + 1`,
          updatedAt: now,
          updatedBy: auth.user.id,
          validTo:
            before.version.validFrom === null
              ? before.version.validTo
              : (before.version.validTo ?? now)
        })
        .where(
          and(
            eq(investmentProductVersions.id, before.version.id),
            eq(investmentProductVersions.revision, revision),
            notInArray(investmentProductVersions.publicationStatus, ["archived"])
          )
        )
        .returning();
      const version = rows[0];
      if (version === undefined) {
        throw new ConflictException(
          "The investment product version was changed by another user. Reload and try again."
        );
      }
      const isCurrent = before.product.currentPublishedVersionId === version.id;
      await transaction
        .update(investmentProducts)
        .set({
          ...(isCurrent ? { currentPublishedVersionId: null, status: "draft" } : {}),
          revision: sql`${investmentProducts.revision} + 1`,
          updatedAt: now,
          updatedBy: auth.user.id
        })
        .where(eq(investmentProducts.id, before.product.id));
      const view = investmentVersionView(version, {
        publicId: before.product.publicId,
        slug: before.product.slug
      });
      await transaction.insert(auditLogs).values({
        action: "catalog.investment.version.archived",
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: this.toVersionView(before),
        entityId: version.id,
        entityPublicId: before.product.publicId,
        entityType: "catalog.investment_product_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return view;
    });
  }

  async archiveProduct(
    publicId: string,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProduct> {
    const before = await this.findProduct(publicId);
    if (before === undefined) throw new NotFoundException("Investment product was not found.");
    if (before.product.currentPublishedVersionId !== null) {
      throw new ConflictException("Archive the current published version before the product.");
    }
    return this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(investmentProducts)
        .set({
          archivedAt: new Date(),
          revision: sql`${investmentProducts.revision} + 1`,
          status: "archived",
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(investmentProducts.id, before.product.id),
            eq(investmentProducts.revision, revision),
            isNull(investmentProducts.archivedAt),
            isNull(investmentProducts.currentPublishedVersionId)
          )
        )
        .returning();
      const product = rows[0];
      if (product === undefined) {
        throw new ConflictException(
          "The investment product was changed by another user. Reload and try again."
        );
      }
      const view = investmentProductView(
        product,
        before.bank,
        before.latestVersion,
        before.currentVersionNumber
      );
      await transaction.insert(auditLogs).values({
        action: "catalog.investment.archived",
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: investmentProductView(
          before.product,
          before.bank,
          before.latestVersion,
          before.currentVersionNumber
        ),
        entityId: product.id,
        entityPublicId: product.publicId,
        entityType: "catalog.investment_product",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return view;
    });
  }

  private async transition(
    before: VersionRecord,
    revision: bigint,
    status: string,
    fields: Partial<typeof investmentProductVersions.$inferInsert>,
    action: string,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmInvestmentProductVersion> {
    const expectedStatus = before.version.publicationStatus;
    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(investmentProductVersions)
        .set({
          ...fields,
          publicationStatus: status,
          revision: sql`${investmentProductVersions.revision} + 1`,
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(investmentProductVersions.id, before.version.id),
            eq(investmentProductVersions.revision, revision),
            eq(investmentProductVersions.publicationStatus, expectedStatus)
          )
        )
        .returning();
      const version = rows[0];
      if (version === undefined) return undefined;
      await this.touchProduct(transaction, before.product.id, auth.user.id);
      const view = investmentVersionView(version, {
        publicId: before.product.publicId,
        slug: before.product.slug
      });
      await transaction.insert(auditLogs).values({
        action,
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: this.toVersionView(before),
        entityId: version.id,
        entityPublicId: before.product.publicId,
        entityType: "catalog.investment_product_version",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return view;
    });
    if (updated === undefined) {
      throw new ConflictException(
        "The investment product version was changed by another user. Reload and try again."
      );
    }
    return updated;
  }

  private async touchProduct(
    transaction: Parameters<Parameters<DatabaseConnection["database"]["transaction"]>[0]>[0],
    productId: bigint,
    userId: bigint
  ): Promise<void> {
    await transaction
      .update(investmentProducts)
      .set({
        revision: sql`${investmentProducts.revision} + 1`,
        updatedAt: new Date(),
        updatedBy: userId
      })
      .where(eq(investmentProducts.id, productId));
  }

  private async requireProductRow(
    publicId: string
  ): Promise<typeof investmentProducts.$inferSelect> {
    const rows = await this.connection.database
      .select()
      .from(investmentProducts)
      .where(and(eq(investmentProducts.publicId, publicId), isNull(investmentProducts.archivedAt)))
      .limit(1);
    const product = rows[0];
    if (product === undefined) throw new NotFoundException("Investment product was not found.");
    return product;
  }

  private async requireVersion(
    productPublicId: string,
    versionNumber: number
  ): Promise<VersionRecord> {
    const rows = await this.connection.database
      .select({ product: investmentProducts, version: investmentProductVersions })
      .from(investmentProductVersions)
      .innerJoin(
        investmentProducts,
        eq(investmentProducts.id, investmentProductVersions.investmentProductId)
      )
      .where(
        and(
          eq(investmentProducts.publicId, productPublicId),
          isNull(investmentProducts.archivedAt),
          eq(investmentProductVersions.versionNumber, versionNumber)
        )
      )
      .limit(1);
    const record = rows[0];
    if (record === undefined)
      throw new NotFoundException("Investment product version was not found.");
    return record;
  }

  private async findProduct(publicId: string): Promise<
    | {
        bank: { name: string; publicId: string };
        currentVersionNumber: number | null;
        latestVersion: typeof investmentProductVersions.$inferSelect;
        product: typeof investmentProducts.$inferSelect;
      }
    | undefined
  > {
    const rows = await this.connection.database
      .select({
        bankName: banks.name,
        bankPublicId: banks.publicId,
        currentVersionNumber: investmentProductVersions.versionNumber,
        product: investmentProducts
      })
      .from(investmentProducts)
      .innerJoin(banks, eq(banks.id, investmentProducts.bankId))
      .leftJoin(
        investmentProductVersions,
        eq(investmentProductVersions.id, investmentProducts.currentPublishedVersionId)
      )
      .where(and(eq(investmentProducts.publicId, publicId), isNull(investmentProducts.archivedAt)))
      .limit(1);
    const row = rows[0];
    if (row === undefined) return undefined;
    const versionRows = await this.connection.database
      .select()
      .from(investmentProductVersions)
      .where(eq(investmentProductVersions.investmentProductId, row.product.id))
      .orderBy(desc(investmentProductVersions.versionNumber))
      .limit(1);
    const latestVersion = versionRows[0];
    if (latestVersion === undefined) return undefined;
    return {
      bank: { name: row.bankName, publicId: row.bankPublicId },
      currentVersionNumber: row.currentVersionNumber,
      latestVersion,
      product: row.product
    };
  }

  private toVersionView(record: VersionRecord): CrmInvestmentProductVersion {
    return investmentVersionView(record.version, {
      publicId: record.product.publicId,
      slug: record.product.slug
    });
  }
}
