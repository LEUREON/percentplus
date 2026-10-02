import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit
} from "@nestjs/common";
import { and, eq, isNull, ne } from "drizzle-orm";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  depositOffers,
  depositOfferVersions,
  interestRateBands,
  productEditorDrafts,
  siteSettings
} from "@bank-scanner/database/schema";
import type { ProductEditorValues, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { headlineRate } from "@bank-scanner/contracts/product-editor-public";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";

export function parseCbrKeyRateHtml(html: string): { asOf: string; value: number } | null {
  const clean = (v: string) => v.replace(/<[^>]+>/g, "").replace(/&nbsp;/gi, " ").trim();
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) =>
    [...match[1]!.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => clean(m[1]!))
  );
  for (const row of rows) {
    const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec((row[0] || "").trim());
    const asOf = match ? `${match[3]}-${match[2]}-${match[1]}` : null;
    const parsedVal = Number((row[1] || "").replace(/\s/g, "").replace(",", "."));
    if (asOf && Number.isFinite(parsedVal) && parsedVal >= 0 && parsedVal <= 100) {
      return { asOf, value: parsedVal };
    }
  }
  return null;
}

@Injectable()
export class CbrRateSyncService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(CbrRateSyncService.name);
  private syncTimer: NodeJS.Timeout | undefined;
  private isSyncing = false;

  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  onModuleInit(): void {
    // Schedule initial sync 5 seconds after startup
    setTimeout(() => {
      void this.syncCbrRates().catch((err) => {
        this.logger.error(`Initial CBR rate sync failed: ${err.message}`);
      });
    }, 5_000);

    // Schedule hourly periodic sync (every 60 minutes)
    this.syncTimer = setInterval(() => {
      void this.syncCbrRates().catch((err) => {
        this.logger.error(`Periodic CBR rate sync failed: ${err.message}`);
      });
    }, 3_600_000);
  }

  onApplicationShutdown(): void {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = undefined;
    }
  }

  /**
   * Fetches the current key rate from site-settings override (if set) or official CBR website.
   */
  async getCurrentKeyRate(): Promise<{ asOf: string; value: number; isOverride: boolean } | null> {
    // 1. Check siteSettings override
    try {
      const [settings] = await this.connection.database
        .select()
        .from(siteSettings)
        .where(eq(siteSettings.key, "primary"))
        .limit(1);

      const features = (settings?.features ?? {}) as Record<string, unknown>;
      if (
        features.cbrKeyRateOverride !== null &&
        features.cbrKeyRateOverride !== undefined &&
        features.cbrKeyRateOverride !== ""
      ) {
        const override = Number(features.cbrKeyRateOverride);
        if (Number.isFinite(override) && override >= 0 && override <= 100) {
          return {
            asOf: new Date().toISOString().slice(0, 10),
            value: override,
            isOverride: true
          };
        }
      }
    } catch (err: any) {
      this.logger.warn(`Failed to read site-settings for CBR override: ${err.message}`);
    }

    // 2. Fetch live rate from cbr.ru
    try {
      const response = await fetch("https://www.cbr.ru/hd_base/KeyRate/", {
        signal: AbortSignal.timeout(6000),
        headers: {
          "User-Agent": "ProcentPlus-RateSync/1.0 (+https://procentplus.ru)"
        }
      });
      if (response.ok) {
        const html = await response.text();
        const parsed = parseCbrKeyRateHtml(html);
        if (parsed) {
          return { ...parsed, isOverride: false };
        }
      }
    } catch (err: any) {
      this.logger.warn(`Failed to fetch key rate from cbr.ru: ${err.message}`);
    }

    return null;
  }

  /**
   * Synchronizes all CBR-linked deposit products and published offer bands.
   */
  async syncCbrRates(): Promise<{
    keyRate: number | null;
    asOf: string | null;
    isOverride: boolean;
    updatedDrafts: number;
    updatedVersions: number;
    updatedBands: number;
  }> {
    if (this.isSyncing) {
      return {
        keyRate: null,
        asOf: null,
        isOverride: false,
        updatedDrafts: 0,
        updatedVersions: 0,
        updatedBands: 0
      };
    }

    this.isSyncing = true;
    try {
      const market = await this.getCurrentKeyRate();
      if (!market || !Number.isFinite(market.value)) {
        this.logger.warn("Skipping CBR sync: unable to determine key rate.");
        return {
          keyRate: null,
          asOf: null,
          isOverride: false,
          updatedDrafts: 0,
          updatedVersions: 0,
          updatedBands: 0
        };
      }

      const keyRate = market.value;
      let updatedDrafts = 0;
      let updatedVersions = 0;
      let updatedBands = 0;

      await this.connection.database.transaction(async (tx) => {
        const now = new Date();

        // 1. Update productEditorDrafts
        const drafts = await tx
          .select()
          .from(productEditorDrafts)
          .where(ne(productEditorDrafts.status, "deleted"));

        for (const draft of drafts) {
          const values = draft.values as ProductEditorValues;
          if (!values || !Array.isArray(values.rates)) continue;

          let draftModified = false;
          for (const row of values.rates) {
            const isCbr =
              row.durationMode === "cbr" ||
              (row.cbrOffset !== null &&
                row.cbrOffset !== undefined &&
                row.durationMode !== "periods" &&
                row.durationMode !== "custom");
            if (!isCbr) continue;

            const offset = Number(row.cbrOffset ?? 0);
            const expectedRate = Math.max(0, Math.round((keyRate + offset) * 1000) / 1000);

            if (row.ratePercent !== expectedRate) {
              row.ratePercent = expectedRate;
              draftModified = true;
            }
          }

          if (draftModified) {
            updatedDrafts++;
            await tx
              .update(productEditorDrafts)
              .set({
                values,
                updatedAt: now
              })
              .where(eq(productEditorDrafts.publicId, draft.publicId));
          }
        }

        // 2. Update active published versions and their bands
        const publishedVersions = await tx
          .select({
            id: depositOfferVersions.id,
            extraConditions: depositOfferVersions.extraConditions
          })
          .from(depositOfferVersions)
          .where(
            and(
              eq(depositOfferVersions.publicationStatus, "published"),
              isNull(depositOfferVersions.validTo)
            )
          );

        for (const version of publishedVersions) {
          const extra = (version.extraConditions ?? {}) as Record<string, unknown>;
          const values = extra.editorValues as ProductEditorValues | undefined;
          if (!values || !Array.isArray(values.rates)) continue;

          let versionModified = false;
          const modifiedRowRates: { id: string; newRate: number }[] = [];

          for (const row of values.rates) {
            const isCbr =
              row.durationMode === "cbr" ||
              (row.cbrOffset !== null &&
                row.cbrOffset !== undefined &&
                row.durationMode !== "periods" &&
                row.durationMode !== "custom");
            if (!isCbr) continue;

            const offset = Number(row.cbrOffset ?? 0);
            const expectedRate = Math.max(0, Math.round((keyRate + offset) * 1000) / 1000);

            if (row.ratePercent !== expectedRate) {
              row.ratePercent = expectedRate;
              modifiedRowRates.push({ id: row.id, newRate: expectedRate });
              versionModified = true;
            }
          }

          if (versionModified) {
            updatedVersions++;

            // Update extraConditions on version
            await tx
              .update(depositOfferVersions)
              .set({
                extraConditions: {
                  ...extra,
                  editorValues: values
                },
                updatedAt: now
              })
              .where(eq(depositOfferVersions.id, version.id));

            // Update interestRateBands nominalRate for modified rows
            for (const item of modifiedRowRates) {
              const res = await tx
                .update(interestRateBands)
                .set({
                  nominalRate: String(item.newRate),
                  updatedAt: now
                })
                .where(
                  and(
                    eq(interestRateBands.offerVersionId, version.id),
                    eq(interestRateBands.conditionGroup, item.id)
                  )
                );
              updatedBands++;
            }
          }
        }
      });

      if (updatedDrafts > 0 || updatedVersions > 0) {
        this.logger.log(
          `CBR auto-sync finished: key rate is ${keyRate}% (${market.isOverride ? "manual override" : "cbr.ru"}). ` +
            `Updated ${updatedDrafts} drafts, ${updatedVersions} published versions, ${updatedBands} bands.`
        );
      }

      return {
        keyRate,
        asOf: market.asOf,
        isOverride: market.isOverride,
        updatedDrafts,
        updatedVersions,
        updatedBands
      };
    } finally {
      this.isSyncing = false;
    }
  }
}
