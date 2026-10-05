import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDatabaseConnection } from "@bank-scanner/database/connection";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";
import { DocumentParserService } from "./document-parser.service.js";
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
      "CREATE SCHEMA IF NOT EXISTS content; CREATE TABLE IF NOT EXISTS content.ai_auditor_state(key text primary key, data jsonb not null, updated_at timestamptz default now())"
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
      targets: [{ offerPublicId: id(1), state: "running" }]
    });
    finish(verdict);
    await waitForCompletion(service);
    expect((await service.getStatus()).history[0]?.targets?.[0]?.state).toBe("completed");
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
});
