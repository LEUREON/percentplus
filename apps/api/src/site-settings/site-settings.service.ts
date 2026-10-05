import { ConflictException, Inject, Injectable, Optional } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { CbrRateSyncService } from "../crm-catalog/cbr-rate-sync.service.js";
import type {
  PublicSiteSettings,
  SiteAdvertisingSettings,
  SiteAiAccessSettings,
  SiteAnalyticsSettings,
  SiteSeoSettings,
  SiteSettings,
  SiteSettingsUpdateRequest
} from "@bank-scanner/contracts/site-settings";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { auditLogs, siteSettings } from "@bank-scanner/database/schema";

import type { CrmAuthContext } from "../auth/auth.types.js";
import { currentBrandSeo, currentBrandText } from "./site-branding.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import {
  defaultSiteAdvertisingSettings,
  defaultSiteAiAccessSettings,
  defaultSiteAnalyticsSettings,
  defaultSiteFeaturesSettings,
  defaultSiteSeoSettings
} from "./site-settings.defaults.js";

interface MutationMetadata {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
}

type SettingRow = typeof siteSettings.$inferSelect;

function jsonRecord(value: object): Record<string, unknown> {
  return value as unknown as Record<string, unknown>;
}

function view(row: SettingRow): SiteSettings {
  return {
    advertising: row.advertising as unknown as SiteAdvertisingSettings,
    aiAccess: {
      ...(row.aiAccess as unknown as SiteAiAccessSettings),
      summary: currentBrandText((row.aiAccess as unknown as SiteAiAccessSettings).summary)
    },
    analytics: row.analytics as unknown as SiteAnalyticsSettings,
    features: {
      ...defaultSiteFeaturesSettings,
      ...Object.fromEntries(
        Object.entries(row.features).filter(([key]) =>
          Object.hasOwn(defaultSiteFeaturesSettings, key)
        )
      )
    },
    publicId: row.publicId,
    revision: row.revision.toString(),
    seo: currentBrandSeo(row.seo as unknown as SiteSeoSettings),
    updatedAt: row.updatedAt.toISOString()
  };
}

@Injectable()
export class SiteSettingsService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection,
    @Optional()
    @Inject(CbrRateSyncService)
    private readonly cbrRateSyncService?: CbrRateSyncService
  ) {}

  private async getOrCreate(): Promise<SettingRow> {
    const rows = await this.connection.database
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, "primary"))
      .limit(1);
    const existing = rows[0];
    if (existing !== undefined) return existing;

    const inserted = await this.connection.database
      .insert(siteSettings)
      .values({
        advertising: jsonRecord(defaultSiteAdvertisingSettings),
        aiAccess: jsonRecord(defaultSiteAiAccessSettings),
        analytics: jsonRecord(defaultSiteAnalyticsSettings),
        features: jsonRecord(defaultSiteFeaturesSettings),
        key: "primary",
        seo: jsonRecord(defaultSiteSeoSettings)
      })
      .onConflictDoNothing()
      .returning();
    if (inserted[0] !== undefined) return inserted[0];

    const concurrent = await this.connection.database
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, "primary"))
      .limit(1);
    if (concurrent[0] === undefined) throw new Error("Site settings could not be initialized.");
    return concurrent[0];
  }

  async get(): Promise<SiteSettings> {
    return view(await this.getOrCreate());
  }

  async getPublic(): Promise<PublicSiteSettings> {
    const settings = await this.get();
    return {
      advertising: settings.advertising,
      aiAccess: settings.aiAccess,
      analytics: settings.analytics,
      features: settings.features,
      seo: settings.seo,
      updatedAt: settings.updatedAt
    };
  }

  async update(
    input: SiteSettingsUpdateRequest,
    auth: CrmAuthContext,
    metadata: MutationMetadata
  ): Promise<SiteSettings> {
    const before = await this.getOrCreate();
    const revision = BigInt(input.revision);
    const updated = await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .update(siteSettings)
        .set({
          advertising: jsonRecord(input.advertising),
          aiAccess: jsonRecord(input.aiAccess),
          analytics: jsonRecord(input.analytics),
          features: jsonRecord(input.features),
          revision: sql`${siteSettings.revision} + 1`,
          seo: jsonRecord(input.seo),
          updatedAt: new Date(),
          updatedBy: auth.user.id
        })
        .where(
          and(
            eq(siteSettings.key, "primary"),
            eq(siteSettings.publicId, before.publicId),
            eq(siteSettings.revision, revision)
          )
        )
        .returning();
      const row = rows[0];
      if (row === undefined) return undefined;

      await transaction.insert(auditLogs).values({
        action: "content.site_settings.updated",
        actorUserId: auth.user.id,
        afterState: view(row),
        beforeState: view(before),
        entityId: row.id,
        entityPublicId: row.publicId,
        entityType: "content.site_setting",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        userAgent: metadata.userAgent
      });
      return row;
    });

    if (updated === undefined) {
      throw new ConflictException("Настройки уже изменил другой администратор. Обновите страницу.");
    }
    if (this.cbrRateSyncService) {
      void this.cbrRateSyncService.syncCbrRates().catch(() => {});
    }
    return view(updated);
  }
}
