import { describe, expect, it } from "vitest";
import { dueScheduleKey, nextScheduleTime } from "./schedule.js";
import { DEFAULT_SETTINGS } from "./ai-rate-auditor.service.js";
import { validateSettings } from "./ai-rate-auditor.input.js";
const base = { ...DEFAULT_SETTINGS.schedule, enabled: true };
describe("schedule", () => {
  it("runs Monday, Wednesday and Saturday only, including Moscow day boundaries", () => {
    const schedule = { ...base, frequency: "weekly" as const, daysOfWeek: [1, 3, 6] };
    for (const day of [5, 7, 10])
      expect(
        dueScheduleKey(schedule, new Date(`2026-10-${String(day).padStart(2, "0")}T01:00:00Z`))
      ).not.toBeNull();
    for (const day of [6, 8, 9, 11])
      expect(
        dueScheduleKey(schedule, new Date(`2026-10-${String(day).padStart(2, "0")}T01:00:00Z`))
      ).toBeNull();
    expect(nextScheduleTime(schedule, new Date("2026-10-07T02:00:00Z"))?.toISOString()).toBe(
      "2026-10-10T01:00:00.000Z"
    );
    expect(dueScheduleKey(schedule, new Date("2026-10-09T21:00:00Z"))).toBeNull();
    expect(dueScheduleKey(schedule, new Date("2026-10-10T20:59:59Z"))).toBe("2026-10-10");
    expect(dueScheduleKey(schedule, new Date("2026-10-10T21:00:00Z"))).toBeNull();
  });
  it("uses Moscow independently of server timezone and catches up within the day", () => {
    expect(dueScheduleKey(base, new Date("2026-10-05T00:59:00Z"))).toBeNull();
    expect(dueScheduleKey(base, new Date("2026-10-05T01:20:00Z"))).toBe("2026-10-05");
    expect(nextScheduleTime(base, new Date("2026-10-05T00:00:00Z"))?.toISOString()).toBe(
      "2026-10-05T01:00:00.000Z"
    );
  });
  it("handles month end, including leap year", () => {
    const schedule = { ...base, frequency: "monthly" as const, dayOfMonth: 31 };
    expect(dueScheduleKey(schedule, new Date("2028-02-29T02:00:00Z"))).toBe("2028-02-29");
    expect(dueScheduleKey(schedule, new Date("2026-02-28T02:00:00Z"))).toBe("2026-02-28");
    expect(nextScheduleTime(schedule, new Date("2026-01-31T02:00:00Z"))?.toISOString()).toBe(
      "2026-02-28T01:00:00.000Z"
    );
  });
  it("respects chosen weekdays and date boundaries", () => {
    const schedule = {
      ...base,
      frequency: "weekly" as const,
      daysOfWeek: [7],
      startDate: "2026-10-10",
      endDate: "2026-10-12"
    };
    expect(nextScheduleTime(schedule, new Date("2026-10-05T01:00:00Z"))?.toISOString()).toBe(
      "2026-10-11T01:00:00.000Z"
    );
    expect(nextScheduleTime(schedule, new Date("2026-10-12T01:00:00Z"))).toBeNull();
    expect(dueScheduleKey(schedule, new Date("2026-10-04T03:00:00Z"))).toBeNull();
  });
  it("skips nonexistent local DST time", () => {
    const schedule = { ...base, timezone: "Europe/Berlin", timeOfDay: "02:30" };
    expect(nextScheduleTime(schedule, new Date("2026-03-28T23:00:00Z"))?.toISOString()).toBe(
      "2026-03-30T00:30:00.000Z"
    );
  });
  it.each([
    { timeOfDay: "25:00" },
    { dayOfMonth: 0 },
    { frequency: "weekly", daysOfWeek: [] },
    { startDate: "2026-02-30" },
    { startDate: "2026-11-01", endDate: "2026-10-01" },
    { timezone: "Invalid/Zone" }
  ])("rejects malformed schedule %j", (patch) => {
    expect(() =>
      validateSettings({ ...DEFAULT_SETTINGS, schedule: { ...base, ...patch } } as never)
    ).toThrow();
  });
});
