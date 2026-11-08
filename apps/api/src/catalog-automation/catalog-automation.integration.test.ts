import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { createDatabaseConnection } from "@bank-scanner/database/connection";
import {
  DEFAULT_AUTOMATION_SETTINGS,
  type AutomationEvent,
  type AutomationSettings
} from "@bank-scanner/contracts/catalog-automation";
import { CatalogAutomationService } from "./catalog-automation.service.js";
import type {
  CatalogAutomationExecutor,
  AutomationExecutionInput
} from "./catalog-automation-executor.service.js";
import type { AiRateAuditorService } from "../ai-rate-auditor/ai-rate-auditor.service.js";
import type { EditorTransaction } from "../crm-catalog/publish-editor-draft.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { localDateTime } from "../ai-rate-auditor/schedule.js";
import { AutomationGatewayTimeout } from "../ai-rate-auditor/audit-request-error.js";
const url = process.env.CATALOG_AUTOMATION_TEST_DATABASE_URL;
const enabled = !!url && /^\/catalog_automation_test_[a-z0-9_]+$/.test(new URL(url).pathname);
const bank = "00000000-0000-4000-8000-000000000001";
const actorId = "00000000-0000-4000-8000-000000000002";
const request = {
  crmAuth: { user: { publicId: actorId, displayName: "Operator" } }
} as CrmAuthenticatedRequest;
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
type Internal = {
  enqueue(trigger: "manual" | "schedule", actor: string, key?: string): Promise<string | null>;
  claim(): Promise<Claimed | null>;
  assertActive(task: Claimed, signal: AbortSignal): Promise<void>;
  event(task: Claimed, event: AutomationEvent): Promise<void>;
  reserve(column: "model_calls" | "tasks", limit: number, timezone: string): Promise<void>;
  execute(task: Claimed): Promise<void>;
  actor(id: string): Promise<CrmAuthenticatedRequest>;
  assertTransactionActive(task: Claimed, signal: AbortSignal, tx: EditorTransaction): Promise<void>;
};
describe.skipIf(!enabled)("durable automation against isolated PostgreSQL", () => {
  const connection = createDatabaseConnection({
    applicationName: "automation-integration",
    connectionString: url ?? "postgres://unused",
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 1000,
    maxConnections: 10
  });
  const execute =
    vi.fn<
      (
        input: AutomationExecutionInput
      ) => Promise<{ summary: string; needsAttention: boolean; hasMore?: boolean }>
    >();
  const auditor = {
    productDraftConnectionConfig: async () => ({ apiKey: "test-only-key" })
  } as unknown as AiRateAuditorService;
  function service() {
    const value = new CatalogAutomationService(
      connection,
      { execute } as unknown as CatalogAutomationExecutor,
      auditor
    );
    vi.spyOn(value as unknown as Internal, "actor").mockResolvedValue(request);
    return value;
  }
  const internal = (value: CatalogAutomationService) => value as unknown as Internal;
  beforeAll(async () => {
    await connection.pool.query(
      "CREATE SCHEMA IF NOT EXISTS content; CREATE SCHEMA IF NOT EXISTS catalog; CREATE TABLE IF NOT EXISTS catalog.bank(public_id uuid PRIMARY KEY,name text,website_url text,status text,archived_at timestamptz)"
    );
    await connection.pool.query(
      "DROP TABLE IF EXISTS content.catalog_automation_task,content.catalog_automation_run,content.catalog_automation_budget,content.catalog_automation_settings"
    );
    const migration = await readFile(
      new URL(
        "../../../../packages/database/migrations/0056_catalog_automation.sql",
        import.meta.url
      ),
      "utf8"
    );
    for (const statement of migration
      .split("--> statement-breakpoint")
      .filter((part) => !part.includes("DO $$")))
      await connection.pool.query(statement);
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    execute.mockResolvedValue({ summary: "Done", needsAttention: false });
    await connection.pool.query(
      "TRUNCATE content.catalog_automation_task,content.catalog_automation_run,content.catalog_automation_budget; DELETE FROM catalog.bank"
    );
    await connection.pool.query(
      "INSERT INTO catalog.bank(public_id,name,website_url,status) VALUES($1,'Bank','https://example.org','active')",
      [bank]
    );
    await connection.pool.query(
      "UPDATE content.catalog_automation_settings SET settings=$1,actor_public_id=$2",
      [JSON.stringify({ ...DEFAULT_AUTOMATION_SETTINGS, discoverProducts: false }), actorId]
    );
  });
  afterAll(async () => {
    await connection.close();
  });
  it("claims a task only once across two processes", async () => {
    const a = service(),
      b = service();
    await internal(a).enqueue("manual", actorId);
    const claims = await Promise.all([internal(a).claim(), internal(b).claim()]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect((await a.getStatus()).summary).toMatchObject({ running: 1, queued: 0 });
  });
  it("carries unresolved findings to the next cycle without carrying publication checkpoints", async () => {
    const worker = internal(service());
    const unresolved = "https://example.org/savings";
    const repaired = "https://example.org/deposit";
    execute.mockImplementationOnce(async (input) => {
      for (const sourceUrl of [unresolved, repaired]) {
        await input.onProgress({
          at: new Date().toISOString(),
          level: "warning",
          action: "proposal_needs_review",
          sourceUrl,
          message: "Не подтверждены исключения по надбавке"
        });
      }
      await input.onProgress({
        at: new Date().toISOString(),
        level: "info",
        action: "product_updated",
        sourceUrl: repaired,
        message: "Опубликовано"
      });
      return { summary: "Осталась одна карточка", needsAttention: true };
    });
    await worker.enqueue("manual", actorId);
    await worker.execute((await worker.claim())!);
    await worker.enqueue("manual", actorId);
    await worker.execute((await worker.claim())!);
    expect(execute.mock.lastCall?.[0].recoveryHints).toEqual([
      { sourceUrl: unresolved, message: "Не подтверждены исключения по надбавке" }
    ]);
    expect(execute.mock.lastCall?.[0].previousEvents).toEqual([]);
  });
  it("runs once per scheduled day and exports a failed attempt and its successful retry", async () => {
    const worker = service();
    const privateMarker = "PRIVATE_MODEL_RESPONSE";
    const error = Object.assign(new Error(privateMarker), { code: "ECONNRESET" });
    execute.mockImplementationOnce(async (input) => {
      await input.onProgress({
        at: new Date().toISOString(), level: "warning", action: "product_failed",
        message: privateMarker,
        sourceUrl: `https://example.org/tariff?token=${privateMarker}`,
        details: { proposedValues: { key: privateMarker }, errorCode: "PRIVATE_CODE" }
      });
      throw error;
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await connection.pool.query(
        "UPDATE content.catalog_automation_settings SET settings=settings || $1::jsonb",
        [JSON.stringify({ enabled: true, timeOfDay: "00:00" })]
      );
      await worker.tick();
      const first = await worker.getStatus();
      expect(first.runs).toHaveLength(1);
      expect(first.runs[0]).toMatchObject({ trigger: "schedule", status: "queued" });
      expect(first.tasks[0]).toMatchObject({ status: "retry", attempts: 1 });
      await connection.pool.query("UPDATE content.catalog_automation_task SET next_attempt_at=now()");
      await worker.tick();
      await worker.tick();
      const { run, tasks } = await worker.getRunDiagnostics(first.runs[0]!.id);
      expect((await worker.getStatus()).runs).toHaveLength(1);
      expect(run).toMatchObject({ status: "completed", completed: 1 });
      expect(tasks[0]).toMatchObject({
        status: "completed", attempts: 2,
        events: expect.arrayContaining([
          expect.objectContaining({ action: "retry_scheduled", reason: "execution_failed",
            attempt: 1, errorCode: "ECONNRESET", delayMs: expect.any(Number) }),
          expect.objectContaining({ action: "finished" })
        ])
      });
      const exported = JSON.stringify({ run, tasks });
      expect(exported).not.toContain(privateMarker);
      expect(exported).not.toContain("PRIVATE_CODE");
      const runtimeLogs = log.mock.calls.map(([line]) => JSON.parse(String(line)));
      expect(runtimeLogs).toContainEqual(expect.objectContaining({
        event: "retry_scheduled", runId: run.id, errorCode: "ECONNRESET"
      }));
      expect(JSON.stringify(runtimeLogs)).not.toContain(privateMarker);
    } finally {
      log.mockRestore();
    }
  });

  it("starts discovery during a mixed cycle and puts a continued search behind waiting work", async () => {
    const a = service();
    const secondBank = "00000000-0000-4000-8000-000000000003";
    await connection.pool.query(
      "INSERT INTO catalog.bank(public_id,name,website_url,status) VALUES($1,'Second bank','https://second.example','active');",
      [secondBank]
    );
    await connection.pool.query(
      "UPDATE content.catalog_automation_settings SET settings=jsonb_set(settings,'{discoverProducts}','true')"
    );
    const worker = internal(a);
    await worker.enqueue("manual", actorId);
    const discovery = (await worker.claim())!;
    expect(discovery).toMatchObject({ kind: "discover", bank_public_id: bank });
    execute.mockResolvedValueOnce({ summary: "More sources", needsAttention: false, hasMore: true });
    await worker.execute(discovery);
    const refresh = (await worker.claim())!;
    expect(refresh).toMatchObject({ kind: "refresh", bank_public_id: bank });
    await worker.execute(refresh);
    expect(await worker.claim()).toMatchObject({ kind: "discover", bank_public_id: secondBank });
  });
  it("recovers expired ownership and rejects the previous executor", async () => {
    const a = service(),
      b = service();
    await internal(a).enqueue("manual", actorId);
    const first = (await internal(a).claim())!;
    await connection.pool.query(
      "UPDATE content.catalog_automation_task SET lease_until=now()-interval '1 minute'"
    );
    const second = (await internal(b).claim())!;
    expect(second.id).toBe(first.id);
    expect(second.attempts).toBe(2);
    expect(second.lease_token).not.toBe(first.lease_token);
    expect(second.events).toContainEqual(expect.objectContaining({ action: "lease_expired" }));
    await expect(internal(a).assertActive(first, new AbortController().signal)).rejects.toThrow();
    await internal(b).assertActive(second, new AbortController().signal);
  });
  it("keeps the older discovery ahead of the next daily refresh without duplicating the crawl", async () => {
    const a = service();
    await connection.pool.query(
      'UPDATE content.catalog_automation_settings SET settings=settings || \'{"enabled":true,"discoverProducts":true}\'::jsonb'
    );
    const firstRun = await internal(a).enqueue("schedule", actorId, "2026-11-08");
    await connection.pool.query(
      "UPDATE content.catalog_automation_task SET status='completed',finished_at=now() WHERE kind='refresh'"
    );
    const nextRun = await internal(a).enqueue("schedule", actorId, "2026-11-09");
    const claimed = await internal(a).claim();
    expect(claimed).toMatchObject({ kind: "discover", run_id: firstRun });
    await internal(a).execute(claimed!);
    expect(await internal(a).claim()).toMatchObject({ kind: "refresh", run_id: nextRun });
    const count = await connection.pool.query(
      "SELECT count(*)::int AS total FROM content.catalog_automation_task WHERE kind='discover'"
    );
    expect(count.rows[0].total).toBe(1);
  });
  it("stops queued and running tasks on pause and preserves completed evidence", async () => {
    const a = service();
    await internal(a).enqueue("manual", actorId);
    const task = (await internal(a).claim())!;
    await internal(a).event(task, {
      at: new Date().toISOString(),
      level: "info",
      action: "rates_checked",
      message: "Verified",
      productPublicId: bank
    });
    await a.pause(request);
    await expect(internal(a).assertActive(task, new AbortController().signal)).rejects.toThrow();
    expect((await a.getStatus()).tasks[0]!.events).toHaveLength(1);
  });
  it("fences stale task ownership inside the publication transaction", async () => {
    const a = service();
    await internal(a).enqueue("manual", actorId);
    const task = (await internal(a).claim())!;
    await connection.database.transaction((tx) =>
      internal(a).assertTransactionActive(task, new AbortController().signal, tx)
    );
    await connection.pool.query(
      "UPDATE content.catalog_automation_task SET lease_until=now()-interval '1 second' WHERE id=$1",
      [task.id]
    );
    await expect(
      connection.database.transaction((tx) =>
        internal(a).assertTransactionActive(task, new AbortController().signal, tx)
      )
    ).rejects.toThrow("не активно");
  });
  it("enforces the daily model limit atomically", async () => {
    const a = service();
    const reservations = await Promise.allSettled(
      Array.from({ length: 12 }, () => internal(a).reserve("model_calls", 3, "Europe/Moscow"))
    );
    expect(reservations.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect((await a.getStatus()).summary.modelCallsToday).toBe(3);
  });
  it("does not claim or consume attempts after daily model budget is exhausted", async () => {
    const a = service();
    await internal(a).enqueue("manual", actorId);
    await connection.pool.query(
      "INSERT INTO content.catalog_automation_budget(day,model_calls) VALUES($1,500)",
      [localDateTime(new Date(), "Europe/Moscow").date]
    );
    expect(await internal(a).claim()).toBeNull();
    expect((await a.getStatus()).tasks[0]!.attempts).toBe(0);
  });
  it("defers both the stalled task and the rest of the queue after both models time out", async () => {
    const a = service();
    const worker = internal(a);
    await connection.pool.query(
      `UPDATE content.catalog_automation_settings SET settings=settings || '{"discoverProducts":true,"maxAttempts":1}'::jsonb`
    );
    const run = (await worker.enqueue("manual", actorId))!;
    const task = (await worker.claim())!;
    execute.mockRejectedValueOnce(new AutomationGatewayTimeout());
    await worker.execute(task);
    expect(await worker.claim()).toBeNull();
    const { tasks } = await a.getRunDiagnostics(run);
    expect(tasks).toHaveLength(2);
    expect(tasks.every((row) => row.attempts === 0 && Date.parse(row.nextAttemptAt) - Date.now() > 29 * 60_000)).toBe(true);
    expect(tasks.find((row) => row.id === task.id)).toMatchObject({
      status: "retry",
      events: expect.arrayContaining([expect.objectContaining({ action: "retry_scheduled",
        reason: "gateway_timeout", errorCode: "AUTOMATION_GATEWAY_TIMEOUT", delayMs: 30 * 60_000 })])
    });
    expect(tasks.find((row) => row.id !== task.id)?.status).toBe("queued");
  });
  it("uses durable evidence on continuation without exhausting retry attempts", async () => {
    const a = service();
    await internal(a).enqueue("manual", actorId);
    const first = (await internal(a).claim())!;
    execute.mockImplementationOnce(async (input) => {
      await input.onProgress({
        at: new Date().toISOString(),
        level: "info",
        action: "rates_checked",
        message: "Product done",
        productPublicId: bank
      });
      return { summary: "Continue", needsAttention: false, hasMore: true };
    });
    await internal(a).execute(first);
    expect((await a.getStatus()).tasks[0]).toMatchObject({ status: "retry", attempts: 0 });
    const next = (await internal(a).claim())!;
    await internal(a).execute(next);
    expect(execute.mock.calls[1]![0].previousEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: "rates_checked", productPublicId: bank })
      ])
    );
    expect((await a.getStatus()).tasks[0]!.status).toBe("completed");
  });
  it("deduplicates a scheduled day after completion", async () => {
    const a = service();
    await connection.pool.query(
      "UPDATE content.catalog_automation_settings SET settings=jsonb_set(settings,'{enabled}','true')"
    );
    const first = await internal(a).enqueue("schedule", actorId, "2026-11-08");
    expect(first).toBeTruthy();
    const task = (await internal(a).claim())!;
    await internal(a).execute(task);
    expect(await internal(a).enqueue("schedule", actorId, "2026-11-08")).toBeNull();
  });
  it("keeps another bank running for three scheduled days while one bank is unavailable", async () => {
    const healthyBank = "00000000-0000-4000-8000-000000000003";
    await connection.pool.query(
      "INSERT INTO catalog.bank(public_id,name,website_url,status) VALUES($1,'Healthy bank','https://healthy.example','active')",
      [healthyBank]
    );
    await connection.pool.query(
      "UPDATE content.catalog_automation_settings SET settings=settings || $1::jsonb",
      [JSON.stringify({ enabled: true, maxAttempts: 1 })]
    );
    const worker = internal(service());
    execute.mockImplementation(async (input) => {
      if (input.bankPublicId === bank) throw new Error("Тариф временно недоступен");
      return { summary: "Тариф проверен", needsAttention: false };
    });
    for (const date of ["2026-11-08", "2026-11-09", "2026-11-10"]) {
      const run = await worker.enqueue("schedule", actorId, date);
      expect(run).toBeTruthy();
      await worker.execute((await worker.claim())!);
      await worker.execute((await worker.claim())!);
      const results = await connection.pool.query(
        "SELECT bank_public_id,status FROM content.catalog_automation_task WHERE run_id=$1 ORDER BY bank_public_id",
        [run]
      );
      expect(results.rows).toEqual([
        { bank_public_id: bank, status: "attention" },
        { bank_public_id: healthyBank, status: "completed" }
      ]);
      expect(await worker.enqueue("schedule", actorId, date)).toBeNull();
    }
    expect(execute).toHaveBeenCalledTimes(6);
  });
  it("rejects a stale settings edit", async () => {
    const a = service();
    await a.updateSettings({ revision: 0, mode: "automatic" }, request);
    await expect(a.updateSettings({ revision: 0, maxAttempts: 5 }, request)).rejects.toThrow(
      "уже изменились"
    );
  });
});
