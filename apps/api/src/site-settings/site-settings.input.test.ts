import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";

import {
  defaultSiteAdvertisingSettings,
  defaultSiteAiAccessSettings,
  defaultSiteAnalyticsSettings,
  defaultSiteSeoSettings
} from "./site-settings.defaults.js";
import { parseSiteSettingsUpdate } from "./site-settings.input.js";

function validInput() {
  return {
    advertising: structuredClone(defaultSiteAdvertisingSettings),
    aiAccess: structuredClone(defaultSiteAiAccessSettings),
    analytics: structuredClone(defaultSiteAnalyticsSettings),
    revision: "1",
    seo: structuredClone(defaultSiteSeoSettings)
  };
}

describe("site settings input", () => {
  it("accepts the complete safe configuration", () => {
    const result = parseSiteSettingsUpdate(validInput());

    expect(result.seo.siteName).toBe("Процент Плюс");
    expect(result.aiAccess.allowOaiSearchBot).toBe(true);
    expect(result.revision).toBe("1");
  });

  it("requires a reusable title placeholder", () => {
    const input = validInput();
    input.seo.titleTemplate = "Процент Плюс";

    expect(() => parseSiteSettingsUpdate(input)).toThrow(BadRequestException);
  });

  it("rejects an unsafe custom analytics URL", () => {
    const input = validInput();
    input.analytics.customPixelUrl = "javascript:alert(1)";

    expect(() => parseSiteSettingsUpdate(input)).toThrow(BadRequestException);
  });

  it("accepts valid depositTaxFreeLimitOverride", () => {
    const input = validInput() as ReturnType<typeof validInput> & { features?: Record<string, unknown> };
    input.features = {
      loginEnabled: true,
      consultationEnabled: true,
      cbrKeyRateOverride: null,
      depositTaxFreeLimitOverride: 210_000
    };

    const result = parseSiteSettingsUpdate(input);
    expect(result.features.depositTaxFreeLimitOverride).toBe(210_000);
  });

  it("rejects negative depositTaxFreeLimitOverride", () => {
    const input = validInput() as ReturnType<typeof validInput> & { features?: Record<string, unknown> };
    input.features = {
      loginEnabled: true,
      consultationEnabled: true,
      cbrKeyRateOverride: null,
      depositTaxFreeLimitOverride: -100
    };

    expect(() => parseSiteSettingsUpdate(input)).toThrow(BadRequestException);
  });
});

