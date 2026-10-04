import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type {
  AiAuditLogEntry,
  AiAuditorSchedule,
  AiAuditorSettings,
  AiAuditRunRecord,
  AiAuditStatusResponse,
  AiAuditVerdict,
  DepositAiConfig,
  TestConnectionRequest,
  TestConnectionResponse,
  UpdateDepositAiConfigRequest,
  VerifySingleDepositRequest
} from "@bank-scanner/contracts/ai-rate-auditor";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  banks,
  commonFiles,
  depositOffers,
  depositOfferVersions,
  depositProducts,
  interestRateBands,
  siteSettings
} from "@bank-scanner/database/schema";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { DocumentParserService, type ParsedDocumentResult } from "./document-parser.service.js";
import { GeminiClientService } from "./gemini-client.service.js";

const DEFAULT_SETTINGS: AiAuditorSettings = {
  provider: "gemini",
  apiKey: "",
  baseUrl: "https://generativelanguage.googleapis.com",
  model: "gemini-2.0-flash",
  temperature: 0.1,
  schedule: {
    enabled: false,
    frequency: "daily",
    daysOfWeek: [1, 2, 3, 4, 5],
    dayOfMonth: 1,
    timeOfDay: "04:00"
  },
  defaultPrompt:
    "Проверь базовую процентную ставку по вкладу на официальном сайте или в тарифах банка. Не учитывай промо-надбавки за новые деньги или подписки, если не указано иное.",
  autoUpdateDrafts: false
};

interface StoredAuditorData {
  settings?: AiAuditorSettings;
  depositConfigs?: Record<
    string,
    {
      customPrompt?: string;
      sourceUrl?: string;
      fileId?: string | null;
      fileName?: string | null;
      enabled?: boolean;
      lastVerifiedAt?: string | null;
      lastStatus?: "matched" | "mismatch" | "error" | "not_checked";
      lastResult?: AiAuditVerdict | null;
    }
  >;
  history?: AiAuditRunRecord[];
  logs?: AiAuditLogEntry[];
  lastRunAt?: string | null;
  lastScheduledRunDateKey?: string;
}

@Injectable()
export class AiRateAuditorService {
  private readonly logger = new Logger(AiRateAuditorService.name);

