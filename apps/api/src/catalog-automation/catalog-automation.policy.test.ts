import { describe, expect, it } from "vitest";
import { DEFAULT_AUTOMATION_SETTINGS } from "@bank-scanner/contracts/catalog-automation";
import { automationRetryDelay, automationSettings } from "./catalog-automation.policy.js";
describe("automation policy", () => {
  it("preserves settings omitted by partial updates", () => {
    expect(
      automationSettings({ mode: "automatic" }, { ...DEFAULT_AUTOMATION_SETTINGS, maxAttempts: 4 })
    ).toMatchObject({ mode: "automatic", maxAttempts: 4, timeOfDay: "06:00" });
  });
  it("stores a reserve model ID independently of the schedule", () => {
    expect(
      automationSettings({
        documentFallbackEnabled: true,
        documentFallbackModel: " gemini-3.1-pro "
      })
    ).toMatchObject({
      enabled: false,
      documentFallbackEnabled: true,
      documentFallbackModel: "gemini-3.1-pro"
    });
  });
  it.each([
    { maxAttempts: 0 },
    { maxModelCallsPerDay: 7 },
    { updateRates: false, updateConditions: true },
    { maxModelCallsPerDay: 1.5 },
    { timeOfDay: "25:00" },
    { timezone: "unknown/zone" },
    { excludedBankIds: ["not-a-bank"] },
    { enabled: "true" },
    { documentFallbackModel: "https://gateway.example/model" }
  ])("rejects invalid settings %j", (value) => {
    expect(() => automationSettings(value)).toThrow();
  });
  it("bounds retry delays", () => {
    expect(automationRetryDelay(1)).toBe(60000);
    expect(automationRetryDelay(5)).toBe(960000);
    expect(automationRetryDelay(100)).toBe(3600000);
  });
});
