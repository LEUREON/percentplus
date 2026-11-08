import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDatabaseConnection } from "@bank-scanner/database/connection";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";
import { DocumentParserService, SourceCollectionError } from "./document-parser.service.js";
import { GeminiClientService } from "./gemini-client.service.js";
import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";

const url = process.env.AI_AUDITOR_TEST_DATABASE_URL;
const enabled = !!url && new URL(url).pathname.startsWith("/ai_auditor_test_");
describe.skipIf(!enabled)("auditor persistence against isolated PostgreSQL", () => {
  const connection = createDatabaseConnection({
    applicationName: "ai-auditor-tests",
    connectionString: url ?? "postgres://unused",
    connectionTimeoutMillis: 2000,
    idleTimeoutMillis: 1000,
    maxConnections: 10
  });
  const parser = new DocumentParserService();
  const client = new GeminiClientService();
  const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
  const rows = [1, 2, 3].map((i) => ({
    offerPublicId: id(i),
    productPublicId: id(i + 10),
    bankName: "Test Bank",
    productName: `Deposit ${i}`,
    slug: `deposit-${i}`,
    versionSourceUrl: "https://example.org/rates",
    minAmount: "100000",
    minTermDays: 181,
    maxTermDays: 181,
    headlineRate: 16.5
  }));
  const verdict: AiAuditVerdict = {
    scope: "rates_only",
    status: "matched",
    detectedRate: 16.5,
    currentRate: 16.5,
    difference: 0,
    confidence: "high",
    summary: "Verified",
    sourceQuote: "16.5%",
    conditionsFound: "181 days",
    recommendation: "Keep",
    sourceType: "url",
    sourceName: "rates",
    checkedAt: new Date().toISOString(),
    durationMs: 5
  };
  function makeService() {
    const service = new AiRateAuditorService(connection, parser, client);
    vi.spyOn(
      service as unknown as { fetchAllDeposits(): Promise<unknown[]> },
      "fetchAllDeposits"
    ).mockResolvedValue(rows);
    return service;
  }
  async function waitForCompletion(service: AiRateAuditorService) {
    for (let i = 0; i < 200; i++) {
      if (!(await service.getActiveRunProgress())) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error("Run did not complete");
  }
  beforeAll(async () => {
    await connection.pool.query(
      "CREATE SCHEMA IF NOT EXISTS content; CREATE TABLE IF NOT EXISTS content.ai_auditor_state(key text primary key, data jsonb not null, updated_at timestamptz default now()); CREATE TABLE IF NOT EXISTS content.catalog_automation_settings(key text primary key, settings jsonb not null default '{}')"
    );
  });
  beforeEach(async () => {
    vi.restoreAllMocks();
    await connection.pool.query("TRUNCATE content.ai_auditor_state");
    vi.spyOn(parser, "parseFromUrl").mockResolvedValue({
      text: "16.5%",
      format: "text",
      rawBytesSize: 5,
      extractedLength: 5,
      tablesFound: 0
    });
    vi.spyOn(client, "auditDepositRate").mockResolvedValue(verdict);
    await makeService().updateSettings({ apiKey: "test-only-secret" });
  });
  afterAll(async () => {
    await connection.close();
  });
  it("retains concurrent config edits, results and logs; never returns the key", async () => {
    const a = makeService(),
      b = makeService();
    await Promise.all(
      rows.map((row, i) =>
        (i % 2 ? a : b).updateDepositConfig(row.offerPublicId, {
          offerPublicId: row.offerPublicId,
          customPrompt: `Prompt ${i}`
        })
      )
    );
    await a.runAllBatch();
    await waitForCompletion(b);
    const status = await b.getStatus();
    expect(status.history[0]).toMatchObject({ status: "completed", completed: 3, matchedCount: 3 });
    expect(status.history[0]!.items).toHaveLength(3);
    expect(status.recentLogs).toHaveLength(4);
    expect(status.deposits.map((d) => d.customPrompt)).toEqual([
      "Prompt 0",
      "Prompt 1",
      "Prompt 2"
    ]);
    expect(status.deposits.every((d) => d.lastStatus === "matched")).toBe(true);
    expect(JSON.stringify(status)).not.toContain("test-only-secret");
    expect(status.settings.apiKeyConfigured).toBe(true);
    expect(client.auditDepositRate).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "test-only-secret" }),
      expect.objectContaining({ customPrompt: "Prompt 0" }),
      expect.anything(),
      expect.anything(),
      "url"
    );
  });
  it("prevents duplicate runs across service instances and records cancellation", async () => {
    let resolve!: (v: AiAuditVerdict) => void;
    vi.mocked(client.auditDepositRate).mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        })
    );
    const a = makeService(),
      b = makeService();
    await a.updateSettings({ concurrency: 1 });
    await a.runAllBatch();
    while (!resolve) await new Promise((r) => setTimeout(r, 5));
    expect((await b.getActiveRunProgress())?.targets?.map((t) => t.state)).toEqual([
      "running",
      "queued",
      "queued"
    ]);
    await expect(b.runAllBatch()).rejects.toThrow("уже выполняется");
    await b.cancelRun();
    resolve(verdict);
    await waitForCompletion(a);
    expect((await a.getStatus()).history[0]).toMatchObject({
      status: "cancelled",
      completed: 1,
      total: 3
    });
    expect((await a.getStatus()).history[0]?.targets?.map((t) => t.state)).toEqual([
      "completed",
      "cancelled",
      "cancelled"
    ]);
    expect(client.auditDepositRate).toHaveBeenCalledTimes(1);
  });
  it("records single runs and honors an explicit null file override", async () => {
    const service = makeService();
    await connection.pool.query("UPDATE content.ai_auditor_state SET data = data || $1::jsonb", [
      JSON.stringify({ depositConfigs: { [id(1)]: { fileId: id(99) } } })
    ]);
    expect((await service.verifySingleDeposit({ offerPublicId: id(1), fileId: null })).status).toBe(
      "matched"
    );
    expect((await service.getStatus()).history[0]).toMatchObject({
      triggeredBy: "manual_single",
      completed: 1
    });
    expect(parser.parseFromUrl).toHaveBeenCalledOnce();
  });
  it("detaches a processed document after success or error without deleting reports", async () => {
    for (const fail of [false, true]) {
      vi.mocked(client.auditDepositRate).mockResolvedValue({ ...verdict, sourceName: "rates.txt" });
      const service = makeService();
      vi.spyOn(
        service as unknown as { readDocument(id: string): Promise<unknown> },
        "readDocument"
      ).mockResolvedValue({
        originalName: "rates.txt",
        mimeType: "text/plain",
        content: Buffer.from("rates")
      });
      vi.spyOn(parser, "parseFromBuffer").mockImplementation(async () => {
        if (fail) throw new Error("unreadable document");
        return {
          text: "16.5%",
          format: "text",
          rawBytesSize: 5,
          extractedLength: 5,
          tablesFound: 0
        };
      });
      await service.updateDepositConfig(id(1), {
        offerPublicId: id(1),
        fileId: id(99),
        fileName: "rates.txt"
      });
      await service.verifySingleDeposit({ offerPublicId: id(1) });
      const status = await service.getStatus();
      expect(status.deposits.find((item) => item.offerPublicId === id(1))).toMatchObject({
        fileId: null,
        fileName: null
      });
      expect(status.history[0]?.items[0]?.verdict.sourceName).toBe("rates.txt");
      expect(status.history[0]?.items[0]?.verdict.status).toBe(fail ? "error" : "matched");
    }
  });
  it("does not detach a newer document selected while an earlier check is running", async () => {
    const service = makeService();
    vi.spyOn(
      service as unknown as { readDocument(id: string): Promise<unknown> },
      "readDocument"
    ).mockResolvedValue({
      originalName: "old.txt",
      mimeType: "text/plain",
      content: Buffer.from("rates")
    });
    vi.spyOn(parser, "parseFromBuffer").mockResolvedValue({
      text: "16.5%",
      format: "text",
      rawBytesSize: 5,
      extractedLength: 5,
      tablesFound: 0
    });
    let resolveModel!: (value: AiAuditVerdict) => void;
    vi.mocked(client.auditDepositRate).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveModel = resolve;
        })
    );
    await service.updateDepositConfig(id(1), {
      offerPublicId: id(1),
      fileId: id(99),
      fileName: "old.txt"
    });
    const pending = service.verifySingleDeposit({ offerPublicId: id(1) });
    await vi.waitFor(() => expect(resolveModel).toBeDefined());
    await service.updateDepositConfig(id(1), {
      offerPublicId: id(1),
      fileId: id(98),
      fileName: "new.txt"
    });
    resolveModel(verdict);
    await pending;
    expect(
      (await service.getStatus()).deposits.find((item) => item.offerPublicId === id(1))
    ).toMatchObject({ fileId: id(98), fileName: "new.txt" });
  });
  it("starts a single deposit asynchronously with persisted progress", async () => {
    const service = makeService();
    let finish!: (v: AiAuditVerdict) => void;
    vi.mocked(client.auditDepositRate).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const started = await service.startSingleDeposit({ offerPublicId: id(1) });
    while (!finish) await new Promise((r) => setTimeout(r, 5));
    expect(await service.getActiveRunProgress()).toMatchObject({
      runId: started.runId,
      completed: 0,
      targets: [
        {
          offerPublicId: id(1),
          state: "running",
          stage: "model",
          stageTimeoutMs: 180000,
          stageStartedAt: expect.any(String)
        }
      ]
    });
    finish(verdict);
    await waitForCompletion(service);
    expect((await service.getStatus()).history[0]?.targets?.[0]?.state).toBe("completed");
  });
  it("persists the source stage and timeout diagnosis without calling the model", async () => {
    const service = makeService();
    let fail!: (error: Error) => void;
    vi.spyOn(parser, "parseSources").mockImplementation(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        })
    );
    await service.startSingleDeposit({ offerPublicId: id(1) });
    while (!fail) await new Promise((r) => setTimeout(r, 5));
    expect((await service.getActiveRunProgress())?.targets?.[0]).toMatchObject({
      state: "running",
      stage: "sources",
      stageTimeoutMs: 120000
    });
    fail(
      new SourceCollectionError(
        "Загрузка источников: истекло время ожидания ответа",
        [
          {
            id: "S1",
            url: "https://example.org/rates",
            title: "Тариф",
            status: "failed",
            error: "Истекло время"
          }
        ],
        { stage: "sources", code: "REQUEST_TIMEOUT", timeoutMs: 40000, networkPhase: "headers" }
      )
    );
    await waitForCompletion(service);
    const status = await service.getStatus();
    const saved = status.history[0]?.items[0]?.verdict;
    expect(saved).toMatchObject({
      status: "error",
      diagnostics: { stage: "sources", code: "REQUEST_TIMEOUT" },
      sources: [{ status: "failed" }],
      timings: { modelMs: 0 }
    });
    expect(status.recentLogs[0]?.context?.diagnostics).toMatchObject({
      stage: "sources",
      code: "REQUEST_TIMEOUT"
    });
    expect(client.auditDepositRate).not.toHaveBeenCalled();
    expect(status.history[0]).toMatchObject({ status: "failed", completed: 1, errorCount: 1 });
    expect(status.history[0]?.targets?.[0]?.state).toBe("completed");
  });
  it("retries only failed deposits without paying to recheck successful results", async () => {
    const service = makeService();
    vi.mocked(client.auditDepositRate).mockImplementation(async (_config, context) =>
      context.productName === "Deposit 2" ? { ...verdict, status: "error" } : verdict
    );
    await service.runAllBatch();
    await waitForCompletion(service);
    expect((await service.getStatus()).history[0]!.errorCount).toBe(1);
    vi.mocked(client.auditDepositRate).mockResolvedValue(verdict);
    await service.runAllBatch("manual_batch", true);
    await waitForCompletion(service);
    expect((await service.getStatus()).history[0]).toMatchObject({ total: 1, matchedCount: 1 });
    expect(client.auditDepositRate).toHaveBeenCalledTimes(4);
  });
  it("marks orphaned runs as failed without losing partial results", async () => {
    const service = makeService();
    await connection.pool.query("UPDATE content.ai_auditor_state SET data = data || $1::jsonb", [
      JSON.stringify({
        history: [{ id: "orphan", status: "running", completed: 1, logs: [], items: [{ verdict }] }]
      })
    ]);
    await service.recoverInterruptedRuns();
    const run = (await service.getStatus()).history[0]!;
    expect(run.status).toBe("failed");
    expect(run.completed).toBe(1);
    expect(run.items).toHaveLength(1);
  });
  it("rejects secret reuse for a changed gateway and invalid settings", async () => {
    const service = makeService();
    await expect(
      service.updateSettings({ provider: "gemini_proxy", baseUrl: "https://example.org" })
    ).rejects.toThrow("ключ заново");
    await expect(service.updateSettings({ temperature: 99 })).rejects.toThrow();
    expect((await service.updateSettings({ temperature: 0.2, apiKey: "" })).apiKeyConfigured).toBe(
      true
    );
  });
  it("stores and tests the reserve key only for its configured endpoint without returning it", async () => {
    const service = makeService();
    const test = vi.spyOn(client, "testConnection").mockResolvedValue({ success: true, message: "OK", latencyMs: 1 });
    const baseUrl = "https://backup.example/v1beta";
    await expect(service.updateSettings({ reserveBaseUrl: baseUrl })).rejects.toThrow("его ключ");
    const saved = await service.updateSettings({ reserveBaseUrl: baseUrl, reserveApiKey: "test-backup-key" });
    expect(saved).toMatchObject({ reserveBaseUrl: baseUrl, reserveApiKey: "", reserveApiKeyConfigured: true });
    expect((await service.getStatus()).settings.reserveApiKey).toBe("");
    expect((await service.updateSettings({ reserveApiKey: "" })).reserveApiKeyConfigured).toBe(true);
    await expect(service.updateSettings({ reserveBaseUrl: "https://other.example" })).rejects.toThrow("его ключ");
    await service.testConnection({ provider: "gemini", model: "primary", apiKey: "", baseUrl, reserve: true });
    expect(test).toHaveBeenCalledWith(expect.objectContaining({ baseUrl, apiKey: "test-backup-key", model: "gemini-3.1-pro" }));
    await expect(service.testConnection({ provider: "gemini", model: "primary", apiKey: "",
      baseUrl: "https://other.example", reserve: true })).rejects.toThrow("его ключ");
    expect(test).toHaveBeenCalledOnce();
    expect((await service.updateSettings({ reserveBaseUrl: "" })).reserveApiKeyConfigured).toBe(false);
  });
  it("retains reports from earlier days when reading status and checking a disabled schedule", async () => {
    const service = makeService();
    const history = [
      { id: id(50), status: "completed", startedAt: "2025-01-01T00:00:00Z", logs: [], items: [] }
    ];
    await connection.pool.query("UPDATE content.ai_auditor_state SET data = data || $1::jsonb", [
      JSON.stringify({ history })
    ]);
    await service.checkSchedule();
    expect((await service.getStatus()).history).toEqual(history);
    expect((await service.getStatus()).history).toEqual(history);
  });
  it("tests the saved key only on its original gateway", async () => {
    const service = makeService();
    const test = vi
      .spyOn(client, "testConnection")
      .mockResolvedValue({ success: true, message: "OK", latencyMs: 1 });
    const settings = (await service.getStatus()).settings;
    const request = {
      provider: settings.provider,
      baseUrl: settings.baseUrl,
      apiKey: "",
      model: settings.model
    };
    await service.testConnection(request);
    expect(test).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "test-only-secret" }));
    await expect(
      service.testConnection({
        ...request,
        provider: "gemini_proxy",
        baseUrl: "https://other.example"
      })
    ).rejects.toThrow("ключ заново");
    expect(test).toHaveBeenCalledTimes(1);
  });
});
