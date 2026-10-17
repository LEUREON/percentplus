import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./ai-rate-auditor.service.js";
import { validateSettings } from "./ai-rate-auditor.input.js";
import { AI_LONG_DOCUMENT_SETTINGS } from "@bank-scanner/contracts/ai-rate-auditor";

describe("audit output budget", () => {
  it.each([256, 2048, 8192, 16384, 32768, 32769, 65536])(
    "accepts a configured budget of %s",
    (maxOutputTokens) => {
      expect(() => validateSettings({ ...DEFAULT_SETTINGS, maxOutputTokens })).not.toThrow();
    }
  );
  it.each([0, 255, 65537, 1000000, 8192.5, Infinity, NaN])(
    "rejects invalid budget %s",
    (maxOutputTokens) => {
      expect(() => validateSettings({ ...DEFAULT_SETTINGS, maxOutputTokens })).toThrow(
        "Лимит ответа"
      );
    }
  );
});

describe("model wait budget", () => {
  it.each([30, 180, 600, 900, 1200])("accepts %s seconds", (modelTimeoutSeconds) => {
    expect(() => validateSettings({ ...DEFAULT_SETTINGS, modelTimeoutSeconds })).not.toThrow();
  });
  it.each([0, 29, 1201, 60.5, Infinity, NaN])("rejects %s seconds", (modelTimeoutSeconds) => {
    expect(() => validateSettings({ ...DEFAULT_SETTINGS, modelTimeoutSeconds })).toThrow(
      "Ожидание модели"
    );
  });
});

describe("long document settings", () => {
  it("accepts the entire large-document profile", () => {
    expect(() =>
      validateSettings({ ...DEFAULT_SETTINGS, ...AI_LONG_DOCUMENT_SETTINGS })
    ).not.toThrow();
  });
  it.each([500001, 750000, 1000000])("accepts %s input characters", (maxInputChars) => {
    expect(() => validateSettings({ ...DEFAULT_SETTINGS, maxInputChars })).not.toThrow();
  });
  it.each([999, 1000001, 120000.5, Infinity, NaN])(
    "rejects %s input characters",
    (maxInputChars) => {
      expect(() => validateSettings({ ...DEFAULT_SETTINGS, maxInputChars })).toThrow(
        "Лимит документа"
      );
    }
  );
});

describe("read-only condition review setting", () => {
  it.each([true, false])("accepts %s without expanding write permissions", (checkConditions) => {
    expect(() => validateSettings({ ...DEFAULT_SETTINGS, checkConditions })).not.toThrow();
  });
  it("rejects non-boolean values", () => {
    expect(() =>
      validateSettings({ ...DEFAULT_SETTINGS, checkConditions: "true" as unknown as boolean })
    ).toThrow("проверки условий");
  });
});
