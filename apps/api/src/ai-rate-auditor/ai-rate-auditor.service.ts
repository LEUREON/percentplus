import {
  normalizeProductEditorValues,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import { isDeepStrictEqual } from "node:util";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import {
  editorDraftView,
  publishEditorDraft,
  type EditorTransaction
} from "../crm-catalog/publish-editor-draft.js";
import { applyComparedRate } from "./apply-rate.js";
import {
  buildRateAuditTargets,
  rateUpdateReason,
  assertOnlyRateChanges
} from "./rate-only-policy.js";
import { parseEditorValues } from "../crm-catalog/product-editor.input.js";
import { resolveRateAuditSource } from "./rate-audit-source.js";
import { promptUrls } from "./source-discovery.js";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import type {
  ApplyAiRateRequest,
  ApplyAiCardRequest,
  ApplyAiRateResponse,
  DismissAiComparisonRequest,
  DismissAiComparisonResponse,
  RemoveAiConditionRequest,
  RemoveAiConditionResponse,
  AiAuditLogEntry,
  AiAuditorDocumentFile,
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
  aiAuditorState,
  crmUsers,
  crmUserRoles,
  roles,
  rolePermissions,
  permissions,
  auditLogs,
  productEditorDrafts,
  banks,
  depositOffers,
  depositOfferVersions,
  depositProducts
} from "@bank-scanner/database/schema";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import {
  DocumentParserService,
  SourceCollectionError,
  SOURCE_COLLECTION_TIMEOUT_MS,
  type ParsedDocumentResult
} from "./document-parser.service.js";
import { GeminiClientService, type ClientConnectionConfig } from "./gemini-client.service.js";
import {
  boundedText,
  sourceHttpUrl,
  publicId,
  record,
  validateSettings
} from "./ai-rate-auditor.input.js";
import { dueScheduleKey, nextScheduleTime } from "./schedule.js";
import {
  auditDayKey,
  auditDaySummary,
  retainedAuditRuns
} from "@bank-scanner/contracts/ai-rate-auditor";
import { selectRunDeposits, settingsForRun } from "./run-policy.js";
import { automationModelConfig, canRetryDocumentAudit, documentFallbackConfig, type DocumentModelFallback } from "./document-model-fallback.js";
import { isModelTimeoutCode } from "./audit-request-error.js";
import { DEFAULT_AUTOMATION_SETTINGS } from "@bank-scanner/contracts/catalog-automation";
import { AI_DOCUMENT_BASE64_LIMIT } from "@bank-scanner/contracts/ai-rate-auditor";

type AuditRunOptions = {
  suppressAutoApply?: boolean;
  signal?: AbortSignal;
  documentFallback?: DocumentModelFallback;
  document?: ParsedDocumentResult;
};

export const DEFAULT_SETTINGS: AiAuditorSettings = {
  provider: "gemini",
  apiKey: "",
  baseUrl: "https://generativelanguage.googleapis.com",
  reserveBaseUrl: "",
  reserveApiKey: "",
  model: "gemini-3.8-flash",
  temperature: 0.1,
  thinkingLevel: "medium",
  maxOutputTokens: 8192,
  maxInputChars: 120000,
  concurrency: 2,
  modelTimeoutSeconds: 180,
  schedule: {
    enabled: false,
    timezone: "Europe/Moscow",
    frequency: "daily",
    daysOfWeek: [1],
    dayOfMonth: 1,
    timeOfDay: "04:00",
    startDate: "",
    endDate: ""
  },
  defaultPrompt: "",
  autoUpdateDrafts: false,
  autoApplyChanges: false,
  checkConditions: true
};
interface StoredData {
  automationActorId?: string;
  settings?: AiAuditorSettings;
  depositConfigs?: Record<string, Partial<DepositAiConfig>>;
  history?: AiAuditRunRecord[];
  logs?: AiAuditLogEntry[];
  lastRunAt?: string | null;
  lastScheduledRunDateKey?: string;
  cancelRunId?: string | null;
}
function settingsView(settings: AiAuditorSettings): AiAuditorSettings {
  return { ...settings, apiKey: "", apiKeyConfigured: !!settings.apiKey,
    reserveApiKey: "", reserveApiKeyConfigured: !!settings.reserveApiKey };
}
const LOCK_ID = 73928401;
@Injectable()
export class AiRateAuditorService {
  private readonly logger = new Logger(AiRateAuditorService.name);
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection,
    @Inject(DocumentParserService) private readonly documentParser: DocumentParserService,
    @Inject(GeminiClientService) private readonly geminiClient: GeminiClientService
  ) {}
  private async loadStoredData(): Promise<StoredData> {
    const result = await this.connection.pool.query<{ data: StoredData }>(
      "SELECT data FROM content.ai_auditor_state WHERE key = 'primary'"
    );
    return result.rows[0]?.data ?? {};
  }
  // Row lock protects read/modify/write across processes, including settings edited during runs.
  private async mutate(update: (data: StoredData) => void | Promise<void>): Promise<void> {
    const client = await this.connection.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO content.ai_auditor_state(key, data) VALUES ('primary', '{}') ON CONFLICT DO NOTHING"
      );
      const result = await client.query<{ data: StoredData }>(
        "SELECT data FROM content.ai_auditor_state WHERE key = 'primary' FOR UPDATE"
      );
      const data = result.rows[0]!.data;
      await update(data);
      if (data.history) {
        data.history = retainedAuditRuns(data.history);
        for (const run of data.history) run.logs = run.logs.slice(-300);
      }
      if (data.logs) data.logs = data.logs.slice(0, 300);
      await client.query(
        "UPDATE content.ai_auditor_state SET data = $1::jsonb, updated_at = now() WHERE key = 'primary'",
        [JSON.stringify(data)]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  private settings(data: StoredData): AiAuditorSettings {
    return {
      ...DEFAULT_SETTINGS,
      ...data.settings,
      apiKey: process.env.AI_AUDITOR_API_KEY || data.settings?.apiKey || "",
      schedule: { ...DEFAULT_SETTINGS.schedule, ...data.settings?.schedule }
    };
  }
  private entry(
    level: AiAuditLogEntry["level"],
    message: string,
    context?: Record<string, unknown>
  ): AiAuditLogEntry {
    return { timestamp: new Date().toISOString(), level, message, ...(context ? { context } : {}) };
  }
  private async logEntry(level: AiAuditLogEntry["level"], message: string) {
    await this.mutate((data) => {
      data.logs = [this.entry(level, message), ...(data.logs ?? [])];
    });
  }
  private async fetchAllDeposits(): Promise<
    Array<{
      offerPublicId: string;
      productPublicId: string;
      bankName: string;
      productName: string;
      bankPublicId: string;
      slug: string;
      versionSourceUrl: string | null;
      minAmount: string | null;
      minTermDays: number | null;
      maxTermDays: number | null;
      headlineRate: number | null;
      currencyCode: string | null;
      rateBands: Array<Record<string, unknown>>;
      auditTargets: NonNullable<DepositAiConfig["auditTargets"]>;
      editorValues?: ProductEditorValues | undefined;
    }>
  > {
    const db = this.connection.database;

    const rows = await db
      .select({
        offerPublicId: depositOffers.publicId,
        bankPublicId: banks.publicId,
        productPublicId: depositProducts.publicId,
        bankName: banks.name,
        productName: depositProducts.name,
        slug: depositOffers.slug,
        versionId: depositOfferVersions.id,
        sourceUrl: depositOfferVersions.sourceUrl,
        minAmount: depositOfferVersions.minAmount,
        minTermDays: depositOfferVersions.minTermDays,
        maxTermDays: depositOfferVersions.maxTermDays,
        currencyCode: depositOfferVersions.currencyCode,
        extraConditions: depositOfferVersions.extraConditions,
        specialConditions: depositOfferVersions.specialConditions,
        rateBands: sql<
          Array<Record<string, unknown>>
        >`coalesce((select jsonb_agg(jsonb_build_object('id', public_id, 'rate', nominal_rate, 'currency', currency_code, 'amountFrom', amount_from, 'amountTo', amount_to, 'termFromDays', term_from_days, 'termToDays', term_to_days, 'kind', rate_kind, 'conditions', condition_group) order by display_priority) from catalog.interest_rate_band where offer_version_id = ${depositOfferVersions.id}), '[]'::jsonb)`,
        headlineRate: sql<
          string | null
        >`(select max(nominal_rate) from catalog.interest_rate_band where offer_version_id = ${depositOfferVersions.id})`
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

    return rows.map((row) => ({
      offerPublicId: row.offerPublicId,
      bankPublicId: row.bankPublicId,
      productPublicId: row.productPublicId,
      bankName: row.bankName,
      productName: row.productName,
      slug: row.slug,
      versionSourceUrl: row.sourceUrl,
      minAmount: row.minAmount,
      minTermDays: row.minTermDays,
      maxTermDays: row.maxTermDays,
      headlineRate: row.headlineRate === null ? null : Number(row.headlineRate),
      currencyCode: row.currencyCode,
      rateBands: row.rateBands,
      auditTargets: buildRateAuditTargets(
        row.rateBands,
        row.extraConditions,
        row.specialConditions
      ),
      editorValues: (row.extraConditions as { editorValues?: ProductEditorValues } | null)
        ?.editorValues
    }));
  }
  private async deposits(data: StoredData): Promise<DepositAiConfig[]> {
    return (await this.fetchAllDeposits()).map((d) => {
      const cfg = data.depositConfigs?.[d.offerPublicId];
      return {
        ...d,
        ...resolveRateAuditSource(d.editorValues, cfg?.sourceUrl, d.versionSourceUrl),
        fileId: cfg?.fileId ?? null,
        fileName: cfg?.fileName ?? null,
        customPrompt: cfg?.customPrompt ?? "",
        enabled: cfg?.enabled ?? true,
        currentRate: d.headlineRate,
        lastVerifiedAt: cfg?.lastVerifiedAt ?? null,
        lastStatus: cfg?.lastStatus ?? "not_checked",
        lastResult: cfg?.lastResult ?? null
      };
    });
  }
  async getStatus(): Promise<AiAuditStatusResponse> {
    const data = await this.loadStoredData();
    const settings = this.settings(data);
    const deposits = await this.deposits(data);
    const active = data.history?.find((r) => r.status === "running");
    const date = auditDayKey();
    const dailyStats = {
      date,
      timezone: "Europe/Moscow" as const,
      manual: auditDaySummary(data.history ?? [], date, "manual"),
      automatic: auditDaySummary(data.history ?? [], date, "automatic")
    };
    const combined = auditDaySummary(data.history ?? [], date, "all");
    return {
      settings: settingsView(settings),
      dailyStats,
      deposits,
      history: data.history ?? [],
      recentLogs: data.logs ?? [],
      scheduleStatus: {
        nextRunAt: nextScheduleTime(settings.schedule)?.toISOString() ?? null,
        lastRunAt: data.lastRunAt ?? null,
        isRunning: !!active,
        currentRunId: active?.id ?? null
      },
      stats: {
        totalConfigured: deposits.filter(
          (d) => d.enabled && (d.fileId || d.sourceUrl || promptUrls(d.customPrompt).length)
        ).length,
        matched: combined.matched,
        mismatched: combined.changed,
        errors: combined.attention,
        notChecked: deposits.filter(
          (deposit) => !deposit.lastVerifiedAt || auditDayKey(deposit.lastVerifiedAt) !== date
        ).length
      }
    };
  }
  async applyRate(
    input: ApplyAiRateRequest,
    request: CrmAuthenticatedRequest,
    assertTransactionActive?: (tx: EditorTransaction) => Promise<void>
  ): Promise<ApplyAiRateResponse> {
    try {
      return await this.applySaved(input, request, assertTransactionActive);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Ошибка применения ставки";
      // Persist the reason after the publication transaction has rolled back.
      if (
        typeof input.runId === "string" &&
        typeof input.offerPublicId === "string" &&
        typeof input.targetId === "string"
      )
        await this.recordRateFailure(
          input.runId,
          input.offerPublicId,
          input.targetId,
          message
        ).catch(() => undefined);
      throw error;
    }
  }
  private async recordRateFailure(
    runId: string,
    offerId: string,
    targetId: string,
    message: string
  ) {
    await this.mutate((data) => {
      const run = data.history?.find((r) => r.id === runId);
      const item = run?.items.find((i) => i.offerPublicId === offerId);
      const comparison = item?.verdict.comparisons?.find((c) => c.id === targetId);
      if (!run || !item || !comparison) return;
      comparison.applicationError = message;
      comparison.notAppliedReason = message;
      const latest = data.depositConfigs?.[offerId]?.lastResult;
      if (latest?.checkedAt === item.verdict.checkedAt) {
        const current = latest.comparisons?.find((c) => c.id === targetId);
        if (current) {
          current.applicationError = message;
          current.notAppliedReason = message;
        }
      }
      const log = this.entry(
        "warn",
        `${item.bankName} / ${item.productName}: ${comparison.label}: ${message}`,
        { stage: "apply", runId, offerPublicId: offerId, targetId }
      );
      run.logs.push(log);
      data.logs = [log, ...(data.logs ?? [])];
    });
  }
  async applyChanges(_input: ApplyAiCardRequest, _request: CrmAuthenticatedRequest) {
    void _input;
    void _request;
    throw new BadRequestException(
      "Изменение карточки через ИИ отключено. Разрешено только обновление ставки через apply-rate."
    );
  }
  async removeCondition(
    _input: RemoveAiConditionRequest,
    _request: CrmAuthenticatedRequest
  ): Promise<RemoveAiConditionResponse> {
    void _input;
    void _request;
    throw new BadRequestException(
      "ИИ не может удалять или изменять условия. Используйте редактор продукта."
    );
  }
  async dismissComparison(
    _input: DismissAiComparisonRequest,
    _request: CrmAuthenticatedRequest
  ): Promise<DismissAiComparisonResponse> {
    void _input;
    void _request;
    throw new BadRequestException(
      "Результат проверки нельзя заменить отметкой о применении. Исправьте ставку или запустите новую проверку."
    );
  }
  private async applySaved(
    input: ApplyAiRateRequest,
    request: CrmAuthenticatedRequest,
    assertTransactionActive?: (tx: EditorTransaction) => Promise<void>
  ): Promise<ApplyAiRateResponse> {
    const body = record(input);
    const runId = publicId(body.runId),
      offerId = publicId(body.offerPublicId);
    const targetId = boundedText(body.targetId, "Пункт сравнения", 500);
    return this.connection.database.transaction(async (tx) => {
      await assertTransactionActive?.(tx);
      const [state] = await tx
        .select()
        .from(aiAuditorState)
        .where(eq(aiAuditorState.key, "primary"))
        .for("update");
      const data = (state?.data ?? {}) as StoredData;
      const run = data.history?.find((r) => r.id === runId);
      const item = run?.items.find((i) => i.offerPublicId === offerId);
      const comparison = item?.verdict.comparisons?.find((c) => c.id === targetId);
      if (!run || !item || !comparison)
        throw new NotFoundException("Результат проверки ставки не найден.");
      if (item.verdict.scope !== "rates_only")
        throw new BadRequestException(
          "Этот отчёт создан старым модулем. Запустите новую проверку ставок."
        );
      if (comparison.application)
        return { appliedAt: comparison.application.appliedAt, alreadyApplied: true };
      const reason = rateUpdateReason(comparison);
      if (reason) throw new BadRequestException(reason);
      if (body.value !== undefined && body.value !== comparison.after)
        throw new BadRequestException(
          "Разрешена только подтверждённая ставка из отчёта. Произвольные значения изменяйте в редакторе."
        );
      if (
        run.status === "running" ||
        data.history?.some(
          (r) => r.status === "running" && r.targets?.some((t) => t.offerPublicId === offerId)
        )
      )
        throw new ConflictException("Дождитесь завершения проверки этого вклада.");
      const latest = data.depositConfigs?.[offerId]?.lastResult;
      if (latest?.checkedAt !== item.verdict.checkedAt)
        throw new ConflictException("Есть более свежая проверка. Обновите результаты.");
      const [offer] = await tx
        .select()
        .from(depositOffers)
        .where(eq(depositOffers.publicId, offerId));
      if (!offer?.currentPublishedVersionId || offer.archivedAt || offer.status !== "active")
        throw new ConflictException("Вклад не опубликован или архивирован.");
      const [current] = await tx
        .select()
        .from(depositOfferVersions)
        .where(eq(depositOfferVersions.id, offer.currentPublishedVersionId));
      const [product] = await tx
        .select()
        .from(depositProducts)
        .where(eq(depositProducts.id, offer.depositProductId));
      if (
        !product ||
        product.archivedAt ||
        product.status !== "active" ||
        current?.publicationStatus !== "published"
      )
        throw new ConflictException("Опубликованная карточка недоступна.");
      const published = (current.extraConditions as { editorValues?: ProductEditorValues } | null)
        ?.editorValues;
      if (!published)
        throw new BadRequestException("Для этой старой карточки измените ставку в редакторе.");
      const [publishedBank] = await tx
        .select({ id: banks.id })
        .from(banks)
        .where(eq(banks.publicId, published.bankPublicId));
      if (published.name.trim() !== product.name || publishedBank?.id !== product.bankId)
        throw new ConflictException(
          "Основные данные продукта изменились после публикации. Сначала согласуйте карточку в редакторе."
        );
      const draftFilter = or(
        eq(productEditorDrafts.offerPublicId, offerId),
        eq(productEditorDrafts.productPublicId, product.publicId)
      );
      let [draftRef] = await tx
        .select({ publicId: productEditorDrafts.publicId })
        .from(productEditorDrafts)
        .where(draftFilter);
      if (!draftRef) {
        // Editor creation also locks the product. Recheck after waiting to avoid two drafts.
        await tx
          .select({ id: depositProducts.id })
          .from(depositProducts)
          .where(eq(depositProducts.id, product.id))
          .for("update");
        const [createdConcurrently] = await tx
          .select({ publicId: productEditorDrafts.publicId })
          .from(productEditorDrafts)
          .where(draftFilter);
        if (createdConcurrently)
          throw new ConflictException(
            "Карточка открыта в редакторе. Обновите результаты и повторите применение."
          );
        const [created] = await tx
          .insert(productEditorDrafts)
          .values({
            publicId: randomUUID(),
            productPublicId: product.publicId,
            offerPublicId: offerId,
            values: published,
            publishedRevision: 1n,
            revision: 1n,
            publishedAt: current.publishedAt,
            lastMutationId: randomUUID(),
            createdBy: request.crmAuth!.user.id,
            updatedBy: request.crmAuth!.user.id
          })
          .returning({ publicId: productEditorDrafts.publicId });
        draftRef = created;
      }
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${draftRef!.publicId}, 0))`
      );
      const [draft] = await tx
        .select()
        .from(productEditorDrafts)
        .where(eq(productEditorDrafts.publicId, draftRef!.publicId))
        .for("update");
      if (
        !draft ||
        draft.status !== "draft" ||
        draft.revision !== draft.publishedRevision ||
        draft.productPublicId !== product.publicId ||
        (draft.offerPublicId && draft.offerPublicId !== offerId)
      )
        throw new ConflictException(
          "В карточке есть неопубликованные изменения. Завершите их в редакторе перед применением ставки."
        );
      if (
        !published ||
        !isDeepStrictEqual(
          normalizeProductEditorValues(published),
          normalizeProductEditorValues(draft.values as ProductEditorValues)
        )
      )
        throw new ConflictException(
          "Карточка отличается от опубликованной версии. Откройте редактор перед применением ставки."
        );
      const values = applyComparedRate(published, comparison);
      assertOnlyRateChanges(published, values, comparison);
      // Publication also normalizes editor data. Reject migrations or any other hidden field changes.
      assertOnlyRateChanges(published, parseEditorValues(values), comparison);
      const actor = request.crmAuth!.user;
      const [updated] = await tx
        .update(productEditorDrafts)
        .set({
          values,
          revision: draft.revision + 1n,
          updatedAt: new Date(),
          updatedBy: actor.id,
          lastMutationId: randomUUID()
        })
        .where(eq(productEditorDrafts.publicId, draft.publicId))
        .returning();
      await tx.insert(auditLogs).values({
        action: "catalog.ai_rate.applied",
        actorUserId: actor.id,
        entityType: "catalog.product_editor_draft",
        entityPublicId: draft.publicId,
        requestId: request.id,
        ipAddress: request.ip,
        beforeState: editorDraftView(draft),
        afterState: {
          ...editorDraftView(updated!),
          aiAudit: { runId, targetId, before: comparison.before, after: comparison.after }
        }
      });
      await publishEditorDraft(
        tx,
        draft.publicId,
        updated!.revision,
        request,
        current.id,
        product.revision
      );
      const application = { appliedAt: new Date().toISOString(), appliedBy: actor.displayName };
      comparison.application = application;
      delete comparison.applicationError;
      delete comparison.notAppliedReason;
      const latestComparison = latest.comparisons?.find((c) => c.id === targetId);
      if (latestComparison) latestComparison.application = application;

      if (latestComparison) {
        delete latestComparison.applicationError;
        delete latestComparison.notAppliedReason;
      }
      // Preserve the verification result; applying a correction is a separate report event.
      const log = this.entry(
        "info",
        `${item.bankName} / ${item.productName}: ${comparison.kind === "cbr_offset" ? "надбавка ЦБ" : "ставка"} «${comparison.label}» ${comparison.before}${comparison.kind === "cbr_offset" ? " п.п." : "%"} → ${comparison.after}${comparison.kind === "cbr_offset" ? " п.п." : "%"} применена и опубликована`,
        {
          stage: "apply",
          runId,
          offerPublicId: offerId,
          targetId,
          before: comparison.before,
          after: comparison.after,
          sourceId: comparison.sourceId
        }
      );
      run.logs.push(log);
      data.logs = [log, ...(data.logs ?? [])].slice(0, 300);
      await tx
        .update(aiAuditorState)
        .set({ data: { ...data }, updatedAt: new Date() })
        .where(eq(aiAuditorState.key, "primary"));
      return { appliedAt: application.appliedAt, alreadyApplied: false };
    });
  }

  async updateSettings(
    input: Partial<AiAuditorSettings>,
    request?: CrmAuthenticatedRequest
  ): Promise<AiAuditorSettings> {
    const body = record(input);
    if (body.apiKey !== undefined) boundedText(body.apiKey, "API ключ", 2000);
    const reserveBaseUrl = body.reserveBaseUrl === undefined ? undefined
      : boundedText(body.reserveBaseUrl, "Адрес резервного шлюза", 2000);
    const reserveApiKey = body.reserveApiKey === undefined ? undefined
      : boundedText(body.reserveApiKey, "Ключ резервного шлюза", 2000);
    if (body.clearApiKey !== undefined && typeof body.clearApiKey !== "boolean")
      throw new BadRequestException("Некорректный флаг удаления ключа");
    const allowed = [...Object.keys(DEFAULT_SETTINGS), "apiKeyConfigured", "clearApiKey", "reserveApiKeyConfigured"];
    if (Object.keys(body).some((key) => !allowed.includes(key)))
      throw new BadRequestException("Неизвестные поля настроек");
    if (input.schedule !== undefined) record(input.schedule);
    let saved = DEFAULT_SETTINGS;
    await this.mutate((data) => {
      const previous = this.settings(data);
      if (input.autoApplyChanges === true) {
        if (
          !request?.crmAuth?.permissions.includes("catalog.product.write") ||
          !request.crmAuth.permissions.includes("catalog.version.publish")
        )
          throw new BadRequestException(
            "Для автоматического применения нужны права изменения и публикации вкладов."
          );
        if (!previous.autoApplyChanges || !data.automationActorId)
          data.automationActorId = request.crmAuth.user.publicId;
      }
      const changedEndpoint =
        (input.baseUrl !== undefined && input.baseUrl !== previous.baseUrl) ||
        (input.provider !== undefined && input.provider !== previous.provider);
      if (changedEndpoint && !input.apiKey?.trim() && previous.apiKey && !input.clearApiKey)
        throw new BadRequestException("При смене шлюза введите ключ заново");
      const nextReserveUrl = reserveBaseUrl ?? previous.reserveBaseUrl ?? "";
      if (nextReserveUrl && reserveBaseUrl !== undefined && reserveBaseUrl !== previous.reserveBaseUrl && !reserveApiKey)
        throw new BadRequestException("При смене резервного шлюза введите его ключ заново.");
      saved = {
        ...previous,
        ...input,
        apiKey: input.clearApiKey ? "" : input.apiKey?.trim() || previous.apiKey,
        reserveBaseUrl: nextReserveUrl,
        reserveApiKey: nextReserveUrl ? reserveApiKey || previous.reserveApiKey || "" : "",
        schedule: { ...previous.schedule, ...input.schedule }
      };
      validateSettings(saved);
      delete saved.clearApiKey;
      delete saved.apiKeyConfigured;
      delete saved.reserveApiKeyConfigured;
      data.settings = {
        ...saved,
        apiKey: input.clearApiKey
          ? ""
          : process.env.AI_AUDITOR_API_KEY
            ? (data.settings?.apiKey ?? "")
            : saved.apiKey
      };
      data.logs = [this.entry("info", "Настройки ИИ анализа обновлены"), ...(data.logs ?? [])];
    });
    return settingsView({ ...saved, apiKey: process.env.AI_AUDITOR_API_KEY || saved.apiKey });
  }
  async testConnection(req: TestConnectionRequest): Promise<TestConnectionResponse> {
    record(req);
    boundedText(req.apiKey, "API ключ", 2000);
    const saved = this.settings(await this.loadStoredData());
    if (req.reserve === true) {
      const url = boundedText(req.baseUrl, "Адрес резервного шлюза", 2000);
      if (!url) throw new BadRequestException("Укажите отдельный адрес резервного шлюза.");
      if (!req.apiKey.trim() && url !== saved.reserveBaseUrl)
        throw new BadRequestException("Для другого резервного шлюза введите его ключ.");
      const config = { ...saved, reserveBaseUrl: url, reserveApiKey: req.apiKey.trim() || saved.reserveApiKey || "" };
      validateSettings(config);
      const { rows } = await this.connection.pool.query<{ model: string | null }>(
        "SELECT settings->>'documentFallbackModel' AS model FROM content.catalog_automation_settings WHERE key='primary'"
      );
      const model = rows[0]?.model || DEFAULT_AUTOMATION_SETTINGS.documentFallbackModel;
      const reserve = documentFallbackConfig(config, model);
      const result = await this.geminiClient.testConnection({ provider: reserve.provider, apiKey: reserve.apiKey, baseUrl: url, model });
      await this.logEntry(result.success ? "info" : "warn", `Резервный шлюз. ${result.message}`);
      return result;
    }
    if (!req.apiKey && (req.baseUrl !== saved.baseUrl || req.provider !== saved.provider))
      throw new BadRequestException("Для другого шлюза введите ключ заново");
    const config = { ...saved, ...req, apiKey: req.apiKey || saved.apiKey };
    validateSettings(config);
    const result = await this.geminiClient.testConnection(config);
    await this.logEntry(result.success ? "info" : "warn", result.message);
    return result;
  }
  // Internal connection settings for explicit draft generation; never exposed by a route.
  async productDraftConnectionConfig() {
    const config = this.settings(await this.loadStoredData());
    validateSettings(config);
    if (!config.apiKey.trim())
      throw new BadRequestException("Сначала настройте подключение к ИИ в разделе ИИ-анализа.");
    return config;
  }
  async uploadDocument(input: unknown): Promise<{ publicId: string }> {
    const body = record(input);
    const name = boundedText(body.fileName, "Имя файла", 240);
    const mime = boundedText(body.mimeType, "Тип файла", 200);
    const encoded = boundedText(body.dataBase64, "Файл", AI_DOCUMENT_BASE64_LIMIT);
    if (!name || !encoded || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))
      throw new BadRequestException("Некорректный файл");
    const content = Buffer.from(encoded, "base64");
    try {
      await this.documentParser.parseFromBuffer(content, mime, name);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : "Не удалось прочитать документ"
      );
    }
    const inserted = await this.connection.pool.query<{ public_id: string }>(
      "INSERT INTO content.ai_auditor_document(original_name, mime_type, content) VALUES ($1,$2,$3) RETURNING public_id",
      [name, mime, content]
    );
    return { publicId: inserted.rows[0]!.public_id };
  }
  async listDocuments(query?: string): Promise<{ items: AiAuditorDocumentFile[] }> {
    const search = query === undefined ? "" : boundedText(query, "Поиск", 240);
    const [result, data] = await Promise.all([
      this.connection.pool.query<{
        publicId: string;
        originalName: string;
        mimeType: string;
        byteSize: number;
        createdAt: Date;
      }>(
        `SELECT public_id AS "publicId", original_name AS "originalName",
          mime_type AS "mimeType", octet_length(content) AS "byteSize", created_at AS "createdAt"
         FROM content.ai_auditor_document
         WHERE strpos(lower(original_name), lower($1)) > 0
         ORDER BY created_at DESC, public_id`,
        [search]
      ),
      this.loadStoredData()
    ]);
    const deposits = await this.deposits(data);
    return {
      items: result.rows.map((file) => ({
        ...file,
        createdAt: file.createdAt.toISOString(),
        usedBy: Object.entries(data.depositConfigs ?? {})
          .filter(([, config]) => config.fileId === file.publicId)
          .map(([offerId]) => {
            const deposit = deposits.find((item) => item.offerPublicId === offerId);
            return deposit ? `${deposit.bankName} — ${deposit.productName}` : `Продукт ${offerId}`;
          })
      }))
    };
  }
  async deleteDocument(id: string): Promise<void> {
    publicId(id);
    const client = await this.connection.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO content.ai_auditor_state(key, data) VALUES ('primary', '{}') ON CONFLICT DO NOTHING"
      );
      const state = await client.query<{ data: StoredData }>(
        "SELECT data FROM content.ai_auditor_state WHERE key = 'primary' FOR UPDATE"
      );
      const data = state.rows[0]!.data;
      if (Object.values(data.depositConfigs ?? {}).some((config) => config.fileId === id))
        throw new ConflictException(
          "Документ используется для проверки продукта. Сначала уберите его в ИИ-анализе: Источник → Убрать документ → Сохранить источник."
        );
      if (data.history?.some((run) => run.status === "running"))
        throw new ConflictException(
          "Дождитесь завершения текущей ИИ-проверки перед удалением документов."
        );
      const result = await client.query(
        "DELETE FROM content.ai_auditor_document WHERE public_id = $1 RETURNING public_id",
        [id]
      );
      if (!result.rows.length) throw new NotFoundException("Документ не найден");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  private async readDocument(id: string) {
    publicId(id);
    // Legacy common files remain readable for previously configured deposits.
    const result = await this.connection.pool.query<{
      originalName: string;
      mimeType: string;
      content: Buffer;
    }>(
      `SELECT original_name AS "originalName", mime_type AS "mimeType", content FROM content.ai_auditor_document WHERE public_id = $1
      UNION ALL SELECT original_name AS "originalName", mime_type AS "mimeType", content FROM content.common_file WHERE public_id = $1 LIMIT 1`,
      [id]
    );
    if (!result.rows[0]) throw new NotFoundException("Файл не найден");
    return result.rows[0];
  }
  private validateConfig(req: Record<string, unknown>) {
    if (req.customPrompt !== undefined) boundedText(req.customPrompt, "Промпт", 16000);
    if (req.sourceUrl !== undefined) {
      const url = boundedText(req.sourceUrl, "Источник", 2000);
      if (url) sourceHttpUrl(url);
    }
    if (req.fileId !== undefined && req.fileId !== null) publicId(req.fileId);
    if (req.fileName !== undefined && req.fileName !== null)
      boundedText(req.fileName, "Имя файла", 240);
    if (req.enabled !== undefined && typeof req.enabled !== "boolean")
      throw new BadRequestException("Некорректный флаг активности");
  }
  async updateDepositConfig(
    id: string,
    req: UpdateDepositAiConfigRequest
  ): Promise<DepositAiConfig> {
    publicId(id);
    this.validateConfig(record(req));
    const deposits = await this.deposits(await this.loadStoredData());
    if (!deposits.some((d) => d.offerPublicId === id))
      throw new NotFoundException("Вклад не найден");
    await this.mutate(async (data) => {
      // Serialize attachment validation with document deletion under the state row lock.
      if (req.fileId) await this.readDocument(req.fileId);
      const configs = (data.depositConfigs ??= {});
      const patch = Object.fromEntries(
        Object.entries(req).filter(
          ([key, value]) =>
            ["customPrompt", "sourceUrl", "fileId", "fileName", "enabled"].includes(key) &&
            value !== undefined
        )
      );
      configs[id] = { ...configs[id], ...patch };
    });
    return (await this.deposits(await this.loadStoredData())).find((d) => d.offerPublicId === id)!;
  }
  private errorVerdict(deposit: DepositAiConfig, error: unknown): AiAuditVerdict {
    return {
      scope: "rates_only",
      error: error instanceof Error ? error.message : "Ошибка проверки",
      status: "error",
      detectedRate: null,
      currentRate: deposit.currentRate,
      difference: null,
      confidence: "low",
      summary: error instanceof Error ? error.message : "Ошибка проверки",
      sourceQuote: "",
      conditionsFound: "",
      recommendation: "Проверьте источник и настройки",
      sourceType: deposit.fileId ? "file" : "url",
      sourceName: deposit.fileName || deposit.sourceUrl,
      checkedAt: new Date().toISOString(),
      durationMs: 0
    };
  }
  private async audit(
    deposit: DepositAiConfig,
    settings: AiAuditorSettings,
    onStage?: (stage: "sources" | "model", timeoutMs: number) => Promise<void>,
    signal?: AbortSignal,
    documentFallback?: DocumentModelFallback,
    preparedDocument?: ParsedDocumentResult
  ): Promise<AiAuditVerdict> {
    const start = Date.now();
    let sourcesMs = 0;
    let modelStartedAt: number | undefined;
    try {
      let doc;
      let source = deposit.sourceUrl;
      if (deposit.fileId) {
        const file = await this.readDocument(deposit.fileId);
        source = file.originalName;
        doc = await this.documentParser.parseFromBuffer(
          file.content,
          file.mimeType,
          file.originalName
        );
      } else {
        const loadedUrls = new Set(preparedDocument?.sources?.map(({ url }) => url));
        doc =
          preparedDocument && promptUrls(deposit.customPrompt).every((url) => loadedUrls.has(url))
            ? preparedDocument
            : await this.documentParser.parseSources(
                deposit.sourceUrl,
                deposit.customPrompt,
                deposit.productName,
                signal
              );
        source = deposit.sourceUrl || doc.sources?.[0]?.url || "Источники из промпта";
      }
      sourcesMs = Date.now() - start;
      signal?.throwIfAborted();
      if (doc.incomplete && (await documentFallback?.inspect(settings, doc)))
        throw new Error(
          "Фрагменты PDF подготовлены резервной моделью. Нужна сверка с оригиналом в отчёте."
        );
      await onStage?.("model", (settings.modelTimeoutSeconds ?? 180) * 1000);
      modelStartedAt = Date.now();
      const context = {
        bankName: deposit.bankName,
        productName: deposit.productName,
        currentRate: deposit.currentRate,
        currencyCode: deposit.currencyCode,
        rateBands: deposit.rateBands,
        auditTargets: deposit.auditTargets ?? [],
        editorValues: (deposit as DepositAiConfig & { editorValues?: ProductEditorValues })
          .editorValues,
        minAmount: deposit.minAmount,
        minTermDays: deposit.minTermDays,
        maxTermDays: deposit.maxTermDays,
        customPrompt: deposit.customPrompt,
        defaultPrompt: settings.defaultPrompt
      };
      const audit = (config: ClientConnectionConfig) =>
        this.geminiClient.auditDepositRate(
          { ...config, compactRateReport: settings.checkConditions === false },
          context,
          doc,
          source,
          deposit.fileId ? "file" : "url",
          ...(signal ? [signal] : [])
        );
      let verdict = await audit(documentFallback?.active?.() ?? settings);
      if (documentFallback && canRetryDocumentAudit(doc, verdict)) {
        const retry = await documentFallback.retry(
          settings,
          "Основная модель не подтвердила ставки по документу.",
          isModelTimeoutCode(verdict.diagnostics?.code)
        );
        if (retry) verdict = await audit(retry);
      }
      return {
        ...verdict,
        timings: { sourcesMs, modelMs: Date.now() - modelStartedAt },
        durationMs: Date.now() - start
      };
    } catch (error) {
      signal?.throwIfAborted();
      if (
        documentFallback &&
        error instanceof Error &&
        /Достигнут дневной лимит/.test(error.message)
      )
        throw error;
      return {
        ...this.errorVerdict(deposit, error),
        ...(error instanceof SourceCollectionError ? { sources: error.sources } : {}),
        diagnostics:
          error instanceof SourceCollectionError
            ? error.diagnostics
            : { stage: modelStartedAt !== undefined ? "model" : "sources" },
        timings: {
          sourcesMs: modelStartedAt !== undefined ? sourcesMs : Date.now() - start,
          modelMs: modelStartedAt !== undefined ? Date.now() - modelStartedAt : 0
        },
        durationMs: Date.now() - start
      };
    }
  }
  private async acquireLock() {
    const client = await this.connection.pool.connect();
    let healthy = true;
    const onError = () => {
      healthy = false;
      this.logger.error("Соединение блокировки ИИ анализа потеряно");
    };
    client.on("error", onError);
    try {
      const result = await client.query<{ acquired: boolean }>(
        "SELECT pg_try_advisory_lock($1) AS acquired",
        [LOCK_ID]
      );
      if (!result.rows[0]?.acquired) {
        client.removeListener("error", onError);
        client.release();
        return null;
      }
      return Object.assign(
        async () => {
          try {
            if (healthy) await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]);
          } finally {
            client.removeListener("error", onError);
            client.release(!healthy);
          }
        },
        {
          assertHeld: () => {
            if (!healthy) throw new Error("Блокировка запуска потеряна");
          }
        }
      );
    } catch (error) {
      client.removeListener("error", onError);
      client.release(true);
      throw error;
    }
  }
  private recover(data: StoredData) {
    for (const run of data.history ?? [])
      if (run.status === "running") {
        run.status = "failed";
        for (const target of run.targets ?? [])
          if (target.state !== "completed") target.state = "interrupted";
        run.finishedAt = new Date().toISOString();
        run.logs.push(
          this.entry(
            "error",
            "Запуск прерван перезапуском сервера; сохранён завершённый прогресс. Повторите проверку."
          )
        );
      }
  }
  async recoverInterruptedRuns() {
    const release = await this.acquireLock();
    if (!release) return;
    try {
      await this.mutate((data) => this.recover(data));
    } finally {
      await release();
    }
  }
  async verifySingleDeposit(req: VerifySingleDepositRequest): Promise<AiAuditVerdict> {
    this.validateConfig(record(req));
    publicId(req.offerPublicId);
    const result = await this.startRun("manual_single", req);
    const verdict = await result.completion;
    if (!verdict) throw new ConflictException("Проверка отменена");
    return verdict;
  }
  async verifyForAutomation(
    offerPublicId: string,
    sourceUrl?: string,
    signal?: AbortSignal,
    documentFallback?: DocumentModelFallback,
    document?: ParsedDocumentResult
  ) {
    signal?.throwIfAborted();
    const req = { offerPublicId, ...(sourceUrl ? { sourceUrl } : {}), fileId: null };
    this.validateConfig(record(req));
    publicId(offerPublicId);
    const run = await this.startRun("manual_single", req, false, undefined, {
      suppressAutoApply: true,
      ...(signal ? { signal } : {}),
      ...(documentFallback ? { documentFallback } : {}),
      ...(document ? { document } : {})
    });
    const verdict = await run.completion;
    signal?.throwIfAborted();
    if (!verdict) throw new ConflictException("Проверка отменена");
    return { runId: run.runId, verdict };
  }
  async startSingleDeposit(req: VerifySingleDepositRequest): Promise<{ runId: string }> {
    this.validateConfig(record(req));
    publicId(req.offerPublicId);
    const result = await this.startRun("manual_single", req);
    void result.completion.catch(() =>
      this.logger.error("Проверка вклада завершилась ошибкой; проверьте историю")
    );
    return { runId: result.runId };
  }
  async runAllBatch(
    triggeredBy: "manual_batch" | "schedule" = "manual_batch",
    onlyErrors = false
  ): Promise<{ runId: string }> {
    const result = await this.startRun(triggeredBy, undefined, onlyErrors);
    void result.completion.catch(() =>
      this.logger.error("Фоновый запуск завершился ошибкой; проверьте историю и подключение к БД")
    );
    return { runId: result.runId };
  }
  async startBank(input: unknown): Promise<{ runId: string }> {
    const body = record(input);
    if (Object.keys(body).some((key) => key !== "bankPublicId"))
      throw new BadRequestException("Ожидается только ID банка");
    const bankPublicId = publicId(body.bankPublicId);
    const result = await this.startRun("manual_bank", undefined, false, bankPublicId);
    void result.completion.catch(() =>
      this.logger.error("Проверка банка завершилась ошибкой; проверьте историю")
    );
    return { runId: result.runId };
  }
  private async startRun(
    triggeredBy: AiAuditRunRecord["triggeredBy"],
    req?: VerifySingleDepositRequest,
    onlyErrors = false,
    bankPublicId?: string,
    options: AuditRunOptions = {}
  ) {
    const release = await this.acquireLock();
    if (!release)
      throw new ConflictException(
        "Проверка уже выполняется. Дождитесь завершения или остановите её"
      );
    try {
      const data = await this.loadStoredData();
      const runSettings = settingsForRun(this.settings(data), triggeredBy);
      const settings = options.suppressAutoApply ? automationModelConfig(runSettings) : runSettings;
      validateSettings(settings);
      if (!settings.apiKey) throw new BadRequestException("Сначала настройте API ключ");
      const all = await this.deposits(data);
      let deposits = selectRunDeposits(all, triggeredBy, onlyErrors, bankPublicId);
      if (req) {
        const found = all.find((d) => d.offerPublicId === req.offerPublicId);
        if (!found) throw new NotFoundException("Вклад не найден");
        deposits = [
          {
            ...found,
            customPrompt: req.customPrompt ?? found.customPrompt,
            sourceUrl:
              req.sourceUrl === undefined
                ? found.sourceUrl
                : req.sourceUrl.trim() || found.automaticSourceUrl || "",
            fileId: req.fileId === undefined ? (found.fileId ?? null) : req.fileId
          }
        ];
      }
      if (!deposits.length)
        throw new BadRequestException("Нет активных вкладов с настроенными источниками");
      const dateKey = triggeredBy === "schedule" ? dueScheduleKey(settings.schedule) : null;
      if (triggeredBy === "schedule" && (!dateKey || dateKey === data.lastScheduledRunDateKey))
        throw new ConflictException("Запуск по расписанию сейчас не требуется");
      const run: AiAuditRunRecord = {
        id: randomUUID(),
        startedAt: new Date().toISOString(),
        finishedAt: null,
        status: "running",
        triggeredBy,
        ...(bankPublicId ? { bankPublicId, bankName: deposits[0]!.bankName } : {}),
        configuration: {
          provider: settings.provider,
          model: settings.model,
          defaultPrompt: settings.defaultPrompt,
          maxOutputTokens: settings.maxOutputTokens ?? 8192,
          modelTimeoutSeconds: settings.modelTimeoutSeconds ?? 180,
          checkConditions: settings.checkConditions === true
        },
        total: deposits.length,
        completed: 0,
        matchedCount: 0,
        mismatchCount: 0,
        errorCount: 0,
        targets: deposits.map((d) => ({
          offerPublicId: d.offerPublicId,
          bankName: d.bankName,
          productName: d.productName,
          state: "queued"
        })),
        items: [],
        logs: [
          this.entry(
            "info",
            `Запущена ${triggeredBy === "schedule" ? "автопроверка только ставок" : "ручная проверка ставок и всех условий"}${bankPublicId ? ` банка ${deposits[0]!.bankName}` : ""}: ${deposits.length} продуктов; модель ${settings.model}`
          )
        ]
      };
      await this.mutate((stored) => {
        this.recover(stored);
        stored.history = [run, ...(stored.history ?? [])];
        stored.cancelRunId = null;
        if (dateKey) stored.lastScheduledRunDateKey = dateKey;
      });
      const completion = this.executeRun(
        run,
        deposits,
        settings,
        release.assertHeld,
        options
      ).finally(release);
      return { runId: run.id, completion };
    } catch (error) {
      await release();
      throw error;
    }
  }
  private async executeRun(
    run: AiAuditRunRecord,
    deposits: DepositAiConfig[],
    settings: AiAuditorSettings,
    assertHeld: () => void,
    options: AuditRunOptions = {}
  ): Promise<AiAuditVerdict | undefined> {
    let index = 0;
    let last: AiAuditVerdict | undefined;
    let fatal: unknown;
    const worker = async () => {
      while (index < deposits.length) {
        assertHeld();
        options.signal?.throwIfAborted();
        const data = await this.loadStoredData();
        if (
          fatal ||
          data.cancelRunId === run.id ||
          data.history?.find((r) => r.id === run.id)?.status !== "running"
        )
          return;
        const dep = deposits[index++];
        if (!dep) return;
        let claimed = false;
        await this.mutate((stored) => {
          assertHeld();
          const current = stored.history?.find((r) => r.id === run.id);
          if (current?.status !== "running" || stored.cancelRunId === run.id) return;
          const target = current.targets?.find((t) => t.offerPublicId === dep.offerPublicId);
          if (target) {
            target.state = "running";
            target.stage = "sources";
            target.stageStartedAt = new Date().toISOString();
            target.stageTimeoutMs = SOURCE_COLLECTION_TIMEOUT_MS;
          }
          claimed = true;
        });
        if (!claimed) return;
        const verdict = await this.audit(
          dep,
          settings,
          async (stage, timeoutMs) => {
            await this.mutate((stored) => {
              assertHeld();
              const current = stored.history?.find((r) => r.id === run.id);
              if (current?.status !== "running") return;
              const target = current.targets?.find((t) => t.offerPublicId === dep.offerPublicId);
              if (target?.state === "running") {
                target.stage = stage;
                target.stageStartedAt = new Date().toISOString();
                target.stageTimeoutMs = timeoutMs;
              }
            });
          },
          options.signal,
          options.documentFallback,
          options.document
        );
        last = verdict;
        assertHeld();
        await this.mutate((stored) => {
          assertHeld();
          const ownedRun = stored.history?.find((r) => r.id === run.id);
          if (ownedRun?.status !== "running") return;
          const configs = (stored.depositConfigs ??= {});
          configs[dep.offerPublicId] = {
            ...configs[dep.offerPublicId],
            lastVerifiedAt: verdict.checkedAt,
            lastStatus: verdict.status,
            lastResult: verdict
          };
          // A source upload is used once. Preserve a different document attached during the run.
          if (dep.fileId && configs[dep.offerPublicId]?.fileId === dep.fileId) {
            configs[dep.offerPublicId]!.fileId = null;
            configs[dep.offerPublicId]!.fileName = null;
          }
          const current = stored.history?.find((r) => r.id === run.id);
          if (!current) throw new Error("История запуска отсутствует");
          current.items.push({
            offerPublicId: dep.offerPublicId,
            bankName: dep.bankName,
            productName: dep.productName,
            customPrompt: dep.customPrompt,
            verdict
          });
          const target = current.targets?.find((t) => t.offerPublicId === dep.offerPublicId);
          if (target) target.state = "completed";
          current.completed++;
          if (verdict.status === "matched") current.matchedCount++;
          else if (verdict.status === "mismatch") current.mismatchCount++;
          else current.errorCount++;
          const entry = this.entry(
            verdict.status === "error"
              ? "error"
              : verdict.conditionReview &&
                  (verdict.conditionReview.changed || verdict.conditionReview.unverified)
                ? "warn"
                : "info",
            `${dep.bankName} / ${dep.productName}: ${verdict.summary}`,
            {
              stage: "verify",
              runId: run.id,
              offerPublicId: dep.offerPublicId,
              bankName: dep.bankName,
              productName: dep.productName,
              durationMs: verdict.durationMs,
              timings: verdict.timings,
              diagnostics: verdict.diagnostics,
              provider: settings.provider,
              model: settings.model,
              coverage: verdict.coverage,
              conditionReview: verdict.conditionReview,
              sources: verdict.sources,
              usage: verdict.usage,
              error: verdict.error,
              comparisons: verdict.comparisons?.map((c) => ({
                targetId: c.id,
                label: c.label,
                before: c.before,
                after: c.after,
                status: c.status,
                reason: c.notAppliedReason || c.explanation,
                sourceId: c.sourceId
              }))
            }
          );
          current.logs = [...current.logs, entry].slice(-300);
          stored.logs = [entry, ...(stored.logs ?? [])];
        });
      }
    };
    const workers = Array.from(
      { length: Math.min(settings.concurrency ?? 2, deposits.length) },
      () =>
        worker().catch((error) => {
          fatal = error;
        })
    );
    await Promise.all(workers);
    await this.mutate((data) => {
      const current = data.history?.find((r) => r.id === run.id);
      if (!current || current.status !== "running") return;
      current.status =
        data.cancelRunId === run.id
          ? "cancelled"
          : fatal || current.errorCount === current.total
            ? "failed"
            : "completed";
      for (const target of current.targets ?? [])
        if (target.state !== "completed")
          target.state = current.status === "cancelled" ? "cancelled" : "interrupted";
      current.finishedAt = new Date().toISOString();
      current.logs.push(
        this.entry(
          fatal ? "error" : "info",
          fatal
            ? "Запуск прерван ошибкой сохранения; завершённые результаты сохранены"
            : `Завершено ${current.completed}/${current.total}; ошибок ${current.errorCount}`
        )
      );
      data.lastRunAt = current.finishedAt;
      data.cancelRunId = null;
    });
    if (fatal) throw fatal;
    const finished = await this.loadStoredData();
    if (
      !options.suppressAutoApply &&
      finished.settings?.autoApplyChanges &&
      finished.history?.find((r) => r.id === run.id)?.status === "completed"
    ) {
      for (const item of finished.history.find((r) => r.id === run.id)!.items) {
        if (item.verdict.scope !== "rates_only") continue;
        for (const comparison of item.verdict.comparisons ?? []) {
          if (comparison.application || comparison.status === "matched") continue;
          try {
            const reason = rateUpdateReason(comparison);
            if (reason) throw new Error(`Не применено: ${reason}`);
            const current = await this.loadStoredData();
            if (!current.settings?.autoApplyChanges) break;
            const actor = current.automationActorId
              ? await this.automationRequest(current.automationActorId)
              : null;
            if (!actor)
              throw new Error(
                "Нет действующего пользователя с правом изменения и публикации ставок"
              );
            await this.applySaved(
              { runId: run.id, offerPublicId: item.offerPublicId, targetId: comparison.id },
              actor
            );
          } catch (error) {
            const message = error instanceof Error ? error.message : "Ошибка применения ставки";
            await this.recordRateFailure(run.id, item.offerPublicId, comparison.id, message);
          }
        }
      }
      last =
        (await this.loadStoredData()).history?.find((r) => r.id === run.id)?.items.at(-1)
          ?.verdict ?? last;
    }
    return last;
  }
  private async automationRequest(publicId: string): Promise<CrmAuthenticatedRequest | null> {
    const [user] = await this.connection.database
      .select()
      .from(crmUsers)
      .where(
        and(
          eq(crmUsers.publicId, publicId),
          eq(crmUsers.status, "active"),
          isNull(crmUsers.archivedAt)
        )
      );
    if (!user) return null;
    const grants = await this.connection.database
      .select({ code: permissions.code })
      .from(crmUserRoles)
      .innerJoin(roles, eq(roles.id, crmUserRoles.roleId))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(crmUserRoles.userId, user.id));
    const granted = grants.map((g) => g.code);
    if (!["catalog.product.write", "catalog.version.publish"].every((p) => granted.includes(p)))
      return null;
    return {
      id: `ai-auto-${randomUUID()}`,
      ip: "127.0.0.1",
      crmAuth: { user, permissions: granted }
    } as unknown as CrmAuthenticatedRequest;
  }
  async getActiveRunProgress() {
    const data = await this.loadStoredData();
    const run = data.history?.find((r) => r.status === "running");
    return run
      ? {
          runId: run.id,
          total: run.total,
          completed: run.completed,
          matched: run.matchedCount,
          mismatched: run.mismatchCount,
          errors: run.errorCount,
          targets: run.targets ?? [],
          items: run.items
        }
      : null;
  }
  async cancelRun(): Promise<void> {
    await this.mutate((data) => {
      data.cancelRunId = data.history?.find((r) => r.status === "running")?.id ?? null;
    });
  }
  async checkSchedule(): Promise<void> {
    const automation = await this.connection.pool.query<{ enabled: boolean }>(
      "SELECT COALESCE((settings->>'enabled')::boolean, false) AS enabled FROM content.catalog_automation_settings WHERE key = 'primary'"
    );
    if (automation.rows[0]?.enabled) return;
    const data = await this.loadStoredData();
    const key = dueScheduleKey(this.settings(data).schedule);
    if (
      key &&
      key !== data.lastScheduledRunDateKey &&
      !data.history?.some((r) => r.status === "running")
    )
      await this.runAllBatch("schedule");
  }
  async clearLogs(): Promise<void> {
    await this.mutate((data) => {
      data.logs = [];
    });
  }
  async clearHistory(): Promise<void> {
    await this.mutate((data) => {
      data.history = [];
      data.cancelRunId = null;
    });
  }
  async clearDepositResult(offerPublicId: string): Promise<void> {
    await this.mutate((data) => {
      if (data.depositConfigs?.[offerPublicId]) {
        data.depositConfigs[offerPublicId].lastResult = null;
        data.depositConfigs[offerPublicId].lastStatus = "not_checked";
        data.depositConfigs[offerPublicId].lastVerifiedAt = null;
      }
      if (data.history) {
        for (const run of data.history) {
          run.items = run.items.filter((item) => item.offerPublicId !== offerPublicId);
        }
      }
    });
  }
  async clearAllResults(): Promise<void> {
    await this.mutate((data) => {
      data.history = [];
      data.cancelRunId = null;
      if (data.depositConfigs) {
        for (const cfg of Object.values(data.depositConfigs)) {
          cfg.lastResult = null;
          cfg.lastStatus = "not_checked";
          cfg.lastVerifiedAt = null;
        }
      }
    });
  }
}
