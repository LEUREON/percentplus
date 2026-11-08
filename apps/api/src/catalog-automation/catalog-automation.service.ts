import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { PoolClient } from "pg";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  crmUsers,
  crmUserRoles,
  roles,
  rolePermissions,
  permissions
} from "@bank-scanner/database/schema";
import {
  DEFAULT_AUTOMATION_SETTINGS,
  type AutomationBank,
  type AutomationEvent,
  type AutomationRun,
  type AutomationSettings,
  type AutomationStatus,
  type AutomationTask
} from "@bank-scanner/contracts/catalog-automation";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type { EditorTransaction } from "../crm-catalog/publish-editor-draft.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { localDateTime, nextScheduleTime } from "../ai-rate-auditor/schedule.js";
import { AiRateAuditorService } from "../ai-rate-auditor/ai-rate-auditor.service.js";
import { AutomationGatewayTimeout } from "../ai-rate-auditor/audit-request-error.js";
import { CatalogAutomationExecutor } from "./catalog-automation-executor.service.js";
import { automationRetryDelay, automationSettings } from "./catalog-automation.policy.js";
import { documentFallbackConfig } from "../ai-rate-auditor/document-model-fallback.js";
import { diagnosticError, diagnosticErrorCode, diagnosticErrorType, diagnosticRequestId } from "@bank-scanner/contracts/diagnostics";
import { logDiagnostic } from "../runtime-diagnostics.js";

const REQUIRED_PERMISSIONS = [
  "site.settings.manage",
  "catalog.read",
  "catalog.offer.write",
  "catalog.product.write",
  "catalog.version.publish"
];
type Stored = { settings: AutomationSettings; actor_public_id: string | null };
type Claimed = {
  id: string;
  run_id: string;
  bank_public_id: string;
  kind: "discover" | "refresh";
  attempts: number;
  actor_public_id: string;
  settings: AutomationSettings;
  lease_token: string;
  events: AutomationEvent[];
};
class BudgetReached extends Error {}

