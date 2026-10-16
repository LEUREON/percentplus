import { describe, expect, it } from "vitest";
import {
  auditDayKey,
  auditDaySummary,
  retainedAuditRuns,
  type AiAuditRunRecord
} from "./ai-rate-auditor.js";

function run(
  id: string,
  trigger: AiAuditRunRecord["triggeredBy"],
  checkedAt: string,
  inputTokens = 10
): AiAuditRunRecord {
  return {
    id,
    triggeredBy: trigger,
    startedAt: checkedAt,
    finishedAt: checkedAt,
    status: "completed",
    items: [
      {
        offerPublicId: "one",
        verdict: {
          scope: "rates_only",
          status: "matched",
          checkedAt,
          usage: { inputTokens, outputTokens: 2 },
          comparisons: []
        }
      }
    ]
  } as unknown as AiAuditRunRecord;
}
describe("audit daily accounting", () => {
  it("counts applications on their own day even after rechecking or applying yesterday's report", () => {
    const previous = run("previous", "manual_single", "2026-10-08T10:00:00Z");
    previous.items[0]!.verdict.comparisons = [
      { id: "rate:first", application: { appliedAt: "2026-10-09T10:00:00Z", appliedBy: "editor" } }
    ] as never;
    const latest = run("latest", "manual_single", "2026-10-09T11:00:00Z");
    expect(auditDaySummary([latest, previous], "2026-10-09", "manual")).toMatchObject({
      products: 1,
      applied: 1,
      checks: 1
    });
    expect(auditDaySummary([previous], "2026-10-08", "manual").applied).toBe(0);
  });
  it("starts a new day at Moscow midnight without modifying saved results", () => {
    const before = run("before", "schedule", "2026-10-09T20:59:59Z");
    const after = run("after", "schedule", "2026-10-09T21:00:00Z");
    after.startedAt = before.startedAt;
    expect(auditDayKey(before.items[0]!.verdict.checkedAt)).toBe("2026-10-09");
    expect(auditDayKey(new Date(after.items[0]!.verdict.checkedAt))).toBe("2026-10-10");
    const history = [after, before];
    const snapshot = JSON.stringify(history);
    expect(auditDaySummary(history, "2026-10-10", "automatic")).toMatchObject({
      products: 1,
      checks: 1,
      inputTokens: 10
    });
    expect(auditDaySummary(history, "2026-10-11", "automatic")).toMatchObject({
      products: 0,
      checks: 0,
      inputTokens: 0
    });
    expect(JSON.stringify(history)).toBe(snapshot);
    expect(auditDayKey("invalid")).toBe("");
  });
  it("separates modes and counts every request but only the latest result of each product", () => {
    const first = run("first", "manual_bank", "2026-10-09T10:00:00Z", 100);
    const latest = run("latest", "manual_single", "2026-10-09T11:00:00Z", 200);
    latest.items[0]!.verdict.status = "error";
    const auto = run("auto", "schedule", "2026-10-09T12:00:00Z", 300);
    const history = [latest, auto, first];
    expect(auditDaySummary(history, "2026-10-09", "manual")).toMatchObject({
      products: 1,
      checks: 2,
      attention: 1,
      matched: 0,
      inputTokens: 300,
      outputTokens: 4
    });
    expect(auditDaySummary(history, "2026-10-09", "automatic")).toMatchObject({
      products: 1,
      checks: 1,
      attention: 0,
      matched: 1,
      inputTokens: 300
    });
    expect(auditDaySummary(history, "2026-10-09", "all")).toMatchObject({
      products: 1,
      checks: 3,
      matched: 1,
      inputTokens: 600
    });
  });
  it("retains separate archives and every current-day run when manual traffic is high", () => {
    const oldAuto = Array.from({ length: 50 }, (_, i) =>
      run(`auto-${i}`, "schedule", "2026-10-08T10:00:00Z")
    );
    const todayManual = Array.from({ length: 80 }, (_, i) =>
      run(`manual-${i}`, "manual_single", "2026-10-09T10:00:00Z")
    );
    const oldManual = Array.from({ length: 50 }, (_, i) =>
      run(`old-manual-${i}`, "manual_batch", "2026-10-07T10:00:00Z")
    );
    const history = [...todayManual, ...oldAuto, ...oldManual];
    const retained = retainedAuditRuns(history, "2026-10-09");
    expect(retained.filter((entry) => entry.triggeredBy === "schedule")).toHaveLength(40);
    expect(retained.filter((entry) => entry.triggeredBy !== "schedule")).toHaveLength(80);
    expect(auditDaySummary(retained, "2026-10-09", "manual").checks).toBe(80);
    const tomorrow = retainedAuditRuns(history, "2026-10-10");
    expect(tomorrow).toHaveLength(80);
    const active = run("active", "manual_single", "2026-10-01T10:00:00Z");
    active.status = "running";
    expect(retainedAuditRuns([...history, active], "2026-10-10")).toContain(active);
  });
});
