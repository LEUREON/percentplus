import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AiAuditRunRecord,
  AiAuditVerdict,
  AiAuditorSettings,
  DepositAiConfig,
  VerifySingleDepositRequest
} from "@bank-scanner/contracts/ai-rate-auditor";
import { AiRateAuditorService, DEFAULT_SETTINGS } from "./ai-rate-auditor.service.js";

type Memory = {
  settings: AiAuditorSettings;
  history: AiAuditRunRecord[];
  depositConfigs?: Record<string, Partial<DepositAiConfig>>;
  lastScheduledRunDateKey?: string;
};
type Release = (() => Promise<void>) & { assertHeld(): void };
interface Internals {
  loadStoredData(): Promise<Memory>;
  mutate(update: (data: Memory) => void): Promise<void>;
  deposits(data: Memory): Promise<DepositAiConfig[]>;
  acquireLock(): Promise<Release>;
  audit(deposit: DepositAiConfig, settings: AiAuditorSettings): Promise<AiAuditVerdict>;
  startRun(
    trigger: AiAuditRunRecord["triggeredBy"],
    request?: VerifySingleDepositRequest,
    onlyErrors?: boolean,
    bankPublicId?: string
  ): Promise<{ runId: string; completion: Promise<unknown> }>;
}
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function harness() {
  const memory: Memory = {
    settings: {
      ...DEFAULT_SETTINGS,
      apiKey: "test-only",
      checkConditions: false,
      thinkingLevel: "high",
      schedule: {
        ...DEFAULT_SETTINGS.schedule,
        enabled: true,
        frequency: "weekly",
        daysOfWeek: [1, 3, 6]
      }
    },
    history: []
  };
  const service = new AiRateAuditorService(
    { pool: { query: vi.fn().mockResolvedValue({ rows: [] }) } } as never,
    {} as never,
    {} as never
  );
  const internals = service as unknown as Internals;
  vi.spyOn(internals, "loadStoredData").mockImplementation(async () => structuredClone(memory));
  vi.spyOn(internals, "mutate").mockImplementation(async (update) => {
    update(memory);
  });
  const release = Object.assign(
    vi.fn(async () => {}),
    { assertHeld: vi.fn() }
  );
  vi.spyOn(internals, "acquireLock").mockResolvedValue(release);
  const deposits = [1, 2, 3].map((n) => ({
    offerPublicId: id(n),
    bankPublicId: id(n < 3 ? 10 : 20),
    bankName: "Same name",
    productName: `Product ${n}`,
    enabled: n !== 2,
    sourceUrl: n === 2 ? "" : "https://example.org/rates",
    customPrompt: "",
    currentRate: 10
  })) as DepositAiConfig[];
  vi.spyOn(internals, "deposits").mockResolvedValue(deposits);
  const audit = vi.spyOn(internals, "audit").mockImplementation(
    async () =>
      ({
        scope: "rates_only",
        status: "matched",
        detectedRate: 10,
        currentRate: 10,
        difference: 0,
        confidence: "high",
        summary: "Verified",
        sourceQuote: "",
        conditionsFound: "",
        recommendation: "",
        sourceType: "url",
        sourceName: "Test source",
        durationMs: 0,
        checkedAt: new Date().toISOString(),
        comparisons: [],
        usage: { inputTokens: 100, outputTokens: 20, weightedTokens: 180 }
      }) as AiAuditVerdict
  );
  return { service, internals, memory, audit, release };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
describe("auditor run orchestration without external services", () => {
  it("leaves application to the automation policy even when legacy auto-apply is enabled", async () => {
    const { service, memory, audit } = harness();
    memory.settings.autoApplyChanges = true;
    const original = await audit.getMockImplementation()!({} as never, {} as never);
    audit.mockResolvedValue({
      ...original,
      status: "mismatch",
      comparisons: [
        {
          id: "rate-1",
          label: "Ставка",
          kind: "base_rate",
          unit: "percent",
          before: 10,
          after: 12,
          context: "",
          status: "mismatch",
          confidence: "high",
          comparable: true,
          evidenceVerified: true,
          sourceId: "S1",
          sourceQuote: "12% годовых",
          explanation: ""
        }
      ]
    });
    const result = await service.verifyForAutomation(id(1));
    expect(result.runId).toBe(memory.history[0]?.id);
    expect(result.verdict.status).toBe("mismatch");
    expect(
      memory.history[0]?.logs.some((entry) => entry.message.includes("Нет действующего"))
    ).toBe(false);
    expect(result.verdict.comparisons?.[0]?.application).toBeUndefined();
  });
  it.each(["schedule", "manual_batch", "manual_bank", "manual_single"] as const)(
    "enforces %s scope in the executed job and saved report",
    async (trigger) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-10-05T12:00:00Z"));
      const { internals, memory, audit, release } = harness();
      const started = await internals.startRun(
        trigger,
        trigger === "manual_single" ? { offerPublicId: id(2) } : undefined,
        false,
        trigger === "manual_bank" ? id(10) : undefined
      );
      await started.completion;
      expect(memory.history[0]).toMatchObject({
        status: "completed",
        configuration: { checkConditions: trigger !== "schedule" }
      });
      expect(audit.mock.calls.map(([deposit]) => deposit.offerPublicId).sort()).toEqual(
        (trigger === "schedule"
          ? [id(1), id(3)]
          : trigger === "manual_bank"
            ? [id(1), id(2)]
            : trigger === "manual_single"
              ? [id(2)]
              : [id(1), id(2), id(3)]
        ).sort()
      );
      for (const [, settings] of audit.mock.calls)
        expect(settings).toMatchObject({
          checkConditions: trigger !== "schedule",
          thinkingLevel: trigger === "schedule" ? "low" : "high"
        });
      expect(memory.settings).toMatchObject({ checkConditions: false, thinkingLevel: "high" });
      expect(release).toHaveBeenCalledOnce();
    }
  );
  it("does not spend another model request after a failed scheduled run on the same day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-05T12:00:00Z"));
    const { service, internals, audit, memory } = harness();
    audit.mockImplementation(
      async () =>
        ({
          scope: "rates_only",
          status: "error",
          checkedAt: new Date().toISOString(),
          error: "Model timeout"
        }) as AiAuditVerdict
    );
    await (
      await internals.startRun("schedule")
    ).completion;
    expect(memory.history[0]?.status).toBe("failed");
    await service.checkSchedule();
    expect(audit).toHaveBeenCalledTimes(2);
    await expect(internals.startRun("schedule")).rejects.toThrow("сейчас не требуется");
    vi.setSystemTime(new Date("2026-10-06T12:00:00Z"));
    await service.checkSchedule();
    expect(audit).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date("2026-10-07T12:00:00Z"));
    await (
      await internals.startRun("schedule")
    ).completion;
    expect(audit).toHaveBeenCalledTimes(4);
  });
  it("returns empty daily counters after midnight while preserving history and redacting credentials", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-05T20:59:00Z"));
    const { service, internals } = harness();
    await (
      await internals.startRun("manual_batch")
    ).completion;
    expect((await service.getStatus()).dailyStats?.manual).toMatchObject({
      products: 3,
      inputTokens: 300
    });
    vi.setSystemTime(new Date("2026-10-05T21:00:00Z"));
    const status = await service.getStatus();
    expect(status.dailyStats).toMatchObject({
      date: "2026-10-06",
      manual: { products: 0, inputTokens: 0 },
      automatic: { products: 0 }
    });
    expect(status.history[0]?.items).toHaveLength(3);
    expect(status.settings.apiKey).toBe("");
  });
});
