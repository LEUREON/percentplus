import { describe, expect, it, vi } from "vitest";
import type { DepositAiConfig } from "@bank-scanner/contracts/ai-rate-auditor";
import { AiRateAuditorService, DEFAULT_SETTINGS } from "./ai-rate-auditor.service.js";
import { selectRunDeposits, settingsForRun } from "./run-policy.js";

const deposits = [
  {
    bankPublicId: "a",
    offerPublicId: "a1",
    bankName: "Same name",
    enabled: true,
    sourceUrl: "https://example.org",
    customPrompt: ""
  },
  {
    bankPublicId: "a",
    offerPublicId: "a2",
    bankName: "Same name",
    enabled: false,
    sourceUrl: "",
    customPrompt: "",
    lastStatus: "error"
  },
  {
    bankPublicId: "b",
    offerPublicId: "b1",
    bankName: "Same name",
    enabled: true,
    sourceUrl: "",
    customPrompt: "https://example.org/rate"
  }
] as DepositAiConfig[];
describe("server audit run policy", () => {
  it("validates bank requests before starting work and routes the stable ID to a manual-bank run", async () => {
    const service = new AiRateAuditorService({} as never, {} as never, {} as never);
    const start = vi
      .spyOn(
        service as unknown as {
          startRun(...args: unknown[]): Promise<{ runId: string; completion: Promise<undefined> }>;
        },
        "startRun"
      )
      .mockResolvedValue({ runId: "bank-run", completion: Promise.resolve(undefined) });
    for (const input of [
      null,
      [],
      {},
      { bankPublicId: "not-id" },
      { bankPublicId: "00000000-0000-4000-8000-000000000001", checkConditions: false }
    ])
      await expect(service.startBank(input)).rejects.toThrow();
    expect(start).not.toHaveBeenCalled();
    await expect(
      service.startBank({ bankPublicId: "00000000-0000-4000-8000-000000000001" })
    ).resolves.toEqual({ runId: "bank-run" });
    expect(start).toHaveBeenCalledWith(
      "manual_bank",
      undefined,
      false,
      "00000000-0000-4000-8000-000000000001"
    );
  });
  it("forces manual condition review and economical rate-only schedules regardless of legacy flags", () => {
    for (const checkConditions of [true, false]) {
      const saved = { ...DEFAULT_SETTINGS, checkConditions, thinkingLevel: "high" as const };
      const snapshot = JSON.stringify(saved);
      for (const trigger of ["manual_batch", "manual_single", "manual_bank"] as const)
        expect(settingsForRun(saved, trigger)).toMatchObject({
          checkConditions: true,
          thinkingLevel: "high"
        });
      expect(settingsForRun(saved, "schedule")).toMatchObject({
        checkConditions: false,
        thinkingLevel: "low"
      });
      expect(JSON.stringify(saved)).toBe(snapshot);
    }
  });
  it("selects a bank by stable ID, includes disabled products and never leaks same-name banks", () => {
    expect(
      selectRunDeposits(deposits, "manual_bank", false, "a").map((item) => item.offerPublicId)
    ).toEqual(["a1", "a2"]);
    expect(selectRunDeposits(deposits, "manual_batch")).toHaveLength(3);
    expect(selectRunDeposits(deposits, "schedule").map((item) => item.offerPublicId)).toEqual([
      "a1",
      "b1"
    ]);
    expect(
      selectRunDeposits(deposits, "manual_batch", true).map((item) => item.offerPublicId)
    ).toEqual(["a2"]);
    expect(() => selectRunDeposits(deposits, "manual_bank", false, "unknown")).toThrow(
      "не найдены"
    );
    expect(() => selectRunDeposits(deposits, "manual_bank")).toThrow("не найдены");
  });
});