  // Active run state for live polling
  private activeRun: {
    runId: string;
    total: number;
    completed: number;
    matched: number;
    mismatched: number;
    errors: number;
    currentProduct?: string;
  } | null = null;

  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection,
    @Inject(DocumentParserService)
    private readonly documentParser: DocumentParserService,
    @Inject(GeminiClientService)
    private readonly geminiClient: GeminiClientService
  ) {}

  async getLastScheduledRunDateKey(): Promise<string | null> {
    const data = await this.loadStoredData();
    return data.lastScheduledRunDateKey ?? null;
  }

  async setLastScheduledRunDateKey(dateKey: string): Promise<void> {
    await this.saveStoredData({ lastScheduledRunDateKey: dateKey });
  }

  /**
   * Read stored auditor state from database
   */
  private async loadStoredData(): Promise<StoredAuditorData> {
    const rows = await this.connection.database
      .select({ features: siteSettings.features })
      .from(siteSettings)
      .where(eq(siteSettings.key, "primary"))
      .limit(1);

    if (rows.length === 0 || !rows[0]?.features) {
      return {};
    }

    const feats = rows[0].features as Record<string, unknown>;
    return (feats.aiRateAuditor as StoredAuditorData) ?? {};
  }

  /**
   * Persist auditor state into database siteSettings.features.aiRateAuditor
   */
  private async saveStoredData(data: Partial<StoredAuditorData>): Promise<void> {
    const existing = await this.loadStoredData();
    const merged: StoredAuditorData = {
      ...existing,
      ...data
    };

    // Keep max 40 history records and max 300 logs
    if (merged.history && merged.history.length > 40) {
      merged.history = merged.history.slice(0, 40);
    }
    if (merged.logs && merged.logs.length > 300) {
      merged.logs = merged.logs.slice(0, 300);
    }

    await this.connection.database
      .update(siteSettings)
      .set({
        features: sql`jsonb_set(
          COALESCE(${siteSettings.features}, '{}'::jsonb),
          '{aiRateAuditor}',
          ${JSON.stringify(merged)}::jsonb
        )`,
        updatedAt: new Date()
      })
      .where(eq(siteSettings.key, "primary"));
  }

  /**
   * Add a log entry
   */
  private async logEntry(
    level: "info" | "warn" | "error",
    message: string,
    context?: Record<string, unknown>
  ): Promise<void> {
    this.logger.log(`[${level.toUpperCase()}] ${message}`);
    const entry: AiAuditLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      context
    };

    const data = await this.loadStoredData();
    const logs = [entry, ...(data.logs ?? [])].slice(0, 300);
    await this.saveStoredData({ logs });
  }

  /**
   * Get all deposits from the database joined with their latest versions & rates
   */
  private async fetchAllDeposits(): Promise<
    Array<{
      offerPublicId: string;
      productPublicId: string;
      bankName: string;
      productName: string;
      slug: string;
      versionSourceUrl: string | null;
      minAmount: string | null;
      minTermDays: number | null;
      maxTermDays: number | null;
      headlineRate: number | null;
    }>
  > {
    const db = this.connection.database;

    const rows = await db
      .select({
        offerPublicId: depositOffers.publicId,
        productPublicId: depositProducts.publicId,
        bankName: banks.name,
        productName: depositProducts.name,
        slug: depositOffers.slug,
        versionId: depositOfferVersions.id,
        sourceUrl: depositOfferVersions.sourceUrl,
        minAmount: depositOfferVersions.minAmount,
        minTermDays: depositOfferVersions.minTermDays,
        maxTermDays: depositOfferVersions.maxTermDays
      })
      .from(depositOffers)
      .innerJoin(depositProducts, eq(depositOffers.depositProductId, depositProducts.id))
      .innerJoin(banks, eq(depositProducts.bankId, banks.id))
      .leftJoin(
        depositOfferVersions,
        eq(depositOffers.currentPublishedVersionId, depositOfferVersions.id)
      )
      .where(
        and(
          isNull(depositOffers.archivedAt),
          isNull(depositProducts.archivedAt),
          isNull(banks.archivedAt)
        )
      )
      .orderBy(banks.name, depositProducts.name);

    // Collect headline rates for each version
    const results = [];
    for (const row of rows) {
      let headlineRate: number | null = null;
      if (row.versionId) {
        const bands = await db
          .select({ nominalRate: interestRateBands.nominalRate })
          .from(interestRateBands)
          .where(eq(interestRateBands.offerVersionId, row.versionId))
          .orderBy(desc(interestRateBands.nominalRate))
          .limit(1);

        if (bands.length > 0 && bands[0]?.nominalRate) {
          headlineRate = parseFloat(bands[0].nominalRate);
        }
      }

      results.push({
        offerPublicId: row.offerPublicId,
        productPublicId: row.productPublicId,
        bankName: row.bankName,
        productName: row.productName,
        slug: row.slug,
        versionSourceUrl: row.sourceUrl,
        minAmount: row.minAmount,
        minTermDays: row.minTermDays,
        maxTermDays: row.maxTermDays,
        headlineRate
      });
    }

    return results;
  }

  /**
   * Get full status: settings, deposits, history, stats, logs
   */
  async getStatus(): Promise<AiAuditStatusResponse> {
    const data = await this.loadStoredData();
    const settings: AiAuditorSettings = {
      ...DEFAULT_SETTINGS,
      ...(data.settings ?? {})
    };

    const rawDeposits = await this.fetchAllDeposits();
    const savedConfigs = data.depositConfigs ?? {};

    const deposits: DepositAiConfig[] = rawDeposits.map((d) => {
      const cfg = savedConfigs[d.offerPublicId];
      return {
        offerPublicId: d.offerPublicId,
        productPublicId: d.productPublicId,
        bankName: d.bankName,
        productName: d.productName,
        slug: d.slug,
        sourceUrl: cfg?.sourceUrl ?? d.versionSourceUrl ?? "",
        fileId: cfg?.fileId ?? null,
        fileName: cfg?.fileName ?? null,
        customPrompt: cfg?.customPrompt ?? "",
        enabled: cfg?.enabled ?? true,
        currentRate: d.headlineRate,
        minAmount: d.minAmount,
        minTermDays: d.minTermDays,
        maxTermDays: d.maxTermDays,
        lastVerifiedAt: cfg?.lastVerifiedAt ?? null,
        lastStatus: cfg?.lastStatus ?? "not_checked",
        lastResult: cfg?.lastResult ?? null
      };
    });

    let matched = 0;
    let mismatched = 0;
    let errors = 0;
    let notChecked = 0;

    for (const dep of deposits) {
      if (dep.lastStatus === "matched") matched++;
      else if (dep.lastStatus === "mismatch") mismatched++;
      else if (dep.lastStatus === "error") errors++;
      else notChecked++;
    }

    const nextRun = this.calculateNextRunTime(settings.schedule);

    return {
      settings,
      scheduleStatus: {
        nextRunAt: nextRun ? nextRun.toISOString() : null,
        lastRunAt: data.lastRunAt ?? null,
        isRunning: this.activeRun !== null,
        currentRunId: this.activeRun?.runId ?? null
      },
      stats: {
        totalConfigured: deposits.length,
        matched,
        mismatched,
        errors,
        notChecked
      },
      history: data.history ?? [],
      deposits,
      recentLogs: data.logs ?? []
    };
  }

  /**
   * Update auditor settings
   */
  async updateSettings(newSettings: Partial<AiAuditorSettings>): Promise<AiAuditorSettings> {
    const data = await this.loadStoredData();
    const merged: AiAuditorSettings = {
      ...DEFAULT_SETTINGS,
      ...(data.settings ?? {}),
      ...newSettings
    };

    await this.saveStoredData({ settings: merged });
    await this.logEntry("info", "Настройки ИИ анализа успешно обновлены", {
      provider: merged.provider,
      model: merged.model,
      scheduleEnabled: merged.schedule.enabled
    });

    return merged;
  }

  /**
   * Test connection
   */
  async testConnection(req: TestConnectionRequest): Promise<TestConnectionResponse> {
    const res = await this.geminiClient.testConnection(req);
    await this.logEntry(
      res.success ? "info" : "warn",
      `Проверка подключения к ${req.provider}: ${res.success ? "Успешно" : res.message}`,
      { latencyMs: res.latencyMs, error: res.error }
    );
    return res;
  }

  /**
   * Update configuration for a specific deposit
   */
  async updateDepositConfig(
    offerPublicId: string,
    req: UpdateDepositAiConfigRequest
  ): Promise<DepositAiConfig> {
    const data = await this.loadStoredData();
    const configs = data.depositConfigs ?? {};
    const existing = configs[offerPublicId] ?? {};

    configs[offerPublicId] = {
      ...existing,
      ...(req.customPrompt !== undefined ? { customPrompt: req.customPrompt } : {}),
      ...(req.sourceUrl !== undefined ? { sourceUrl: req.sourceUrl } : {}),
      ...(req.fileId !== undefined ? { fileId: req.fileId } : {}),
      ...(req.fileName !== undefined ? { fileName: req.fileName } : {}),
      ...(req.enabled !== undefined ? { enabled: req.enabled } : {})
    };

    await this.saveStoredData({ depositConfigs: configs });
    await this.logEntry("info", `Обновлены параметры ИИ анализа для вклада (${offerPublicId})`);

    const status = await this.getStatus();
    const found = status.deposits.find((d: DepositAiConfig) => d.offerPublicId === offerPublicId);
    if (!found) throw new NotFoundException("Вклад не найден");
    return found;
  }

  /**
   * Verify a single deposit immediately
   */
  async verifySingleDeposit(req: VerifySingleDepositRequest): Promise<AiAuditVerdict> {
    const status = await this.getStatus();
    const deposit = status.deposits.find((d: DepositAiConfig) => d.offerPublicId === req.offerPublicId);
    if (!deposit) {
      throw new NotFoundException("Вклад не найден");
    }

    const settings = status.settings;
    const sourceUrl = req.sourceUrl ?? deposit.sourceUrl;
    const fileId = req.fileId ?? deposit.fileId;
    const customPrompt = req.customPrompt ?? deposit.customPrompt;

    await this.logEntry(
      "info",
      `Запуск проверки вклада: ${deposit.bankName} - ${deposit.productName}`
    );

    let docResult: ParsedDocumentResult;
    let sourceName = "";
    let sourceType: "url" | "file" | "text" = "url";

    try {
      if (fileId) {
        // Fetch uploaded file from commonFiles table
        const files = await this.connection.database
          .select({
            content: commonFiles.content,
            mimeType: commonFiles.mimeType,
            originalName: commonFiles.originalName
          })
          .from(commonFiles)
          .where(eq(commonFiles.publicId, fileId))
          .limit(1);

        if (files.length === 0 || !files[0]) {
          throw new Error("Прикрепленный файл не найден в базе данных");
        }

        const file = files[0];
        sourceName = file.originalName;
        sourceType = "file";
        docResult = await this.documentParser.parseFromBuffer(
          file.content,
          file.mimeType,
          file.originalName
        );
      } else if (sourceUrl) {
        sourceName = sourceUrl;
        sourceType = "url";
        docResult = await this.documentParser.parseFromUrl(sourceUrl);
      } else {
        throw new Error("Не указан ни URL страницы банка, ни загруженный файл тарифов");
      }
    } catch (err) {
      const errorVerdict: AiAuditVerdict = {
        status: "error",
        detectedRate: null,
        currentRate: deposit.currentRate,
        difference: null,
        confidence: "low",
        summary: `Ошибка получения документа: ${err instanceof Error ? err.message : String(err)}`,
        sourceQuote: "",
        conditionsFound: "",
        recommendation: "Проверьте корректность ссылки или загрузите файл повторно",
        sourceType,
        sourceName: sourceName || "Не указан",
        checkedAt: new Date().toISOString(),
        durationMs: 0,
        error: err instanceof Error ? err.message : String(err)
      };

      await this.saveDepositVerdict(deposit.offerPublicId, errorVerdict);
      await this.logEntry(
        "error",
        `Ошибка загрузки документа для ${deposit.productName}: ${errorVerdict.summary}`
      );
      return errorVerdict;
    }

    // Call AI auditor
    const verdict = await this.geminiClient.auditDepositRate(
      settings,
      {
        bankName: deposit.bankName,
        productName: deposit.productName,
        currentRate: deposit.currentRate,
        minAmount: deposit.minAmount,
        minTermDays: deposit.minTermDays,
        maxTermDays: deposit.maxTermDays,
        customPrompt,
        defaultPrompt: settings.defaultPrompt
      },
      docResult,
      sourceName,
      sourceType
    );

    await this.saveDepositVerdict(deposit.offerPublicId, verdict);

    await this.logEntry(
      verdict.status === "error" ? "error" : verdict.status === "mismatch" ? "warn" : "info",
      `Результат проверки ${deposit.bankName} - ${deposit.productName}: [${verdict.status.toUpperCase()}] ${verdict.summary}`,
      { detectedRate: verdict.detectedRate, currentRate: verdict.currentRate, durationMs: verdict.durationMs }
    );

    return verdict;
  }

  /**
   * Run audit for all configured deposits in background
   */
  async runAllBatch(triggeredBy: "manual_batch" | "schedule" = "manual_batch"): Promise<{ runId: string }> {
    if (this.activeRun) {
      return { runId: this.activeRun.runId };
    }

    const runId = `run_${Date.now()}`;
    const status = await this.getStatus();
    const enabledDeposits = status.deposits.filter((d: DepositAiConfig) => d.enabled && (d.sourceUrl || d.fileId));

    if (enabledDeposits.length === 0) {
      await this.logEntry("warn", "Пакетная проверка: нет активных вкладов с настроенными источниками");
      return { runId };
    }

    this.activeRun = {
      runId,
      total: enabledDeposits.length,
      completed: 0,
      matched: 0,
      mismatched: 0,
      errors: 0
    };

    await this.logEntry(
      "info",
      `Запущена проверка всех вкладов (${enabledDeposits.length} шт.), триггер: ${triggeredBy}`
    );

    // Run async in background without blocking response
    void this.executeBatchBackground(runId, enabledDeposits, triggeredBy);

    return { runId };
  }

  private async verifySingleDepositWithRetry(req: VerifySingleDepositRequest, maxRetries = 3): Promise<AiAuditVerdict> {
    let attempt = 0;
    while (attempt < maxRetries) {
      try {
        const verdict = await this.verifySingleDeposit(req);
        if (verdict.status !== "error" || attempt === maxRetries - 1) {
          return verdict;
        }
        await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
      } catch (error) {
        if (attempt === maxRetries - 1) throw error;
        await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
      }
      attempt++;
    }
    throw new Error("Max retries exceeded");
  }

  /**
   * Background batch execution loop
   */
  private async executeBatchBackground(
    runId: string,
    depositsToRun: DepositAiConfig[],
    triggeredBy: "manual_batch" | "schedule"
  ): Promise<void> {
    const startedAt = new Date().toISOString();
    const runItems: Array<{
      offerPublicId: string;
      bankName: string;
      productName: string;
      verdict: AiAuditVerdict;
    }> = [];
    const runLogs: AiAuditLogEntry[] = [];

    let matched = 0;
    let mismatched = 0;
    let errors = 0;
    let completed = 0;

    const concurrencyLimit = 3;
    let currentIndex = 0;

    const worker = async () => {
      while (true) {
        const index = currentIndex++;
        if (index >= depositsToRun.length) break;

        const dep = depositsToRun[index]!;
        if (this.activeRun) {
          this.activeRun.currentProduct = `${dep.bankName} — ${dep.productName}`;
        }

        try {
          const verdict = await this.verifySingleDepositWithRetry({ offerPublicId: dep.offerPublicId }, 3);
          runItems.push({
            offerPublicId: dep.offerPublicId,
            bankName: dep.bankName,
            productName: dep.productName,
            verdict
          });

          if (verdict.status === "matched") matched++;
          else if (verdict.status === "mismatch") mismatched++;
          else errors++;
        } catch {
          errors++;
        }

        completed++;
        if (this.activeRun) {
          this.activeRun.completed = completed;
          this.activeRun.matched = matched;
          this.activeRun.mismatched = mismatched;
          this.activeRun.errors = errors;
        }
      }
    };

    const workers = Array.from({ length: concurrencyLimit }).map(() => worker());
    await Promise.all(workers);

    const finishedAt = new Date().toISOString();
    const runRecord: AiAuditRunRecord = {
      id: runId,
      startedAt,
      finishedAt,
      status: errors === depositsToRun.length ? "failed" : "completed",
      triggeredBy,
      total: depositsToRun.length,
      completed: depositsToRun.length,
      matchedCount: matched,
      mismatchCount: mismatched,
      errorCount: errors,
      items: runItems,
      logs: runLogs
    };

    const stored = await this.loadStoredData();
    const history = [runRecord, ...(stored.history ?? [])].slice(0, 40);
    await this.saveStoredData({ history, lastRunAt: finishedAt });

    await this.logEntry(
      "info",
      `Пакетная проверка завершена: проверено ${depositsToRun.length}, совпадает: ${matched}, расхождений: ${mismatched}, ошибок: ${errors}`
    );

    this.activeRun = null;
  }

  /**
   * Save verdict result for a specific deposit into database state
   */
  private async saveDepositVerdict(offerPublicId: string, verdict: AiAuditVerdict): Promise<void> {
    const data = await this.loadStoredData();
    const configs = data.depositConfigs ?? {};
    const existing = configs[offerPublicId] ?? {};

    configs[offerPublicId] = {
      ...existing,
      lastVerifiedAt: verdict.checkedAt,
      lastStatus: verdict.status,
      lastResult: verdict
    };

    await this.saveStoredData({ depositConfigs: configs });
  }

  /**
   * Active run progress polling
   */
  getActiveRunProgress() {
    return this.activeRun;
  }

  /**
   * Clear logs
   */
  async clearLogs(): Promise<void> {
    await this.saveStoredData({ logs: [] });
  }

  /**
   * Calculate next run time for schedule
   */
  private calculateNextRunTime(schedule: AiAuditorSchedule): Date | null {
    if (!schedule.enabled) return null;

    const [hoursStr, minsStr] = (schedule.timeOfDay || "04:00").split(":");
    const hours = parseInt(hoursStr || "4", 10);
    const mins = parseInt(minsStr || "0", 10);

    const now = new Date();
    const target = new Date(now);
    target.setHours(hours, mins, 0, 0);

    if (schedule.frequency === "daily") {
      if (target <= now) target.setDate(target.getDate() + 1);
      return target;
    }

    if (schedule.frequency === "weekly") {
      const allowedDays = schedule.daysOfWeek?.length ? schedule.daysOfWeek : [1, 2, 3, 4, 5];
      for (let dayOffset = 0; dayOffset < 8; dayOffset++) {
        const candidate = new Date(now);
        candidate.setDate(candidate.getDate() + dayOffset);
        candidate.setHours(hours, mins, 0, 0);
        // JS getDay(): 0 = Sun, 1 = Mon ... 6 = Sat
        const isoDay = candidate.getDay() === 0 ? 7 : candidate.getDay();
        if (allowedDays.includes(isoDay) && candidate > now) {
          return candidate;
        }
      }
    }

    if (schedule.frequency === "monthly") {
      const dayOfMonth = Math.min(Math.max(schedule.dayOfMonth || 1, 1), 28);
      target.setDate(dayOfMonth);
      if (target <= now) {
        target.setMonth(target.getMonth() + 1);
      }
      return target;
    }

    return null;
  }
}