@Injectable()
export class CatalogAutomationService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private busy = false;
  private stopping = false;
  private controller: AbortController | undefined;
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection,
    @Inject(CatalogAutomationExecutor) private readonly executor: CatalogAutomationExecutor,
    @Inject(AiRateAuditorService) private readonly auditor: AiRateAuditorService
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), 15000);
    this.timer.unref();
    void this.tick();
  }
  onModuleDestroy() {
    this.stopping = true;
    clearInterval(this.timer);
    this.controller?.abort();
  }
  private async stored(client: Pick<PoolClient, "query"> = this.connection.pool): Promise<Stored> {
    const { rows } = await client.query<Stored>(
      "SELECT settings, actor_public_id FROM content.catalog_automation_settings WHERE key='primary'"
    );
    return {
      settings: { ...DEFAULT_AUTOMATION_SETTINGS, ...rows[0]?.settings },
      actor_public_id: rows[0]?.actor_public_id ?? null
    };
  }
  async getStatus(): Promise<AutomationStatus> {
    const { settings } = await this.stored();
    const day = localDateTime(new Date(), settings.timezone).date;
    const [banks, runs, tasks, counts, budget] = await Promise.all([
      this.connection.pool.query<AutomationBank>(
        `SELECT public_id AS "publicId", name, website_url AS "websiteUrl" FROM catalog.bank WHERE status='active' AND archived_at IS NULL ORDER BY name`
      ),
      this.connection.pool.query<AutomationRun>(
        `SELECT r.id, r.trigger, CASE WHEN bool_or(t.status='running') THEN 'running' WHEN bool_or(t.status IN ('queued','retry')) THEN 'queued' WHEN bool_or(t.status='attention') THEN 'attention' ELSE 'completed' END AS status, r.created_at::text AS "createdAt", r.finished_at::text AS "finishedAt", count(t.id)::int AS total, count(t.id) FILTER (WHERE t.status='completed')::int AS completed, count(t.id) FILTER (WHERE t.status='attention')::int AS failed FROM content.catalog_automation_run r LEFT JOIN content.catalog_automation_task t ON t.run_id=r.id GROUP BY r.id ORDER BY r.created_at DESC LIMIT 20`
      ),
      this.connection.pool.query<AutomationTask>(
        `SELECT t.id,t.run_id AS "runId",t.bank_public_id AS "bankPublicId",t.bank_name AS "bankName",t.kind,t.status,t.attempts,t.next_attempt_at::text AS "nextAttemptAt",t.started_at::text AS "startedAt",t.finished_at::text AS "finishedAt",t.last_error AS "lastError",COALESCE((SELECT jsonb_agg(e.value - 'details') FROM jsonb_array_elements(t.events) e(value)), '[]'::jsonb) AS events FROM content.catalog_automation_task t JOIN content.catalog_automation_run r ON r.id=t.run_id ORDER BY r.created_at DESC,t.started_at DESC NULLS LAST,t.bank_name LIMIT 300`
      ),
      this.connection.pool.query<{ queued: number; running: number; attention: number }>(
        `SELECT count(*) FILTER (WHERE status IN ('queued','retry'))::int AS queued,count(*) FILTER (WHERE status='running')::int AS running,count(*) FILTER (WHERE status='attention')::int AS attention FROM content.catalog_automation_task`
      ),
      this.connection.pool.query<{ model_calls: number }>(
        "SELECT model_calls FROM content.catalog_automation_budget WHERE day=$1",
        [day]
      )
    ]);
    const schedule = {
      enabled: settings.enabled,
      frequency: "daily" as const,
      timeOfDay: settings.timeOfDay,
      timezone: settings.timezone,
      daysOfWeek: [],
      dayOfMonth: 1
    };
    return {
      settings,
      banks: banks.rows,
      runs: runs.rows,
      tasks: tasks.rows,
      summary: {
        ...counts.rows[0]!,
        modelCallsToday: budget.rows[0]?.model_calls ?? 0,
        nextRunAt: nextScheduleTime(schedule)?.toISOString() ?? null
      }
    };
  }
  async getRunReport(id: string): Promise<{ run: AutomationRun; tasks: AutomationTask[] }> {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
      throw new BadRequestException("Некорректный номер запуска.");
    const runs = await this.connection.pool.query<AutomationRun>(
      `SELECT r.id, r.trigger, CASE WHEN bool_or(t.status='running') THEN 'running' WHEN bool_or(t.status IN ('queued','retry')) THEN 'queued' WHEN bool_or(t.status='attention') THEN 'attention' ELSE 'completed' END AS status, r.created_at::text AS "createdAt", r.finished_at::text AS "finishedAt", count(t.id)::int AS total, count(t.id) FILTER (WHERE t.status='completed')::int AS completed, count(t.id) FILTER (WHERE t.status='attention')::int AS failed FROM content.catalog_automation_run r LEFT JOIN content.catalog_automation_task t ON t.run_id=r.id WHERE r.id=$1 GROUP BY r.id`,
      [id]
    );
    if (!runs.rows[0]) throw new NotFoundException("Запуск не найден.");
    const tasks = await this.connection.pool.query<AutomationTask>(
      `SELECT t.id,t.run_id AS "runId",t.bank_public_id AS "bankPublicId",t.bank_name AS "bankName",t.kind,t.status,t.attempts,t.next_attempt_at::text AS "nextAttemptAt",t.started_at::text AS "startedAt",t.finished_at::text AS "finishedAt",t.last_error AS "lastError",t.events FROM content.catalog_automation_task t WHERE t.run_id=$1 ORDER BY t.bank_name,t.kind`,
      [id]
    );
    return { run: runs.rows[0], tasks: tasks.rows };
  }
  async getRunDiagnostics(id: string) {
    const { run, tasks } = await this.getRunReport(id);
    return {
      schema: "procentplus-automation-diagnostics-v1",
      generatedAt: new Date().toISOString(),
      run,
      tasks: tasks.map(({ id, bankPublicId, kind, status, attempts, nextAttemptAt, startedAt, finishedAt, events }) => ({
        id, bankPublicId, kind, status, attempts, nextAttemptAt, startedAt, finishedAt,
        omittedEvents: Math.max(0, events.length - 500),
        events: events.slice(-500).map(({ at, level, action, productPublicId, details }) => {
          const reason = details?.reason;
          const errorType = diagnosticErrorType(details?.errorType);
          const errorCode = diagnosticErrorCode(details?.errorCode);
          return {
            at, level, action,
            ...(diagnosticRequestId(productPublicId) ? { productPublicId } : {}),
            ...(diagnosticRequestId(details?.requestId) ? { requestId: details?.requestId } : {}),
            ...(typeof details?.attempt === "number" ? { attempt: details.attempt } : {}),
            ...(typeof details?.delayMs === "number" ? { delayMs: details.delayMs } : {}),
            ...(typeof details?.durationMs === "number" ? { durationMs: details.durationMs } : {}),
            ...(typeof reason === "string" && ["budget", "cancelled", "execution_failed", "lease_expired", "gateway_timeout"].includes(reason)
              ? { reason } : {}),
            ...(errorType ? { errorType } : {}),
            ...(errorCode ? { errorCode } : {})
          };
        })
      }))
    };
  }
  async updateSettings(
    raw: unknown,
    request: CrmAuthenticatedRequest
  ): Promise<AutomationSettings> {
    await this.actor(request.crmAuth!.user.publicId);
    const input = raw as Partial<AutomationSettings>;
    const client = await this.connection.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT key FROM content.catalog_automation_settings WHERE key='primary' FOR UPDATE"
      );
      const previous = await this.stored(client);
      if (input?.revision !== previous.settings.revision)
        throw new ConflictException("Настройки уже изменились. Обновите страницу.");
      const settings = automationSettings(raw, previous.settings);
      settings.revision++;
      if (settings.enabled) {
        if (
          ![
            settings.discoverProducts,
            settings.updateRates,
            settings.updateConditions,
            settings.archiveProducts
          ].some(Boolean)
        )
          throw new BadRequestException("Выберите хотя бы одно действие автоматизации.");
        const eligibleBanks = await client.query(
          "SELECT 1 FROM catalog.bank WHERE status='active' AND archived_at IS NULL AND NOT(public_id=ANY($1::uuid[])) LIMIT 1",
          [settings.excludedBankIds]
        );
        if (!eligibleBanks.rows.length)
          throw new BadRequestException("Добавьте активный банк или включите его в автоматизацию.");
      }
      if (settings.enabled || settings.documentFallbackEnabled) {
        const config = await this.auditor.productDraftConnectionConfig();
        if (!config.apiKey)
          throw new BadRequestException(
            "Сначала настройте подключение к ИИ в разделе проверки ставок."
          );
        if (settings.documentFallbackEnabled)
          documentFallbackConfig(config, settings.documentFallbackModel);
      }
      await client.query(
        "UPDATE content.catalog_automation_settings SET settings=$1, actor_public_id=$2, updated_at=now() WHERE key='primary'",
        [JSON.stringify(settings), request.crmAuth!.user.publicId]
      );
      if (previous.settings.enabled && !settings.enabled) await this.cancelRuns(client);
      await client.query("COMMIT");
      return settings;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  private async cancelRuns(client: Pick<PoolClient, "query">) {
    await client.query(
      "UPDATE content.catalog_automation_run SET cancelled=true WHERE finished_at IS NULL"
    );
    await client.query(
      "UPDATE content.catalog_automation_task SET status='attention',last_error='Остановлено пользователем',finished_at=now() WHERE status IN ('queued','retry')"
    );
  }
  async pause(request: CrmAuthenticatedRequest): Promise<AutomationSettings> {
    const client = await this.connection.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT key FROM content.catalog_automation_settings WHERE key='primary' FOR UPDATE"
      );
      const { settings } = await this.stored(client);
      settings.enabled = false;
      settings.revision++;
      await client.query(
        "UPDATE content.catalog_automation_settings SET settings=$1,updated_at=now() WHERE key='primary'",
        [JSON.stringify(settings)]
      );
      await this.cancelRuns(client);
      await client.query("COMMIT");
      this.controller?.abort(
        new Error(`Остановлено пользователем ${request.crmAuth!.user.displayName}`)
      );
      await this.finishRuns();
      return settings;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  async start(request: CrmAuthenticatedRequest): Promise<{ runId: string }> {
    await this.actor(request.crmAuth!.user.publicId);
    const config = await this.auditor.productDraftConnectionConfig();
    if (!config.apiKey) throw new BadRequestException("Настройте подключение к ИИ перед запуском.");
    const runId = await this.enqueue("manual", request.crmAuth!.user.publicId);
    if (!runId)
      throw new ConflictException(
        "Уже выполняется цикл автоматизации. Дождитесь отчёта или нажмите «Пауза»."
      );
    void this.tick();
    return { runId };
  }
  private async enqueue(
    trigger: "manual" | "schedule",
    actorId: string,
    scheduleKey?: string
  ): Promise<string | null> {
    const client = await this.connection.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT key FROM content.catalog_automation_settings WHERE key='primary' FOR UPDATE"
      );
      const { settings } = await this.stored(client);
      if (trigger === "schedule" && !settings.enabled) {
        await client.query("ROLLBACK");
        return null;
      }
      const active = await client.query(
        "SELECT 1 FROM content.catalog_automation_task WHERE status IN ('queued','running','retry') LIMIT 1"
      );
      if (trigger === "manual" && active.rows.length) {
        await client.query("ROLLBACK");
        return null;
      }
      const banks = await client.query<{ public_id: string; name: string }>(
        "SELECT public_id,name FROM catalog.bank WHERE status='active' AND archived_at IS NULL AND NOT(public_id=ANY($1::uuid[])) ORDER BY name",
        [settings.excludedBankIds]
      );
      const kinds: Array<"discover" | "refresh"> = [];
      if (settings.discoverProducts) kinds.push("discover");
      if (settings.updateRates || settings.updateConditions || settings.archiveProducts)
        kinds.push("refresh");
      if (!banks.rows.length || !kinds.length)
        throw new BadRequestException("Выберите активные банки и хотя бы одно действие.");
      const run = await client.query<{ id: string }>(
        "INSERT INTO content.catalog_automation_run(trigger,schedule_key,actor_public_id,settings) VALUES($1,$2,$3,$4) ON CONFLICT(schedule_key) DO NOTHING RETURNING id",
        [trigger, scheduleKey ?? null, actorId, JSON.stringify(settings)]
      );
      if (!run.rows[0]) {
        await client.query("ROLLBACK");
        return null;
      }
      for (const bank of banks.rows)
        for (const kind of kinds)
          await client.query(
            "INSERT INTO content.catalog_automation_task(run_id,bank_public_id,bank_name,kind) SELECT $1,$2,$3,$4 WHERE NOT EXISTS (SELECT 1 FROM content.catalog_automation_task WHERE bank_public_id=$2::uuid AND kind=$4 AND status IN ('queued','running','retry'))",
            [run.rows[0].id, bank.public_id, bank.name, kind]
          );
      await client.query("COMMIT");
      return run.rows[0].id;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  async retry(id: string, request: CrmAuthenticatedRequest): Promise<{ ok: true }> {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
      throw new BadRequestException("Некорректный номер задания.");
    await this.actor(request.crmAuth!.user.publicId);
    const config = await this.auditor.productDraftConnectionConfig();
    if (!config.apiKey)
      throw new BadRequestException("Настройте подключение к ИИ перед повторным запуском.");
    const client = await this.connection.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT key FROM content.catalog_automation_settings WHERE key='primary' FOR UPDATE"
      );
      const task = await client.query<{ bank_public_id: string; bank_name: string; kind: string }>(
        "SELECT bank_public_id,bank_name,kind FROM content.catalog_automation_task WHERE id=$1 AND status='attention'",
        [id]
      );
      if (!task.rows[0]) throw new NotFoundException("Задание для повтора не найдено.");
      const active = await client.query(
        "SELECT 1 FROM content.catalog_automation_task WHERE status IN ('queued','running','retry') LIMIT 1"
      );
      if (active.rows.length) throw new ConflictException("Дождитесь завершения текущего цикла.");
      const { settings } = await this.stored(client);
      const run = await client.query<{ id: string }>(
        "INSERT INTO content.catalog_automation_run(trigger,actor_public_id,settings) VALUES('manual',$1,$2) RETURNING id",
        [request.crmAuth!.user.publicId, JSON.stringify(settings)]
      );
      const row = task.rows[0];
      await client.query(
        "INSERT INTO content.catalog_automation_task(run_id,bank_public_id,bank_name,kind) VALUES($1,$2,$3,$4)",
        [run.rows[0]!.id, row.bank_public_id, row.bank_name, row.kind]
      );
      await client.query("COMMIT");
      void this.tick();
      return { ok: true };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  private async actor(publicId: string): Promise<CrmAuthenticatedRequest> {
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
    if (!user) throw new ForbiddenException("Пользователь, включивший автоматизацию, недоступен.");
    const grants = await this.connection.database
      .select({ code: permissions.code })
      .from(crmUserRoles)
      .innerJoin(roles, eq(roles.id, crmUserRoles.roleId))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(crmUserRoles.userId, user.id));
    const codes = grants.map((g) => g.code);
    if (!REQUIRED_PERMISSIONS.every((p) => codes.includes(p)))
      throw new ForbiddenException(
        "У пользователя автоматизации недостаточно прав на каталог и публикацию."
      );
    return {
      id: `catalog-auto-${randomUUID()}`,
      ip: "127.0.0.1",
      crmAuth: { user, permissions: codes }
    } as unknown as CrmAuthenticatedRequest;
  }
  private async reserve(
    column: "model_calls" | "tasks",
    limit: number,
    timezone: string,
    client: Pick<PoolClient, "query"> = this.connection.pool
  ): Promise<void> {
    const day = localDateTime(new Date(), timezone).date;
    const result = await client.query(
      `INSERT INTO content.catalog_automation_budget(day,${column}) VALUES($1,1) ON CONFLICT(day) DO UPDATE SET ${column}=content.catalog_automation_budget.${column}+1 WHERE content.catalog_automation_budget.${column}<$2 RETURNING day`,
      [day, limit]
    );
    if (!result.rowCount)
      throw new BudgetReached(
        "Достигнут дневной лимит. Продолжение запланировано на следующий день."
      );
  }
  private async claim(): Promise<Claimed | null> {
    const client = await this.connection.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT key FROM content.catalog_automation_settings WHERE key='primary' FOR UPDATE"
      );
      const { settings } = await this.stored(client);
      await client.query(
        `UPDATE content.catalog_automation_task SET status=CASE WHEN attempts >= $1 THEN 'attention' ELSE 'retry' END,finished_at=CASE WHEN attempts >= $1 THEN now() ELSE NULL END,next_attempt_at=now(),lease_token=NULL,lease_until=NULL,last_error='Выполнение прервалось. Восстановление задания после истечения срока владения.',events=events || jsonb_build_array(jsonb_build_object('at',now(),'level','warning','action','lease_expired','message','Восстановление задания после потери соединения с исполнителем.','details',jsonb_build_object('attempt',attempts,'reason','lease_expired'))) WHERE status='running' AND lease_until<now()`,
        [settings.maxAttempts]
      );
      const running = await client.query(
        "SELECT 1 FROM content.catalog_automation_task WHERE status='running' LIMIT 1"
      );
      if (running.rows.length) {
        await client.query("COMMIT");
        return null;
      }
      const found = await client.query<Claimed>(
        `SELECT t.id,t.run_id,t.bank_public_id,t.kind,t.attempts,t.events,r.actor_public_id,r.settings
         FROM content.catalog_automation_task t JOIN content.catalog_automation_run r ON r.id=t.run_id
         WHERE t.status IN ('queued','retry') AND t.next_attempt_at<=now() AND NOT r.cancelled
         ORDER BY t.next_attempt_at,
           CASE WHEN t.events -> -1 -> 'details' ->> 'reason' = 'gateway_timeout' THEN 0 ELSE 1 END,
           r.created_at,t.bank_name,t.kind,t.id
         FOR UPDATE OF t SKIP LOCKED LIMIT 1`
      );
      const task = found.rows[0];
      if (!task) {
        await client.query("COMMIT");
        return null;
      }
      const dailyBudget = await client.query<{ model_calls: number }>(
        "SELECT model_calls FROM content.catalog_automation_budget WHERE day=$1",
        [localDateTime(new Date(), settings.timezone).date]
      );
      if ((dailyBudget.rows[0]?.model_calls ?? 0) >= settings.maxModelCallsPerDay) {
        await client.query("COMMIT");
        return null;
      }
      try {
        await this.reserve("tasks", settings.maxTasksPerDay, settings.timezone, client);
      } catch (error) {
        if (error instanceof BudgetReached) {
          await client.query("ROLLBACK");
          return null;
        }
        throw error;
      }
      task.lease_token = randomUUID();
      task.attempts++;
      await client.query(
        "UPDATE content.catalog_automation_task SET status='running',attempts=attempts+1,started_at=COALESCE(started_at,now()),lease_token=$2,lease_until=now()+interval '2 minutes' WHERE id=$1",
        [task.id, task.lease_token]
      );
      await client.query("COMMIT");
      return task;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  private async assertActive(task: Claimed, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    const { settings } = await this.stored();
    const current = await this.connection.pool.query<{ cancelled: boolean }>(
      "SELECT r.cancelled FROM content.catalog_automation_task t JOIN content.catalog_automation_run r ON r.id=t.run_id JOIN catalog.bank b ON b.public_id=t.bank_public_id WHERE t.id=$1 AND t.status='running' AND t.lease_token=$2 AND t.lease_until>now() AND b.status='active' AND b.archived_at IS NULL",
      [task.id, task.lease_token]
    );
    if (
      !current.rows[0] ||
      current.rows[0].cancelled ||
      settings.excludedBankIds.includes(task.bank_public_id)
    )
      throw new ConflictException("Задание остановлено или банк исключён из автоматизации.");
    if (task.settings.mode === "automatic" && settings.mode !== "automatic")
      throw new ConflictException("Автоматическое применение отключено в настройках.");
    for (const flag of [
      "discoverProducts",
      "updateRates",
      "updateConditions",
      "archiveProducts"
    ] as const)
      if (task.settings[flag] && !settings[flag])
        throw new ConflictException("Набор разрешённых действий изменился. Запустите новый цикл.");
    await this.actor(task.actor_public_id);
  }
  private async assertTransactionActive(
    task: Claimed,
    signal: AbortSignal,
    tx: EditorTransaction
  ): Promise<void> {
    signal.throwIfAborted();
    const stored = await tx.execute<{ settings: AutomationSettings }>(
      sql`SELECT settings FROM content.catalog_automation_settings WHERE key='primary' FOR SHARE`
    );
    const current = { ...DEFAULT_AUTOMATION_SETTINGS, ...stored.rows[0]?.settings };
    const run = await tx.execute<{ cancelled: boolean }>(
      sql`SELECT cancelled FROM content.catalog_automation_run WHERE id=${task.run_id}::uuid FOR SHARE`
    );
    const lease = await tx.execute(
      sql`SELECT id FROM content.catalog_automation_task WHERE id=${task.id}::uuid AND status='running' AND lease_token=${task.lease_token}::uuid AND lease_until>now() FOR UPDATE`
    );
    if (
      !lease.rows.length ||
      !run.rows[0] ||
      run.rows[0].cancelled ||
      current.excludedBankIds.includes(task.bank_public_id)
    )
      throw new ConflictException("Публикация остановлена. Задание больше не активно.");
    if (task.settings.mode === "automatic" && current.mode !== "automatic")
      throw new ConflictException("Автоматическое применение отключено.");
    for (const flag of [
      "discoverProducts",
      "updateRates",
      "updateConditions",
      "archiveProducts"
    ] as const)
      if (task.settings[flag] && !current[flag])
        throw new ConflictException("Разрешённые действия изменились.");
    const activeBank = await tx.execute(
      sql`SELECT public_id FROM catalog.bank WHERE public_id=${task.bank_public_id}::uuid AND status='active' AND archived_at IS NULL FOR SHARE`
    );
    if (!activeBank.rows.length) throw new ConflictException("Банк выключен или архивирован.");
    await this.actor(task.actor_public_id);
    signal.throwIfAborted();
  }
  private async event(task: Claimed, event: AutomationEvent): Promise<void> {
    const encoded = JSON.stringify(event);
    if (encoded.length > 1_000_000) throw new Error("Отчёт превышает допустимый размер.");
    const result = await this.connection.pool.query(
      "UPDATE content.catalog_automation_task SET events=events || $3::jsonb WHERE id=$1 AND lease_token=$2 AND status='running'",
      [task.id, task.lease_token, JSON.stringify([event])]
    );
    if (!result.rowCount) throw new Error("Задание передано другому исполнителю.");
  }
  private async finishRuns() {
    await this.connection.pool.query(
      "UPDATE content.catalog_automation_run r SET finished_at=now() WHERE finished_at IS NULL AND NOT EXISTS(SELECT 1 FROM content.catalog_automation_task t WHERE t.run_id=r.id AND t.status IN ('queued','running','retry'))"
    );
  }
  private async recoveryHints(task: Claimed) {
    const { rows } = await this.connection.pool.query<{
      sourceUrl: string;
      message: string;
      action: string;
      productName: string | null;
    }>(
      `WITH recent AS (
        SELECT id, events, finished_at FROM content.catalog_automation_task
        WHERE bank_public_id=$1 AND kind=$2 AND id<>$3
          AND finished_at>now()-interval '7 days' AND status IN ('attention','completed')
        ORDER BY finished_at DESC, id DESC LIMIT 4
      )
      SELECT DISTINCT ON (event->>'sourceUrl', event->>'productName')
        event->>'sourceUrl' AS "sourceUrl", event->>'productName' AS "productName",
        left(event->>'message', 2500) AS message, event->>'action' AS action
      FROM recent CROSS JOIN LATERAL jsonb_array_elements(events) WITH ORDINALITY AS entry(event, position)
      WHERE event->>'sourceUrl' IS NOT NULL
        AND event->>'action' IN ('proposal_needs_review','product_failed','product_updated','product_created','unchanged','proposal','archived','archive_proposed')
      ORDER BY event->>'sourceUrl', event->>'productName', recent.finished_at DESC, recent.id DESC, position DESC`,
      [task.bank_public_id, task.kind, task.id]
    );
    return rows
      .filter(
        ({ action, message }) =>
          message && (action === "proposal_needs_review" || action === "product_failed")
      )
      .map(({ sourceUrl, message, productName }) => ({
        sourceUrl,
        message,
        ...(productName ? { productName } : {})
      }));
  }
  async tick(): Promise<void> {
    if (this.busy || this.stopping) return;
    this.busy = true;
    try {
      const { settings, actor_public_id } = await this.stored();
      const local = localDateTime(new Date(), settings.timezone);
      if (settings.enabled && actor_public_id && local.time >= settings.timeOfDay)
        await this.enqueue("schedule", actor_public_id, local.date);
      const task = await this.claim();
      if (task) await this.execute(task);
      await this.finishRuns();
    } catch (error) {
      logDiagnostic("automation", "scheduler_failure", diagnosticError(error));
    } finally {
      this.busy = false;
    }
  }
  private async execute(task: Claimed) {
    const controller = new AbortController();
    this.controller = controller;
    const startedAt = Date.now();
    const taskContext = {
      runId: task.run_id, taskId: task.id, bankId: task.bank_public_id,
      kind: task.kind, attempt: task.attempts
    };
    const heartbeat = setInterval(() => {
      void this.connection.pool
        .query(
          "UPDATE content.catalog_automation_task SET lease_until=now()+interval '2 minutes' WHERE id=$1 AND lease_token=$2 AND status='running'",
          [task.id, task.lease_token]
        )
        .then(async (result) => {
          if (!result.rowCount) controller.abort(new Error("Истёк срок владения заданием."));
          await this.assertActive(task, controller.signal);
        })
        .catch(() =>
          controller.abort(new Error("Задание остановлено или потеряно соединение с базой."))
        );
    }, 20000);
    heartbeat.unref();
    try {
      await this.assertActive(task, controller.signal);
      const request = await this.actor(task.actor_public_id);
      await this.event(task, {
        at: new Date().toISOString(),
        level: "info",
        action: "started",
        message: `Попытка ${task.attempts}. ${task.kind === "discover" ? "Поиск продуктов" : "Проверка действующих продуктов"}.`,
        details: { attempt: task.attempts, requestId: request.id }
      });
      logDiagnostic("automation", "task_started", { ...taskContext, requestId: request.id });
      const result = await this.executor.execute({
        taskId: task.id,
        leaseToken: task.lease_token,
        bankPublicId: task.bank_public_id,
        kind: task.kind,
        settings: task.settings,
        request,
        attempt: task.attempts,
        previousEvents: task.events,
        recoveryHints: await this.recoveryHints(task),
        signal: controller.signal,
        onProgress: async (event) => {
          await this.event(task, event);
          if (event.level !== "info")
            logDiagnostic("automation", "task_finding", {
              ...taskContext, requestId: request.id, action: event.action,
              productId: diagnosticRequestId(event.productPublicId),
              errorType: diagnosticErrorType(event.details?.errorType),
              errorCode: diagnosticErrorCode(event.details?.errorCode)
            });
        },
        assertActive: () => this.assertActive(task, controller.signal),
        assertTransactionActive: (tx: EditorTransaction) =>
          this.assertTransactionActive(task, controller.signal, tx),
        reserveModelCall: async (fallbackModel) => {
          await this.assertActive(task, controller.signal);
          const { settings: current } = await this.stored();
          if (
            fallbackModel &&
            (!current.documentFallbackEnabled || current.documentFallbackModel !== fallbackModel)
          )
            throw new ConflictException(
              "Настройки резервной модели изменились. Запустите новый цикл."
            );
          await this.reserve("model_calls", current.maxModelCallsPerDay, current.timezone);
        }
      });

      await this.event(task, {
        at: new Date().toISOString(),
        level: result.needsAttention ? "warning" : "info",
        action: result.hasMore ? "continuation" : "finished",
        message: result.summary,
        details: { attempt: task.attempts, durationMs: Date.now() - startedAt }
      });
      const completed = await this.connection.pool.query(
        "UPDATE content.catalog_automation_task SET status=$3,finished_at=CASE WHEN $4 THEN NULL ELSE now() END, next_attempt_at=now(), attempts=CASE WHEN $4 THEN GREATEST(0,attempts-1) ELSE attempts END, lease_token=NULL,lease_until=NULL,last_error=NULL WHERE id=$1 AND lease_token=$2",
        [
          task.id,
          task.lease_token,
          result.hasMore ? "retry" : result.needsAttention ? "attention" : "completed",
          !!result.hasMore
        ]
      );
      if (completed.rowCount)
        logDiagnostic("automation", "task_finished", {
          ...taskContext, requestId: request.id, durationMs: Date.now() - startedAt,
          outcome: result.hasMore ? "continuation" : result.needsAttention ? "attention" : "completed"
        });
    } catch (error) {
      const message = (
        error instanceof Error ? error.message : "Не удалось выполнить задание."
      ).slice(0, 2000);
      const budget = error instanceof BudgetReached || message.includes("Достигнут дневной лимит");
      const cancelled =
        controller.signal.aborted ||
        error instanceof ForbiddenException ||
        error instanceof ConflictException;
      const gateway = !cancelled && error instanceof AutomationGatewayTimeout;
      const retry = !cancelled && (budget || gateway || task.attempts < task.settings.maxAttempts);
      const recentGatewayTimeouts = gateway ? task.events
        .slice(task.events.findLastIndex(({ action }) => action === "product_completed") + 1)
        .filter(({ details }) => details?.reason === "gateway_timeout").length : 0;
      const delay = budget ? 60 * 60_000
        : gateway ? 5 * 60_000 * 2 ** Math.min(recentGatewayTimeouts, 3)
        : automationRetryDelay(task.attempts);
      const details = {
        attempt: task.attempts,
        reason: budget ? "budget" : cancelled ? "cancelled" : gateway ? "gateway_timeout" : "execution_failed",
        ...(retry ? { delayMs: delay } : {}),
        ...diagnosticError(error)
      };
      const action = retry ? "retry_scheduled" : "needs_attention";
      logDiagnostic("automation", "task_failure", { ...taskContext, ...details });
      await this.event(task, {
        at: new Date().toISOString(),
        level: "error",
        action,
        message,
        details
      }).catch(() => undefined);
      const failed = await this.connection.pool.query(
        `WITH failed AS (
           UPDATE content.catalog_automation_task SET status=$3,last_error=$4,
             next_attempt_at=now()+($5 * interval '1 millisecond'),
             finished_at=CASE WHEN $3='attention' THEN now() ELSE NULL END,
             lease_token=NULL,lease_until=NULL,attempts=CASE WHEN $6 THEN GREATEST(0,attempts-1) ELSE attempts END
           WHERE id=$1 AND lease_token=$2 RETURNING id,next_attempt_at
         ), deferred AS (
           UPDATE content.catalog_automation_task AS pending SET next_attempt_at=failed.next_attempt_at
           FROM failed WHERE $7 AND pending.id<>failed.id AND pending.status IN ('queued','retry')
             AND pending.next_attempt_at<failed.next_attempt_at
         ) SELECT id FROM failed`,
        [task.id, task.lease_token, retry ? "retry" : "attention", message, delay, budget || gateway, gateway]
      );
      if (failed.rowCount) logDiagnostic("automation", action, { ...taskContext, ...details });
    } finally {
      clearInterval(heartbeat);
      this.controller = undefined;
    }
  }
}
