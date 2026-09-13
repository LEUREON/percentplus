import { describe, expect, it } from "vitest";
import { currentBrandSeo, currentBrandText } from "./site-branding.js";
import { defaultSiteSeoSettings } from "./site-settings.defaults.js";

describe("Процент Плюс branding", () => {
  it("rebrands legacy visible settings without touching operational settings", () => {
    const old = structuredClone(defaultSiteSeoSettings);
    old.siteName = "Bank Scanner";
    old.titleTemplate = "%s — Bank Scanner";
    old.pages.banks.description = "Банки на Bank Scanner";
    const next = currentBrandSeo(old);
    expect(next.siteName).toBe("Процент Плюс");
    expect(next.titleTemplate).toBe("%s — Процент Плюс");
    expect(next.pages.banks.description).toBe("Банки на Процент Плюс");
    expect(next.siteUrl).toBe(old.siteUrl);
    expect(next.indexSite).toBe(old.indexSite);
    expect(old.siteName).toBe("Bank Scanner");
  });
  it("keeps custom text and technical names intact", () => {
    expect(currentBrandText("@bank-scanner/api")).toBe("@bank-scanner/api");
    expect(currentBrandText("Мой каталог")).toBe("Мой каталог");
  });
});
