import {
  normalizeProductEditorValues,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import { isDeepStrictEqual } from "node:util";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { editorDraftView, publishEditorDraft } from "../crm-catalog/publish-editor-draft.js";
import { applyComparedRate } from "./apply-rate.js";
import {
  applyCardPlan,
  cardSnapshotHash,
  norm,
  removeConditionFromValues,
  setComparedText
} from "./card-changes.js";
import { buildAuditTargets } from "./audit-targets.js";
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
import { DocumentParserService } from "./document-parser.service.js";
import { GeminiClientService } from "./gemini-client.service.js";
import {
  boundedText,
  httpUrl,
  publicId,
  record,
  validateSettings
} from "./ai-rate-auditor.input.js";
import { dueScheduleKey, nextScheduleTime } from "./schedule.js";

export const DEFAULT_SETTINGS: AiAuditorSettings = {
  provider: "gemini",
  apiKey: "",
  baseUrl: "https://generativelanguage.googleapis.com",
  model: "gemini-3.8-flash",
  temperature: 0.1,
  thinkingLevel: "medium",
  maxOutputTokens: 8192,
  maxInputChars: 120000,
  concurrency: 2,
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
  defaultPrompt:
    "Проверь базовую процентную ставку по вкладу на официальном сайте или в тарифах банка. Не учитывай промо-надбавки за новые деньги или подписки, если не указано иное. Отдельно проверь сопоставимость срока, суммы, валюты и ограничений. Тщательно анализируй условия, отличай базовые ставки от условных (надбавок). Если данных недостаточно, укажи это в результатах для ручной проверки.",
  autoUpdateDrafts: false,
  autoApplyChanges: false
};
interface StoredData {
  automationActorId?: string;
  settings?: AiAuditorSettings;
  depositConfigs?: Record<string, Partial<DepositAiConfig>>;
  history?: AiAuditRunRecord[];
  logs?: AiAuditLogEntry[];
  lastRunAt?: string | null;
  lastScheduledRunDateKey?: string;
  lastDailyCleanupDateKey?: string;
  cancelRunId?: string | null;
}
function settingsView(settings: AiAuditorSettings): AiAuditorSettings {
  return { ...settings, apiKey: "", apiKeyConfigured: !!settings.apiKey };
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
  private dailyCleanup(data: StoredData): boolean {
    const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(
      new Date()
    );
    if (data.lastDailyCleanupDateKey === todayKey) return false;
    data.lastDailyCleanupDateKey = todayKey;
    // Prune history from previous days
    if (data.history && data.history.length > 0) {
      data.history = data.history.filter((run) => {
        try {
          const runDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(
            new Date(run.startedAt)
          );
          return runDate === todayKey;
        } catch {
          return false;
        }
      });
    }
    // Also reset previous days' deposit results
    if (data.depositConfigs) {
      for (const cfg of Object.values(data.depositConfigs)) {
        if (cfg.lastVerifiedAt) {
          try {
            const verDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(
              new Date(cfg.lastVerifiedAt)
            );
            if (verDate < todayKey) {
              cfg.lastResult = null;
              cfg.lastStatus = "not_checked";
              cfg.lastVerifiedAt = null;
            }
          } catch {
            // Keep if date parsing fails
          }
        }
      }
    }
    return true;
  }
  private async loadStoredData(): Promise<StoredData> {
    const result = await this.connection.pool.query<{ data: StoredData }>(
      "SELECT data FROM content.ai_auditor_state WHERE key = 'primary'"
    );
    return result.rows[0]?.data ?? {};
  }
  // Row lock protects read/modify/write across processes, including settings edited during runs.
  private async mutate(update: (data: StoredData) => void): Promise<void> {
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
      this.dailyCleanup(data);
      update(data);
      if (data.history) data.history = data.history.slice(0, 40);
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
  private entry(level: AiAuditLogEntry["level"], message: string): AiAuditLogEntry {
    return { timestamp: new Date().toISOString(), level, message };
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
      auditTargets: buildAuditTargets(row.rateBands, row.extraConditions, row.specialConditions),
      editorValues: (row.extraConditions as { editorValues?: ProductEditorValues } | null)
        ?.editorValues
    }));
  }
  private async deposits(data: StoredData): Promise<DepositAiConfig[]> {
    return (await this.fetchAllDeposits()).map((d) => {
      const cfg = data.depositConfigs?.[d.offerPublicId];
      return {
        ...d,
        sourceUrl: cfg?.sourceUrl ?? d.versionSourceUrl ?? "",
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
    const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(
      new Date()
    );
    const raw = await this.loadStoredData();
    if (raw.lastDailyCleanupDateKey !== todayKey) {
      await this.mutate(() => {
        // dailyCleanup automatically called in mutate
      });
    }
    const data = await this.loadStoredData();
    const settings = this.settings(data);
    const deposits = await this.deposits(data);
    const active = data.history?.find((r) => r.status === "running");
    return {
      settings: settingsView(settings),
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
        matched: deposits.filter((d) => d.lastStatus === "matched").length,
        mismatched: deposits.filter((d) => d.lastStatus === "mismatch").length,
        errors: deposits.filter((d) => d.lastStatus === "error").length,
        notChecked: deposits.filter((d) => d.lastStatus === "not_checked").length
      }
    };
  }
  async applyRate(
    input: ApplyAiRateRequest,
    request: CrmAuthenticatedRequest
  ): Promise<ApplyAiRateResponse> {
    return this.applySaved(input, request, false);
  }
  async applyChanges(input: ApplyAiCardRequest, request: CrmAuthenticatedRequest) {
    const changeId = input.changeId === undefined ? undefined : publicId(input.changeId);
    return this.applySaved({ ...input, targetId: "card" }, request, true, changeId);
  }
  async removeCondition(
    input: RemoveAiConditionRequest,
    request: CrmAuthenticatedRequest
  ): Promise<RemoveAiConditionResponse> {
    const res = await this.applySaved(input, request, false, undefined, true);
    return { removedAt: res.appliedAt };
  }
  async dismissComparison(
    input: DismissAiComparisonRequest,
    request: CrmAuthenticatedRequest
  ): Promise<DismissAiComparisonResponse> {
    const body = record(input);
    const runId = publicId(body.runId),
      offerId = publicId(body.offerPublicId);
    const targetId = body.targetId ? boundedText(body.targetId, "Пункт сравнения", 500) : undefined;
    const changeId = body.changeId ? publicId(body.changeId) : undefined;
    if (!targetId && !changeId) {
      throw new BadRequestException("Укажите targetId или changeId для отклонения.");
    }
    return this.connection.database.transaction(async (tx) => {
      const [state] = await tx
        .select()
        .from(aiAuditorState)
        .where(eq(aiAuditorState.key, "primary"))
        .for("update");
      const data = (state?.data ?? {}) as StoredData;
      const run = data.history?.find((r) => r.id === runId);
      const item = run?.items.find((i) => i.offerPublicId === offerId);
      if (!run || !item) {
        throw new NotFoundException("Результат проверки не найден.");
      }
      const latest = data.depositConfigs?.[offerId]?.lastResult;
      const actor = request.crmAuth!.user;
      const application = {
        appliedAt: new Date().toISOString(),
        appliedBy: `${actor.displayName} (отклонено)`
      };
      let label = "";

      if (changeId) {
        const change = item.verdict.cardPlan?.changes.find((c) => c.id === changeId);
        if (!change) throw new NotFoundException("Изменение карточки не найдено.");
        change.application = application;
        label = change.label;
        const latestChange = latest?.cardPlan?.changes.find((c) => c.id === changeId);
        if (latestChange) latestChange.application = application;
        if (item.verdict.cardPlan?.changes.every((c) => c.application)) {
          item.verdict.cardPlan.application = application;
          if (latest?.cardPlan) latest.cardPlan.application = application;
        }
      } else if (targetId) {
        const comparison = item.verdict.comparisons?.find((c) => c.id === targetId);
        if (!comparison) throw new NotFoundException("Пункт сравнения не найден.");
        comparison.application = application;
        comparison.status = "matched";
        label = comparison.label;
        const latestComparison = latest?.comparisons?.find((c) => c.id === targetId);
        if (latestComparison) {
          latestComparison.application = application;
          latestComparison.status = "matched";
        }
      }

      const unresolvedComparisons = (item.verdict.comparisons ?? []).filter(
        (c) => (c.status === "mismatch" || c.status === "unverified") && !c.application
      );
      const unresolvedChanges = (item.verdict.cardPlan?.changes ?? []).filter(
        (c) => !c.application
      );
      if (unresolvedComparisons.length === 0 && unresolvedChanges.length === 0) {
        item.verdict.status = "matched";
        if (latest) latest.status = "matched";
        if (data.depositConfigs?.[offerId]) {
          data.depositConfigs[offerId].lastStatus = "matched";
        }
      }

      const log = this.entry(
        "info",
        `${item.bankName} / ${item.productName}: отклонено предупреждение «${label}», текущее значение оставлено в базе`
      );
      run.logs.push(log);
      data.logs = [log, ...(data.logs ?? [])].slice(0, 300);

      await tx
        .update(aiAuditorState)
        .set({ data: { ...data }, updatedAt: new Date() })
        .where(eq(aiAuditorState.key, "primary"));

      return { dismissedAt: application.appliedAt };
    });
  }
  private async applySaved(
    input: ApplyAiRateRequest,
    request: CrmAuthenticatedRequest,
    wholeCard: boolean,
    changeId?: string,
    isRemoveCondition?: boolean
  ): Promise<ApplyAiRateResponse> {
    const body = record(input);
    const runId = publicId(body.runId),
      offerId = publicId(body.offerPublicId);
    const targetId = boundedText(body.targetId, "Пункт сравнения", 500);
    return this.connection.database.transaction(async (tx) => {
      const [state] = await tx
        .select()
        .from(aiAuditorState)
        .where(eq(aiAuditorState.key, "primary"))
        .for("update");
      const data = (state?.data ?? {}) as StoredData;
      const run = data.history?.find((r) => r.id === runId);
      const item = run?.items.find((i) => i.offerPublicId === offerId);
      const comparison = item?.verdict.comparisons?.find((c) => c.id === targetId);
      const plan = item?.verdict.cardPlan;
      const selectedChange = changeId ? plan?.changes.find((c) => c.id === changeId) : undefined;
      if (changeId && !selectedChange)
        throw new NotFoundException("Выбранное изменение карточки не найдено.");
      if (!run || !item || (wholeCard ? !plan : !comparison))
        throw new NotFoundException("Результат проверки не найден.");
      const receipt = selectedChange
        ? (selectedChange.application ?? plan?.application)
        : wholeCard
          ? plan?.application
          : comparison?.application;
      if (receipt) return { appliedAt: receipt.appliedAt, alreadyApplied: true };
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
      const archive =
        wholeCard && !selectedChange && plan!.changes.some((c) => c.type === "archive");
      if (wholeCard && cardSnapshotHash(published) !== plan!.snapshotHash)
        throw new ConflictException("Карточка изменилась после анализа. Запустите новую проверку.");

      if (comparison && body.value !== undefined && body.value !== null) {
        if (comparison.unit === "percent") {
          const num = Number(body.value);
          if (!Number.isFinite(num) || num < 0 || num > 100) {
            throw new BadRequestException("Ставка должна быть числом от 0% до 100%.");
          }
          comparison.after = num;
        } else {
          comparison.after = String(body.value);
        }
      }

      const values = archive
        ? published
        : wholeCard
          ? applyCardPlan(
              published,
              selectedChange ? { ...plan!, changes: [selectedChange] } : plan!,
              selectedChange ? [] : (item.verdict.comparisons ?? [])
            )
          : isRemoveCondition
            ? removeConditionFromValues(published, targetId)
            : comparison!.unit === "percent"
              ? applyComparedRate(published, comparison!, true)
              : (() => {
                  const next = structuredClone(published);
                  try {
                    setComparedText(next, comparison!.id, String(comparison!.after ?? ""));
                    return next;
                  } catch (e) {
                    if (
                      norm(String(comparison!.before)) === norm(String(comparison!.after)) ||
                      comparison!.id.startsWith("period:") ||
                      comparison!.id.startsWith("formula:") ||
                      comparison!.id === "legacy:special"
                    ) {
                      return next;
                    }
                    throw e;
                  }
                })();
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
        action: archive
          ? "catalog.ai_product.archived"
          : wholeCard
            ? "catalog.ai_card.applied"
            : isRemoveCondition
              ? "catalog.ai_condition.removed"
              : "catalog.ai_rate.applied",
        actorUserId: actor.id,
        entityType: "catalog.product_editor_draft",
        entityPublicId: draft.publicId,
        requestId: request.id,
        ipAddress: request.ip,
        beforeState: editorDraftView(draft),
        afterState: {
          ...editorDraftView(updated!),
          aiAudit: wholeCard
            ? {
                runId,
                changes: selectedChange ? [selectedChange] : plan!.changes,
                archived: archive,
                manuallyConfirmed: !!selectedChange
              }
            : {
                runId,
                targetId,
                before: comparison!.before,
                after: comparison!.after,
                removed: isRemoveCondition
              }
        }
      });
      if (archive) {
        const archived = await tx
          .update(depositProducts)
          .set({
            status: "archived",
            archivedAt: new Date(),
            updatedAt: new Date(),
            updatedBy: actor.id,
            revision: product.revision + 1n
          })
          .where(
            and(
              eq(depositProducts.id, product.id),
              eq(depositProducts.revision, product.revision),
              isNull(depositProducts.archivedAt)
            )
          )
          .returning({ id: depositProducts.id });
        if (!archived.length) throw new ConflictException("Продукт изменился после анализа.");
        await tx
          .update(productEditorDrafts)
          .set({ status: "archived" })
          .where(eq(productEditorDrafts.publicId, draft.publicId));
      } else
        await publishEditorDraft(
          tx,
          draft.publicId,
          updated!.revision,
          request,
          current.id,
          product.revision
        );
      const application = {
        appliedAt: new Date().toISOString(),
        appliedBy: isRemoveCondition ? `${actor.displayName} (удалено)` : actor.displayName
      };
      if (selectedChange) {
        selectedChange.application = application;
        const selectedLatest = latest.cardPlan?.changes.find((c) => c.id === changeId);
        if (selectedLatest) selectedLatest.application = application;
        // Rebase only over this known, atomically published change; external edits still conflict.
        const [savedOffer] = await tx
          .select()
          .from(depositOffers)
          .where(eq(depositOffers.id, offer.id));
        const [savedVersion] = await tx
          .select()
          .from(depositOfferVersions)
          .where(eq(depositOfferVersions.id, savedOffer!.currentPublishedVersionId!));
        const hash = cardSnapshotHash(
          (savedVersion!.extraConditions as { editorValues: ProductEditorValues }).editorValues
        );
        plan!.snapshotHash = hash;
        if (latest.cardPlan) latest.cardPlan.snapshotHash = hash;
        if (
          plan!.changes.every((c) => c.application) &&
          !item.verdict.comparisons?.some((c) => c.status === "mismatch" && !c.application)
        ) {
          plan!.application = application;
          delete plan!.applyError;
          if (latest.cardPlan) {
            latest.cardPlan.application = application;
            delete latest.cardPlan.applyError;
          }
        }
      } else if (wholeCard) {
        plan!.application = application;
        delete plan!.applyError;
        if (latest.cardPlan) {
          latest.cardPlan.application = application;
          delete latest.cardPlan.applyError;
        }
        if (!archive)
          for (const c of item.verdict.comparisons ?? [])
            if (c.status === "mismatch") {
              c.application = application;
              const currentComparison = latest.comparisons?.find((v) => v.id === c.id);
              if (currentComparison) currentComparison.application = application;
            }
      } else comparison!.application = application;
      const latestComparison = latest.comparisons?.find((c) => c.id === targetId);
      if (latestComparison) latestComparison.application = application;

      const unresolvedComparisons = (item.verdict.comparisons ?? []).filter(
        (c) => (c.status === "mismatch" || c.status === "unverified") && !c.application
      );
      const unresolvedChanges = (item.verdict.cardPlan?.changes ?? []).filter(
        (c) => !c.application
      );
      if (unresolvedComparisons.length === 0 && unresolvedChanges.length === 0) {
        item.verdict.status = "matched";
        if (latest) latest.status = "matched";
        if (data.depositConfigs?.[offerId]) {
          data.depositConfigs[offerId].lastStatus = "matched";
        }
      }

      const log = this.entry(
        "info",
        wholeCard
          ? `${item.bankName} / ${item.productName}: ${selectedChange ? `подтверждено и опубликовано условие «${selectedChange.label}»` : archive ? "вклад перенесён в архив" : "изменения карточки применены и опубликованы"}`
          : isRemoveCondition
            ? `${item.bankName} / ${item.productName}: условие «${comparison!.label}» удалено из базы и опубликовано`
            : comparison!.unit === "percent"
              ? `${item.bankName} / ${item.productName}: применена ставка «${comparison!.label}» ${comparison!.before}% → ${comparison!.after}%`
              : `${item.bankName} / ${item.productName}: применено изменение «${comparison!.label}» → ${comparison!.after}`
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
    if (body.clearApiKey !== undefined && typeof body.clearApiKey !== "boolean")
      throw new BadRequestException("Некорректный флаг удаления ключа");
    const allowed = [...Object.keys(DEFAULT_SETTINGS), "apiKeyConfigured", "clearApiKey"];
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
      saved = {
        ...previous,
        ...input,
        apiKey: input.clearApiKey ? "" : input.apiKey?.trim() || previous.apiKey,
        schedule: { ...previous.schedule, ...input.schedule }
      };
      validateSettings(saved);
      delete saved.clearApiKey;
      delete saved.apiKeyConfigured;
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
    if (!req.apiKey && (req.baseUrl !== saved.baseUrl || req.provider !== saved.provider))
      throw new BadRequestException("Для другого шлюза введите ключ заново");
    const config = { ...saved, ...req, apiKey: req.apiKey || saved.apiKey };
    validateSettings(config);
    const result = await this.geminiClient.testConnection(config);
    await this.logEntry(result.success ? "info" : "warn", result.message);
    return result;
  }
  async uploadDocument(input: unknown): Promise<{ publicId: string }> {
    const body = record(input);
    const name = boundedText(body.fileName, "Имя файла", 240);
    const mime = boundedText(body.mimeType, "Тип файла", 200);
    const encoded = boundedText(body.dataBase64, "Файл", 14_000_000);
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
      if (url) httpUrl(url);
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
    if (req.fileId) await this.readDocument(req.fileId);
    await this.mutate((data) => {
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
    settings: AiAuditorSettings
  ): Promise<AiAuditVerdict> {
    const start = Date.now();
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
        doc = await this.documentParser.parseSources(
          deposit.sourceUrl,
          deposit.customPrompt,
          deposit.productName
        );
        source = deposit.sourceUrl || doc.sources?.[0]?.url || "Источники из промпта";
      }
      const verdict = await this.geminiClient.auditDepositRate(
        settings,
        {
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
        },
        doc,
        source,
        deposit.fileId ? "file" : "url"
      );
      return { ...verdict, durationMs: Date.now() - start };
    } catch (error) {
      return { ...this.errorVerdict(deposit, error), durationMs: Date.now() - start };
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
  private async startRun(
    triggeredBy: AiAuditRunRecord["triggeredBy"],
    req?: VerifySingleDepositRequest,
    onlyErrors = false
  ) {
    const release = await this.acquireLock();
    if (!release)
      throw new ConflictException(
        "Проверка уже выполняется. Дождитесь завершения или остановите её"
      );
    try {
      const data = await this.loadStoredData();
      const settings = this.settings(data);
      validateSettings(settings);
      if (!settings.apiKey) throw new BadRequestException("Сначала настройте API ключ");
      const all = await this.deposits(data);
      let deposits = all.filter(
        (d) =>
          d.enabled &&
          (d.sourceUrl || d.fileId || promptUrls(d.customPrompt).length) &&
          (!onlyErrors || d.lastStatus === "error")
      );
      if (req) {
        const found = all.find((d) => d.offerPublicId === req.offerPublicId);
        if (!found) throw new NotFoundException("Вклад не найден");
        deposits = [
          {
            ...found,
            customPrompt: req.customPrompt ?? found.customPrompt,
            sourceUrl: req.sourceUrl ?? found.sourceUrl,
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
        configuration: {
          provider: settings.provider,
          model: settings.model,
          defaultPrompt: settings.defaultPrompt,
          maxOutputTokens: settings.maxOutputTokens ?? 8192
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
            `Запущена проверка ${deposits.length} вкладов; модель ${settings.model}`
          )
        ]
      };
      await this.mutate((stored) => {
        this.recover(stored);
        stored.history = [run, ...(stored.history ?? [])];
        stored.cancelRunId = null;
        if (dateKey) stored.lastScheduledRunDateKey = dateKey;
      });
      const completion = this.executeRun(run, deposits, settings, release.assertHeld).finally(
        release
      );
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
    assertHeld: () => void
  ): Promise<AiAuditVerdict | undefined> {
    let index = 0;
    let last: AiAuditVerdict | undefined;
    let fatal: unknown;
    const worker = async () => {
      while (index < deposits.length) {
        assertHeld();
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
          if (target) target.state = "running";
          claimed = true;
        });
        if (!claimed) return;
        const verdict = await this.audit(dep, settings);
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
            verdict.status === "error" ? "error" : "info",
            `${dep.bankName} / ${dep.productName}: ${verdict.summary}`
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
      finished.settings?.autoApplyChanges &&
      finished.history?.find((r) => r.id === run.id)?.status === "completed"
    ) {
      for (const item of finished.history.find((r) => r.id === run.id)!.items) {
        const plan = item.verdict.cardPlan;
        if (
          !plan ||
          plan.application ||
          (!plan.changes.length && !item.verdict.comparisons?.some((c) => c.status === "mismatch"))
        )
          continue;
        try {
          if (!plan.autoEligible)
            throw new Error(
              "Автоприменение пропущено: проверка неполная или доказательства требуют ручной проверки."
            );
          const current = await this.loadStoredData();
          if (!current.settings?.autoApplyChanges) break;
          const actor = current.automationActorId
            ? await this.automationRequest(current.automationActorId)
            : null;
          if (!actor)
            throw new Error(
              "Автоприменение остановлено: нет действующего пользователя с правом публикации."
            );
          await this.applyChanges({ runId: run.id, offerPublicId: item.offerPublicId }, actor);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Ошибка автоприменения";
          await this.mutate((data) => {
            const record = data.history
              ?.find((r) => r.id === run.id)
              ?.items.find((i) => i.offerPublicId === item.offerPublicId);
            if (record?.verdict.cardPlan) record.verdict.cardPlan.applyError = message;
            const latest = data.depositConfigs?.[item.offerPublicId]?.lastResult;
            if (latest?.checkedAt === item.verdict.checkedAt && latest.cardPlan)
              latest.cardPlan.applyError = message;
            const log = this.entry("warn", `${item.bankName} / ${item.productName}: ${message}`);
            data.logs = [log, ...(data.logs ?? [])];
            data.history?.find((r) => r.id === run.id)?.logs.push(log);
          });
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
    const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(
      new Date()
    );
    const data = await this.loadStoredData();
    if (data.lastDailyCleanupDateKey !== todayKey) {
      await this.mutate(() => {
        // dailyCleanup automatically called in mutate
      });
    }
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
