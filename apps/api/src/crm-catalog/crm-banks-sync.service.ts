import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { eq, isNull, sql } from "drizzle-orm";

import type { CrmAuthContext } from "../auth/auth.types.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { banks } from "@bank-scanner/database/schema";

@Injectable()
export class CrmBanksSyncService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection) {}

  async exportBanks() {
    const rows = await this.connection.database
      .select()
      .from(banks)
      .where(isNull(banks.archivedAt));

    return rows.map((b) => ({
      publicId: b.publicId,
      slug: b.slug,
      name: b.name,
      shortName: b.shortName,
      legalName: b.legalName,
      websiteUrl: b.websiteUrl,
      logoUrl: b.logoUrl,
      logoFileId: b.logoFileId,
      rating: b.rating,
      description: b.description,
      isDepositInsuranceMember: b.isDepositInsuranceMember,
      status: b.status,
      checkedAt: b.checkedAt,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
    }));
  }

  async importBanks(data: any, auth: CrmAuthContext) {
    return this.connection.database.transaction(async (tx) => {
      try {
        let updatedCount = 0;
        let createdCount = 0;
        const items = Array.isArray(data) ? data : data?.items ?? [];

        for (const item of items) {
          if (!item.name || !item.slug) continue;

          let existingBank = null;
          if (item.publicId) {
            const rows = await tx
              .select()
              .from(banks)
              .where(eq(banks.publicId, item.publicId))
              .limit(1);
            existingBank = rows[0];
          }
          if (!existingBank && item.slug) {
            const rows = await tx
              .select()
              .from(banks)
              .where(eq(banks.slug, item.slug))
              .limit(1);
            existingBank = rows[0];
          }

          if (existingBank) {
            // Update
            await tx
              .update(banks)
              .set({
                publicId: item.publicId || undefined,
                slug: item.slug,
                name: item.name,
                shortName: item.shortName ?? null,
                legalName: item.legalName ?? null,
                websiteUrl: item.websiteUrl ?? null,
                logoUrl: item.logoUrl ?? null,
                rating: item.rating ? String(item.rating) : null,
                description: item.description ?? null,
                isDepositInsuranceMember: item.isDepositInsuranceMember ?? null,
                status: item.status === "active" ? "active" : "draft",
                checkedAt: item.checkedAt ? new Date(item.checkedAt) : null,
                revision: sql`${banks.revision} + 1`,
                archivedAt: null,
                updatedAt: new Date(),
                updatedBy: auth.user.id,
              })
              .where(eq(banks.id, existingBank.id));
            updatedCount++;
          } else {
            // Create
            await tx
              .insert(banks)
              .values({
                slug: item.slug,
                name: item.name,
                shortName: item.shortName ?? null,
                legalName: item.legalName ?? null,
                websiteUrl: item.websiteUrl ?? null,
                logoUrl: item.logoUrl ?? null,
                rating: item.rating ? String(item.rating) : null,
                description: item.description ?? null,
                isDepositInsuranceMember: item.isDepositInsuranceMember ?? null,
                status: item.status === "active" ? "active" : "draft",
                checkedAt: item.checkedAt ? new Date(item.checkedAt) : null,
                createdBy: auth.user.id,
                updatedBy: auth.user.id,
              });
            createdCount++;
          }
        }
        return { success: true, updatedCount, createdCount };
      } catch (err: any) {
        throw new HttpException(
          err.message || "Database error during import",
          HttpStatus.BAD_REQUEST
        );
      }
    });
  }
}
