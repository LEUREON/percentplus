import { expect, it, vi } from "vitest";
import { SiteSettingsService } from "./site-settings.service.js";
import {
  defaultSiteSeoSettings,
  defaultSiteAiAccessSettings,
  defaultSiteAdvertisingSettings,
  defaultSiteAnalyticsSettings
} from "./site-settings.defaults.js";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
it("never exposes private or unknown fields from public feature settings", async () => {
  const service = new SiteSettingsService({} as DatabaseConnection);
  vi.spyOn(
    service as unknown as { getOrCreate(): Promise<unknown> },
    "getOrCreate"
  ).mockResolvedValue({
    features: {
      loginEnabled: true,
      aiRateAuditor: { settings: { apiKey: "leaked-key" } },
      unknownSecret: "another-secret"
    },
    seo: defaultSiteSeoSettings,
    aiAccess: defaultSiteAiAccessSettings,
    advertising: defaultSiteAdvertisingSettings,
    analytics: defaultSiteAnalyticsSettings,
    publicId: "test",
    revision: 1n,
    updatedAt: new Date()
  });
  const result = await service.getPublic();
  expect(result.features.loginEnabled).toBe(true);
  expect(JSON.stringify(result)).not.toContain("leaked-key");
  expect(JSON.stringify(result)).not.toContain("another-secret");
});
