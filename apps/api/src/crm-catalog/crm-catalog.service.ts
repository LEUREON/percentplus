import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";
import { and, asc, desc, eq, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import type {
  CrmBank,
  CrmBankLogoUpload,
  CrmDepositProduct,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  bankLogoFiles, commonFiles,
  banks,
  consultationRequests,
  depositOfferDataIssues,
  depositOffers,
  depositOfferVersions,
  depositProducts,
} from "@bank-scanner/database/schema";

import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type { CrmAuthContext } from "../auth/auth.types.js";
import type {
  BankCreateInput,
  BankPatchInput,
  ProductCreateInput,
  ProductPatchInput
} from "./crm-catalog.input.js";

interface MutationMetadata {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
}

interface BankProductCounts {
  depositProductCount: number;
  }

function logoDimensions(
  content: Buffer,
  mimeType: "image/png" | "image/webp"
): { height: number; width: number } {
  if (mimeType === "image/png") {
    const signature = content.subarray(0, 8).toString("hex");
    if (signature !== "89504e470d0a1a0a" || content.length < 24) {
      throw new ConflictException("The uploaded file is not a valid PNG image.");
    }
    return { height: content.readUInt32BE(20), width: content.readUInt32BE(16) };
  }
  if (
    content.length < 30 ||
    content.subarray(0, 4).toString("ascii") !== "RIFF" ||
    content.subarray(8, 12).toString("ascii") !== "WEBP"
  ) {
    throw new ConflictException("The uploaded file is not a valid WebP image.");
  }
  const chunk = content.subarray(12, 16).toString("ascii");
  if (chunk === "VP8X") {
    return { height: 1 + content.readUIntLE(27, 3), width: 1 + content.readUIntLE(24, 3) };
  }
  if (chunk === "VP8 ") {
    return { height: content.readUInt16LE(28) & 0x3fff, width: content.readUInt16LE(26) & 0x3fff };
  }
  if (chunk === "VP8L") {
    const bits = content.readUInt32LE(21);
    return { height: ((bits >> 14) & 0x3fff) + 1, width: (bits & 0x3fff) + 1 };
  }
  throw new ConflictException("This WebP encoding is not supported.");
}

function bankView(
  row: typeof banks.$inferSelect,
  counts: BankProductCounts = { depositProductCount: 0 }
): CrmBank {
  return {
    checkedAt: row.checkedAt?.toISOString() ?? null,
    depositProductCount: counts.depositProductCount,
    description: row.description,
    isDepositInsuranceMember: row.isDepositInsuranceMember,
    legalName: row.legalName,
    logoUrl: row.logoUrl,
    name: row.name,
    publicId: row.publicId,
    rating: row.rating,
    revision: row.revision.toString(),
    shortName: row.shortName,
    slug: row.slug,
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
    websiteUrl: row.websiteUrl
  };
}

function productView(
  row: typeof depositProducts.$inferSelect,
  bank: { name: string; publicId: string }
): CrmDepositProduct {
  return {
    bank: {
      name: bank.name,
      publicId: bank.publicId
    },
    description: row.description,
    externalCode: row.externalCode,
    name: row.name,
    productType: row.productType as CrmDepositProduct["productType"],
    publicId: row.publicId,
    revision: row.revision.toString(),
    seoDescription: row.seoDescription,
    seoTitle: row.seoTitle,
    slug: row.slug,
    status: row.status,
    updatedAt: row.updatedAt.toISOString()
  };
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Injectable()
export class CrmCatalogService implements OnModuleInit {
  async onModuleInit() {
    await this.connection.database.execute(sql`
      CREATE TABLE IF NOT EXISTS "content"."common_file" (
        "id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
        "public_id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "original_name" text NOT NULL,
        "mime_type" text NOT NULL,
        "byte_size" bigint NOT NULL,
        "content" bytea NOT NULL,
        "created_at" timestamp with time zone NOT NULL DEFAULT now(),
        "created_by" bigint REFERENCES "identity"."crm_user"("id") ON DELETE SET NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "common_file_public_id_uidx" ON "content"."common_file"("public_id");
    `);
  }
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async uploadBankLogo(
    input: { content: Buffer; fileName: string; mimeType: "image/png" | "image/webp" },
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmBankLogoUpload> {
    const dimensions = logoDimensions(input.content, input.mimeType);
    if (
      dimensions.width < 128 ||
      dimensions.width > 2048 ||
      dimensions.height < 128 ||
      dimensions.height > 2048
    ) {
      throw new ConflictException("Logo dimensions must be between 128×128 and 2048×2048 px.");
    }
    const row = await this.connection.database.transaction(async (transaction) => {
      const inserted = await transaction
        .insert(bankLogoFiles)
        .values({
          byteSize: input.content.byteLength,
          content: input.content,
          createdBy: auth.user.id,
          height: dimensions.height,
          mimeType: input.mimeType,
          originalName: input.fileName,
          width: dimensions.width
        })
        .returning();
      const created = inserted[0];
      if (created === undefined) throw new Error("Bank logo insert did not return a record.");
      await transaction.insert(auditLogs).values({
        action: "content.bank_logo.uploaded",
        actorUserId: auth.user.id,
        afterState: { ...dimensions, byteSize: input.content.byteLength, mimeType: input.mimeType },
        entityId: created.id,
        entityPublicId: created.publicId,
        entityType: "content.bank_logo_file",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return created;
    });
    return {
      height: row.height,
      mimeType: row.mimeType as CrmBankLogoUpload["mimeType"],
      publicId: row.publicId,
      url: `/media/bank-logos/${row.publicId}`,
      width: row.width
    };
  }

  async readBankLogo(publicId: string): Promise<{ content: Buffer; mimeType: string }> {
    const rows = await this.connection.database
      .select({ content: bankLogoFiles.content, mimeType: bankLogoFiles.mimeType })
      .from(bankLogoFiles)
      .where(eq(bankLogoFiles.publicId, publicId))
      .limit(1);
    if (rows[0] === undefined) throw new NotFoundException("Bank logo was not found.");
    return rows[0];
  }


  async listBankLogos(
    query?: string
  ): Promise<import("@bank-scanner/contracts/crm-catalog").CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmBankLogoFile>> {
    const db = this.connection.database;
    let baseQuery = db.select().from(bankLogoFiles);
    
    if (query) {
      baseQuery = baseQuery.where(sql`"original_name" ILIKE ${'%' + query + '%'}`) as any;
    }
    
    const rows = await baseQuery.orderBy(desc(bankLogoFiles.createdAt)).limit(500);
    
    if (rows.length === 0) return { items: [] };
    
    // Find related banks
    const logoIds = rows.map(r => r.id);
    const related = await db
      .select({ logoFileId: banks.logoFileId, name: banks.name })
      .from(banks)
      .where(inArray(banks.logoFileId, logoIds));
      
    const bankMap = new Map<string, string[]>();
    for (const r of related) {
      if (!r.logoFileId) continue;
      const idStr = r.logoFileId.toString();
      const list = bankMap.get(idStr) || [];
      list.push(r.name);
      bankMap.set(idStr, list);
    }
    
    return {
      items: rows.map((r) => ({
        publicId: r.publicId,
        originalName: r.originalName,
        mimeType: r.mimeType,
        byteSize: r.byteSize,
        width: r.width,
        height: r.height,
        createdAt: r.createdAt.toISOString(),
        relatedBanks: bankMap.get(r.id.toString()) || []
      }))
    };
  }

  async renameBankLogo(publicId: string, newName: string): Promise<void> {
    const rows = await this.connection.database
      .update(bankLogoFiles)
      .set({ originalName: newName })
      .where(eq(bankLogoFiles.publicId, publicId))
      .returning({ id: bankLogoFiles.id });
    if (rows.length === 0) throw new NotFoundException("Bank logo was not found.");
  }

  async deleteBankLogo(publicId: string): Promise<void> {
    await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .select({ id: bankLogoFiles.id })
        .from(bankLogoFiles)
        .where(eq(bankLogoFiles.publicId, publicId))
        .limit(1);
      
      const row = rows[0];
      if (row === undefined) throw new NotFoundException("Bank logo was not found.");
      const logoId = row.id;
      
      const related = await transaction
        .select({ id: banks.id })
        .from(banks)
        .where(eq(banks.logoFileId, logoId))
        .limit(1);
        
      if (related.length > 0) {
        throw new ConflictException("Невозможно удалить файл: он используется в карточке банка. Сначала удалите логотип из настроек банка.");
      }
      
      await transaction.execute(
        sql`DELETE FROM "content"."bank_logo_file" WHERE "id" = ${logoId}`
      );
    });
  }


  async uploadCommonFile(
    upload: { content: Buffer; fileName: string; mimeType: string },
    user: import("../auth/auth.types.js").CrmAuthContext
  ): Promise<{ publicId: string; url: string }> {
    const rows = await this.connection.database
      .insert(commonFiles)
      .values({
        content: upload.content,
        byteSize: upload.content.byteLength,
        mimeType: upload.mimeType,
        originalName: upload.fileName,
        createdBy: user.user.id
      })
      .returning({ publicId: commonFiles.publicId });
    if (rows[0] === undefined) throw new Error("Insert failed");
    return {
      publicId: rows[0].publicId,
      url: `/media/uploads/${rows[0].publicId}`
    };
  }

  async readCommonFile(publicId: string): Promise<{ content: Buffer; mimeType: string }> {
    const rows = await this.connection.database
      .select({ content: commonFiles.content, mimeType: commonFiles.mimeType })
      .from(commonFiles)
      .where(eq(commonFiles.publicId, publicId))
      .limit(1);
    const row = rows[0];
    if (row === undefined) throw new NotFoundException("File was not found.");
    return row;
  }

  async listCommonFiles(query?: string): Promise<import("@bank-scanner/contracts/crm-catalog").CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmCommonFile>> {
    const db = this.connection.database;
    let baseQuery = db.select().from(commonFiles);
    if (query) {
      baseQuery = baseQuery.where(sql`"original_name" ILIKE ${'%' + query + '%'}`) as any;
    }
    const rows = await baseQuery.orderBy(desc(commonFiles.createdAt)).limit(500);
    return {
      items: rows.map(r => ({
        publicId: r.publicId,
        originalName: r.originalName,
        mimeType: r.mimeType,
        byteSize: r.byteSize,
        createdAt: r.createdAt.toISOString()
      }))
    };
  }

  async renameCommonFile(publicId: string, newName: string): Promise<void> {
    const rows = await this.connection.database
      .update(commonFiles)
      .set({ originalName: newName })
      .where(eq(commonFiles.publicId, publicId))
      .returning({ id: commonFiles.id });
    if (rows.length === 0) throw new NotFoundException("File was not found.");
  }

  async deleteCommonFile(publicId: string): Promise<void> {
    await this.connection.database.execute(
      sql`DELETE FROM "content"."common_file" WHERE "public_id" = ${publicId}`
    );
  }

  async listBanks(): Promise<CrmListResponse<CrmBank>> {
    const rows = await this.connection.database
      .select()
      .from(banks)
      .where(isNull(banks.archivedAt))
      .orderBy(desc(banks.updatedAt))
      .limit(100);

    if (rows.length === 0) return { items: [] };

    const bankIds = rows.map(({ id }) => id);
    const depositCounts = await this.connection.database
        .select({ bankId: depositProducts.bankId, count: sql<number>`count(*)::integer` })
        .from(depositProducts)
        .where(and(inArray(depositProducts.bankId, bankIds), isNull(depositProducts.archivedAt)))
        .groupBy(depositProducts.bankId);
    const depositsByBank = new Map(
      depositCounts.map(({ bankId, count }) => [bankId.toString(), count])
    );
    
    return {
      items: rows.map((bank) =>
        bankView(bank, {
          depositProductCount: depositsByBank.get(bank.id.toString()) ?? 0,
          
        })
      )
    };
  }

  
  async listArchivedBanks(): Promise<CrmListResponse<CrmBank>> {
    const rows = await this.connection.database
      .select()
      .from(banks)
      .where(isNotNull(banks.archivedAt))
      .orderBy(desc(banks.updatedAt))
      .limit(100);

    if (rows.length === 0) return { items: [] };

    const bankIds = rows.map(({ id }) => id);
    const depositCounts = await this.connection.database
        .select({ bankId: depositProducts.bankId, count: sql<number>`count(*)::integer` })
        .from(depositProducts)
        .where(and(inArray(depositProducts.bankId, bankIds), isNull(depositProducts.archivedAt)))
        .groupBy(depositProducts.bankId);
    const depositsByBank = new Map(
      depositCounts.map(({ bankId, count }) => [bankId.toString(), count])
    );
    
    return {
      items: rows.map((bank) =>
        bankView(bank, {
          depositProductCount: depositsByBank.get(bank.id.toString()) ?? 0,
        })
      )
    };
  }

  async getBank(publicId: string): Promise<CrmBank> {
    const row = await this.findBank(publicId);

    if (row === undefined) {
      throw new NotFoundException("Bank was not found.");
    }

    return bankView(row, await this.countBankProducts(row.id));
  }

  async createBank(
    input: BankCreateInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmBank> {
    try {
      const row = await this.connection.database.transaction(async (transaction) => {
        const inserted = await transaction
          .insert(banks)
          .values({
            ...input,
            createdBy: auth.user.id,
            updatedBy: auth.user.id
          })
          .returning();
        const created = inserted[0];

        if (created === undefined) {
          throw new Error("Bank insert did not return a record.");
        }

        await transaction.insert(auditLogs).values({
          action: "catalog.bank.created",
          actorUserId: auth.user.id,
          afterState: bankView(created),
          entityId: created.id,
          entityPublicId: created.publicId,
          entityType: "catalog.bank",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });

        return created;
      });

      return bankView(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("An active bank already uses one of these identifiers.");
      }

      throw error;
    }
  }

  async updateBank(
    publicId: string,
    input: BankPatchInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmBank> {
    const before = await this.findBank(publicId);

    if (before === undefined) {
      throw new NotFoundException("Bank was not found.");
    }

    const { revision, ...changes } = input;
    const counts = await this.countBankProducts(before.id, true);

    try {
      const updated = await this.connection.database.transaction(async (transaction) => {
        const rows = await transaction
          .update(banks)
          .set({
            ...changes,
            revision: sql`${banks.revision} + 1`,
            updatedAt: new Date(),
            updatedBy: auth.user.id
          })
          .where(
            and(
              eq(banks.publicId, publicId),
              eq(banks.revision, revision),
              isNull(banks.archivedAt)
            )
          )
          .returning();
        const row = rows[0];

        if (row === undefined) {
          return undefined;
        }

        await transaction.insert(auditLogs).values({
          action: "catalog.bank.updated",
          actorUserId: auth.user.id,
          afterState: bankView(row, counts),
          beforeState: bankView(before, counts),
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "catalog.bank",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });

        return row;
      });

      if (updated === undefined) {
        throw new ConflictException("The bank was changed by another user. Reload and try again.");
      }

      return bankView(updated, counts);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("An active bank already uses one of these identifiers.");
      }

      throw error;
    }
  }

  async archiveBank(
    publicId: string,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmBank> {
    const before = await this.findBank(publicId);

    if (before === undefined) {
      throw new NotFoundException("Bank was not found.");
    }

    const counts = await this.countBankProducts(before.id);
    if (counts.depositProductCount > 0) {
      throw new ConflictException(
        "Archive the bank's deposit and investment products before archiving the bank."
      );
    }

    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(banks)
        .set({
          archivedAt: new Date(),
          revision: sql`${banks.revision} + 1`,
          status: "archived",
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(eq(banks.publicId, publicId), eq(banks.revision, revision), isNull(banks.archivedAt))
        )
        .returning();
      const row = rows[0];

      if (row !== undefined) {
        await transaction.insert(auditLogs).values({
          action: "catalog.bank.archived",
          actorUserId: auth.user.id,
          afterState: bankView(row, counts),
          beforeState: bankView(before, counts),
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "catalog.bank",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });
      }

      return row;
    });

    if (updated === undefined) {
      throw new ConflictException("The bank was changed by another user. Reload and try again.");
    }

    return bankView(updated, counts);
  }

  
  
  async restoreBank(
    publicId: string,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmBank> {
    const before = await this.findBank(publicId, true);

    if (before === undefined) {
      throw new NotFoundException("Bank was not found.");
    }

    const counts = await this.countBankProducts(before.id);

    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(banks)
        .set({
          archivedAt: null,
          revision: sql`${banks.revision} + 1`,
          status: "draft",
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(eq(banks.publicId, publicId), eq(banks.revision, revision), isNotNull(banks.archivedAt))
        )
        .returning();
      const row = rows[0];

      if (row !== undefined) {
        await transaction.insert(auditLogs).values({
          action: "catalog.bank.restored",
          actorUserId: auth.user.id,
          afterState: bankView(row, counts),
          beforeState: bankView(before, counts),
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "catalog.bank",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });
      }

      return row;
    });

    if (updated === undefined) {
      throw new ConflictException("The bank was changed by another user.");
    }
    
    return bankView(updated, counts);
  }

  async deleteBank(
    publicId: string,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<void> {
    const before = await this.findBank(publicId, true);

    if (before === undefined) {
      throw new NotFoundException("Bank was not found.");
    }

    await this.connection.database.transaction(async (transaction) => {
      // Cascading delete for all products of this bank
      const products = await transaction
        .select({ id: depositProducts.id })
        .from(depositProducts)
        .where(eq(depositProducts.bankId, before.id));
      const productIds = products.map(({ id }) => id);

      if (productIds.length > 0) {
        const offers = await transaction
          .select({ id: depositOffers.id })
          .from(depositOffers)
          .where(inArray(depositOffers.depositProductId, productIds));
        const offerIds = offers.map(({ id }) => id);

        if (offerIds.length > 0) {
          await transaction
            .update(consultationRequests)
            .set({ depositOfferId: null })
            .where(inArray(consultationRequests.depositOfferId, offerIds));
          
          await transaction.execute(
            sql`DELETE FROM "catalog"."deposit_offer_data_issue" WHERE "deposit_offer_id" IN (SELECT "id" FROM "catalog"."deposit_offer" WHERE "deposit_product_id" IN (SELECT "id" FROM "catalog"."deposit_product" WHERE "bank_id" = ${before.id}))`
          );
          await transaction.execute(
            sql`UPDATE "catalog"."deposit_offer" SET "current_published_version_id" = NULL WHERE "deposit_product_id" IN (SELECT "id" FROM "catalog"."deposit_product" WHERE "bank_id" = ${before.id})`
          );
          await transaction.execute(
            sql`DELETE FROM "catalog"."deposit_offer_version" WHERE "deposit_offer_id" IN (SELECT "id" FROM "catalog"."deposit_offer" WHERE "deposit_product_id" IN (SELECT "id" FROM "catalog"."deposit_product" WHERE "bank_id" = ${before.id}))`
          );
          await transaction.execute(
            sql`DELETE FROM "catalog"."deposit_offer" WHERE "deposit_product_id" IN (SELECT "id" FROM "catalog"."deposit_product" WHERE "bank_id" = ${before.id})`
          );
        }

        await transaction.execute(
          sql`DELETE FROM "catalog"."deposit_product" WHERE "bank_id" = ${before.id}`
        );
      }
      await transaction.insert(auditLogs).values({
        action: "catalog.bank.deleted",
        actorUserId: auth.user.id,
        beforeState: bankView(before, { depositProductCount: 0 }),
        entityId: before.id,
        entityPublicId: before.publicId,
        entityType: "catalog.bank",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });

      if (before.revision !== revision) {
        throw new ConflictException("Optimistic lock failed.");
      }

      await transaction.execute(
        sql`DELETE FROM "catalog"."bank" WHERE "id" = ${before.id}`
      );
    });
  }

  async listProducts(): Promise<CrmListResponse<CrmDepositProduct>> {
    const rows = await this.connection.database
      .select({ bankName: banks.name, bankPublicId: banks.publicId, product: depositProducts })
      .from(depositProducts)
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .where(isNull(depositProducts.archivedAt))
      .orderBy(asc(banks.name), asc(depositProducts.name))
      .limit(100);

    return {
      items: rows.map(({ bankName, bankPublicId, product }) =>
        productView(product, { name: bankName, publicId: bankPublicId })
      )
    };
  }

  async getProduct(publicId: string): Promise<CrmDepositProduct> {
    const result = await this.findProduct(publicId);

    if (result === undefined) {
      throw new NotFoundException("Deposit product was not found.");
    }

    return productView(result.product, result.bank);
  }

  async createProduct(
    input: ProductCreateInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositProduct> {
    const bankRows = await this.connection.database
      .select({ id: banks.id, name: banks.name, publicId: banks.publicId })
      .from(banks)
      .where(and(eq(banks.publicId, input.bankPublicId), isNull(banks.archivedAt)))
      .limit(1);
    const bank = bankRows[0];

    if (bank === undefined) {
      throw new NotFoundException("The selected bank was not found.");
    }

    try {
      const created = await this.connection.database.transaction(async (transaction) => {
        const rows = await transaction
          .insert(depositProducts)
          .values({
            bankId: bank.id,
            createdBy: auth.user.id,
            description: input.description,
            externalCode: input.externalCode,
            name: input.name,
            productType: input.productType,
            seoDescription: input.seoDescription,
            seoTitle: input.seoTitle,
            slug: input.slug,
            status: input.status,
            updatedBy: auth.user.id
          })
          .returning();
        const row = rows[0];

        if (row === undefined) {
          throw new Error("Deposit product insert did not return a record.");
        }

        const view = productView(row, bank);
        await transaction.insert(auditLogs).values({
          action: "catalog.product.created",
          actorUserId: auth.user.id,
          afterState: view,
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "catalog.deposit_product",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });

        return view;
      });

      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("This bank already has a product with that identifier.");
      }

      throw error;
    }
  }

  async updateProduct(
    publicId: string,
    input: ProductPatchInput,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositProduct> {
    const before = await this.findProduct(publicId);

    if (before === undefined) {
      throw new NotFoundException("Deposit product was not found.");
    }

    const { revision, ...changes } = input;

    try {
      const updated = await this.connection.database.transaction(async (transaction) => {
        const rows = await transaction
          .update(depositProducts)
          .set({
            ...changes,
            revision: sql`${depositProducts.revision} + 1`,
            updatedAt: new Date(),
            updatedBy: auth.user.id
          })
          .where(
            and(
              eq(depositProducts.publicId, publicId),
              eq(depositProducts.revision, revision),
              isNull(depositProducts.archivedAt)
            )
          )
          .returning();
        const row = rows[0];

        if (row === undefined) {
          return undefined;
        }

        const view = productView(row, before.bank);
        await transaction.insert(auditLogs).values({
          action: "catalog.product.updated",
          actorUserId: auth.user.id,
          afterState: view,
          beforeState: productView(before.product, before.bank),
          entityId: row.id,
          entityPublicId: row.publicId,
          entityType: "catalog.deposit_product",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });

        return view;
      });

      if (updated === undefined) {
        throw new ConflictException(
          "The deposit product was changed by another user. Reload and try again."
        );
      }

      return updated;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("This bank already has a product with that identifier.");
      }

      throw error;
    }
  }

  async archiveProduct(
    publicId: string,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<CrmDepositProduct> {
    const before = await this.findProduct(publicId);

    if (before === undefined) {
      throw new NotFoundException("Deposit product was not found.");
    }

    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(depositProducts)
        .set({
          archivedAt: new Date(),
          revision: sql`${depositProducts.revision} + 1`,
          status: "archived",
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(depositProducts.publicId, publicId),
            eq(depositProducts.revision, revision),
            isNull(depositProducts.archivedAt)
          )
        )
        .returning();
      const row = rows[0];

      if (row === undefined) {
        return undefined;
      }

      const view = productView(row, before.bank);
      await transaction.insert(auditLogs).values({
        action: "catalog.product.archived",
        actorUserId: auth.user.id,
        afterState: view,
        beforeState: productView(before.product, before.bank),
        entityId: row.id,
        entityPublicId: row.publicId,
        entityType: "catalog.deposit_product",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });

      return view;
    });

    if (updated === undefined) {
      throw new ConflictException(
        "The deposit product was changed by another user. Reload and try again."
      );
    }

    return updated;
  }

  async deleteProduct(
    publicId: string,
    revision: bigint,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<void> {
    const before = await this.findProduct(publicId, true);
    if (before === undefined) throw new NotFoundException("Deposit product was not found.");
    if (before.product.revision !== revision) {
      throw new ConflictException("The deposit product was changed by another user.");
    }
    await this.connection.database.transaction(async (transaction) => {
      const offers = await transaction
        .select({ id: depositOffers.id })
        .from(depositOffers)
        .where(eq(depositOffers.depositProductId, before.product.id));
      const offerIds = offers.map(({ id }) => id);
      await transaction.insert(auditLogs).values({
        action: "catalog.product.deleted",
        actorUserId: auth.user.id,
        beforeState: productView(before.product, before.bank),
        entityId: before.product.id,
        entityPublicId: before.product.publicId,
        entityType: "catalog.deposit_product",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      if (offerIds.length > 0) {
        await transaction
          .update(consultationRequests)
          .set({
            depositOfferId: null,
            revision: sql`${consultationRequests.revision} + 1`,
            updatedAt: new Date()
          })
          .where(inArray(consultationRequests.depositOfferId, offerIds));
        await transaction
          .delete(depositOfferDataIssues)
          .where(inArray(sql`deposit_offer_id`, offerIds));
        await transaction
          .update(depositOffers)
          .set({ currentPublishedVersionId: null })
          .where(inArray(depositOffers.id, offerIds));
        await transaction
          .delete(depositOfferVersions)
          .where(inArray(sql`deposit_offer_id`, offerIds));
        await transaction.delete(depositOffers).where(inArray(sql`id`, offerIds));
      }
      const deleted = await transaction
        .delete(depositProducts)
        .where(
          and(eq(sql`id`, before.product.id), eq(sql`revision`, revision))
        )
        .returning({ id: sql`id` });
      if (deleted[0] === undefined) {
        throw new ConflictException("The deposit product was changed by another user.");
      }
    });
  }

  private async findBank(publicId: string, includeArchived = false): Promise<typeof banks.$inferSelect | undefined> {
    const rows = await this.connection.database
      .select()
      .from(banks)
      .where(and(eq(banks.publicId, publicId), includeArchived ? undefined : isNull(banks.archivedAt)))
      .limit(1);

    return rows[0];
  }

  private async countBankProducts(bankId: bigint, includeArchived = false): Promise<BankProductCounts> {
    const depositRows = await this.connection.database
        .select({ count: sql<number>`count(*)::integer` })
        .from(depositProducts)
        .where(and(eq(depositProducts.bankId, bankId), includeArchived ? undefined : isNull(depositProducts.archivedAt)));

    return {
      depositProductCount: depositRows[0]?.count ?? 0,
      
    };
  }

  private async findProduct(publicId: string, includeArchived = false): Promise<
    | {
        bank: { name: string; publicId: string };
        product: typeof depositProducts.$inferSelect;
      }
    | undefined
  > {
    const rows = await this.connection.database
      .select({ bankName: banks.name, bankPublicId: banks.publicId, product: depositProducts })
      .from(depositProducts)
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .where(and(eq(depositProducts.publicId, publicId), isNull(depositProducts.archivedAt)))
      .limit(1);
    const row = rows[0];

    return row === undefined
      ? undefined
      : {
          bank: { name: row.bankName, publicId: row.bankPublicId },
          product: row.product
        };
  }
}
