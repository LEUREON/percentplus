import { BadRequestException } from "@nestjs/common";
import type {
  SiteAdPlacement,
  SiteAdPlacementId,
  SiteAdvertisingSettings,
  SiteAiAccessSettings,
  SiteAnalyticsSettings,
  SitePageSeoSettings,
  SiteSeoPageKey,
  SiteSeoSettings,
  SiteSettingsUpdateRequest
} from "@bank-scanner/contracts/site-settings";

const pageKeys: SiteSeoPageKey[] = ["deposits", "banks", "rates", "consultation"];
const placementKeys: SiteAdPlacementId[] = [
  "catalog_top",
  "catalog_inline",
  "bank_profile",
  "rates"
];

function invalid(detail: string): never {
  throw new BadRequestException({
    detail,
    status: 400,
    title: "Invalid site settings request",
    type: "about:blank"
  });
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return invalid(`Field "${field}" must be a JSON object.`);
  }
  return value as Record<string, unknown>;
}

function exactKeys(body: Record<string, unknown>, allowed: readonly string[], field: string): void {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) invalid(`Unknown field "${field}.${unknown[0]}".`);
}

function text(
  body: Record<string, unknown>,
  field: string,
  maximum: number,
  options: { allowEmpty?: boolean } = {}
): string {
  const value = body[field];
  if (typeof value !== "string") invalid(`Field "${field}" must be a string.`);
  const normalized = value.trim();
  if ((!options.allowEmpty && normalized.length === 0) || normalized.length > maximum) {
    invalid(`Field "${field}" has an invalid length.`);
  }
  return normalized;
}

function bool(body: Record<string, unknown>, field: string): boolean {
  const value = body[field];
  if (typeof value !== "boolean") invalid(`Field "${field}" must be boolean.`);
  return value;
}

function webUrl(value: string, field: string, allowEmpty = true): string {
  if (value.length === 0 && allowEmpty) return "";
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return invalid(`Field "${field}" must be an HTTP(S) URL.`);
  }
}

function assetUrl(value: string, field: string): string {
  if (value.length === 0 || value.startsWith("/")) return value;
  return webUrl(value, field);
}

function page(value: unknown, key: SiteSeoPageKey): SitePageSeoSettings {
  const body = record(value, `seo.pages.${key}`);
  exactKeys(body, ["description", "keywords", "noIndex", "path", "title"], `seo.pages.${key}`);
  const path = text(body, "path", 120);
  if (!/^\/[a-z0-9/_-]*$/i.test(path)) invalid(`Field "seo.pages.${key}.path" is invalid.`);
  if (!Array.isArray(body.keywords) || body.keywords.length > 500) {
    invalid(`Field "seo.pages.${key}.keywords" must contain up to 500 values.`);
  }
  const keywords = body.keywords.map((item) => {
    if (typeof item !== "string" || item.trim().length === 0 || item.trim().length > 80) {
      return invalid(`Field "seo.pages.${key}.keywords" contains an invalid value.`);
    }
    return item.trim();
  });
  return {
    description: text(body, "description", 320),
    keywords: [...new Set(keywords)],
    noIndex: bool(body, "noIndex"),
    path,
    title: text(body, "title", 120)
  };
}

function seo(value: unknown): SiteSeoSettings {
  const body = record(value, "seo");
  exactKeys(
    body,
    [
      "defaultDescription",
      "defaultOgImageUrl",
      "googleSiteVerification",
      "indexSite",
      "pages",
      "siteName",
      "siteUrl",
      "titleTemplate",
      "yandexSiteVerification"
    ],
    "seo"
  );
  const pagesBody = record(body.pages, "seo.pages");
  exactKeys(pagesBody, pageKeys, "seo.pages");
  const titleTemplate = text(body, "titleTemplate", 160);
  if (!titleTemplate.includes("%s")) invalid('Field "seo.titleTemplate" must contain "%s".');
  return {
    defaultDescription: text(body, "defaultDescription", 320),
    defaultOgImageUrl: assetUrl(
      text(body, "defaultOgImageUrl", 2_000, { allowEmpty: true }),
      "seo.defaultOgImageUrl"
    ),
    googleSiteVerification: text(body, "googleSiteVerification", 256, { allowEmpty: true }),
    indexSite: bool(body, "indexSite"),
    pages: {
      banks: page(pagesBody.banks, "banks"),
      consultation: page(pagesBody.consultation, "consultation"),
      deposits: page(pagesBody.deposits, "deposits"),
      rates: page(pagesBody.rates, "rates")
    },
    siteName: text(body, "siteName", 100),
    siteUrl: webUrl(text(body, "siteUrl", 2_000), "seo.siteUrl", false),
    titleTemplate,
    yandexSiteVerification: text(body, "yandexSiteVerification", 256, { allowEmpty: true })
  };
}

function aiAccess(value: unknown): SiteAiAccessSettings {
  const body = record(value, "aiAccess");
  exactKeys(
    body,
    [
      "allowAnthropicAi",
      "allowChatGptUser",
      "allowClaudeBot",
      "allowClaudeWeb",
      "allowGoogleExtended",
      "allowGptBot",
      "allowOaiAdsBot",
      "allowOaiSearchBot",
      "allowOtherBots",
      "allowPerplexityBot",
      "llmsTxtEnabled",
      "publicApiEnabled",
      "summary"
    ],
    "aiAccess"
  );
  return {
    allowAnthropicAi: bool(body, "allowAnthropicAi"),
    allowChatGptUser: bool(body, "allowChatGptUser"),
    allowClaudeBot: bool(body, "allowClaudeBot"),
    allowClaudeWeb: bool(body, "allowClaudeWeb"),
    allowGoogleExtended: bool(body, "allowGoogleExtended"),
    allowGptBot: bool(body, "allowGptBot"),
    allowOaiAdsBot: bool(body, "allowOaiAdsBot"),
    allowOaiSearchBot: bool(body, "allowOaiSearchBot"),
    allowOtherBots: bool(body, "allowOtherBots"),
    allowPerplexityBot: bool(body, "allowPerplexityBot"),
    llmsTxtEnabled: bool(body, "llmsTxtEnabled"),
    publicApiEnabled: bool(body, "publicApiEnabled"),
    summary: text(body, "summary", 800)
  };
}

function adPlacement(value: unknown, key: SiteAdPlacementId): SiteAdPlacement {
  const body = record(value, `advertising.placements.${key}`);
  exactKeys(
    body,
    [
      "description",
      "embedCode",
      "enabled",
      "id",
      "imageUrl",
      "label",
      "renderMode",
      "targetUrl",
      "title"
    ],
    `advertising.placements.${key}`
  );
  if (body.id !== key) invalid(`Field "advertising.placements.${key}.id" is invalid.`);
  if (body.renderMode !== "native" && body.renderMode !== "embed") {
    invalid(`Field "advertising.placements.${key}.renderMode" is invalid.`);
  }
  return {
    description: text(body, "description", 240, { allowEmpty: true }),
    embedCode: text(body, "embedCode", 30_000, { allowEmpty: true }),
    enabled: bool(body, "enabled"),
    id: key,
    imageUrl: assetUrl(
      text(body, "imageUrl", 2_000, { allowEmpty: true }),
      `advertising.placements.${key}.imageUrl`
    ),
    label: text(body, "label", 40, { allowEmpty: true }),
    renderMode: body.renderMode,
    targetUrl: webUrl(
      text(body, "targetUrl", 2_000, { allowEmpty: true }),
      `advertising.placements.${key}.targetUrl`
    ),
    title: text(body, "title", 120, { allowEmpty: true })
  };
}

function advertising(value: unknown): SiteAdvertisingSettings {
  const body = record(value, "advertising");
  exactKeys(body, ["disclosureLabel", "enabled", "placements"], "advertising");
  const placements = record(body.placements, "advertising.placements");
  exactKeys(placements, placementKeys, "advertising.placements");
  return {
    disclosureLabel: text(body, "disclosureLabel", 40, { allowEmpty: true }),
    enabled: bool(body, "enabled"),
    placements: {
      bank_profile: adPlacement(placements.bank_profile, "bank_profile"),
      catalog_inline: adPlacement(placements.catalog_inline, "catalog_inline"),
      catalog_top: adPlacement(placements.catalog_top, "catalog_top"),
      rates: adPlacement(placements.rates, "rates")
    }
  };
}

function analytics(value: unknown): SiteAnalyticsSettings {
  const body = record(value, "analytics");
  exactKeys(
    body,
    ["customPixelUrl", "enabled", "googleAnalyticsId", "maskIp", "yandexMetrikaId"],
    "analytics"
  );
  const yandexMetrikaId = text(body, "yandexMetrikaId", 20, { allowEmpty: true });
  let googleAnalyticsId = text(body, "googleAnalyticsId", 2000, { allowEmpty: true }).toUpperCase();
  const gaMatch = googleAnalyticsId.match(/(GTM?-[A-Z0-9]{4,24})/);
  if (gaMatch) {
    googleAnalyticsId = gaMatch[0];
  } else if (googleAnalyticsId.length > 0) {
    googleAnalyticsId = googleAnalyticsId.slice(0, 32); // fallback to raw input for the error check
  }
  const customPixelUrl = text(body, "customPixelUrl", 2_000, { allowEmpty: true });
  if (yandexMetrikaId.length > 0 && !/^[1-9][0-9]{0,19}$/.test(yandexMetrikaId)) {
    invalid('Field "analytics.yandexMetrikaId" must be a numeric tag ID.');
  }
  if (googleAnalyticsId.length > 0 && !/^(G|GTM)-[A-Z0-9]{4,24}$/.test(googleAnalyticsId)) {
    invalid('Field "analytics.googleAnalyticsId" must be a GA4 or GTM ID.');
  }
  if (customPixelUrl.length > 0) {
    const normalized = webUrl(customPixelUrl, "analytics.customPixelUrl");
    if (!normalized.startsWith("https://")) {
      invalid('Field "analytics.customPixelUrl" must use HTTPS.');
    }
  }
  return {
    customPixelUrl,
    enabled: bool(body, "enabled"),
    googleAnalyticsId,
    maskIp: bool(body, "maskIp"),
    yandexMetrikaId
  };
}

function features(value: unknown): import("@bank-scanner/contracts/site-settings").SiteFeaturesSettings {
  if (value === undefined || value === null) {
    return {
      loginEnabled: true,
      consultationEnabled: true,
      cbrKeyRateOverride: null,
      depositTaxFreeLimitOverride: null
    };
  }
  const body = record(value, "features");
  exactKeys(body, ["loginEnabled", "consultationEnabled", "cbrKeyRateOverride", "depositTaxFreeLimitOverride"], "features");
  let cbrKeyRateOverride: number | null = null;
  if (body.cbrKeyRateOverride !== undefined && body.cbrKeyRateOverride !== null && body.cbrKeyRateOverride !== "") {
    if (typeof body.cbrKeyRateOverride === "number" && Number.isFinite(body.cbrKeyRateOverride) && body.cbrKeyRateOverride >= 0 && body.cbrKeyRateOverride <= 100) {
      cbrKeyRateOverride = body.cbrKeyRateOverride;
    } else {
      invalid("features.cbrKeyRateOverride must be a valid percentage between 0 and 100 or null");
    }
  }
  let depositTaxFreeLimitOverride: number | null = null;
  if (body.depositTaxFreeLimitOverride !== undefined && body.depositTaxFreeLimitOverride !== null && body.depositTaxFreeLimitOverride !== "") {
    if (typeof body.depositTaxFreeLimitOverride === "number" && Number.isFinite(body.depositTaxFreeLimitOverride) && body.depositTaxFreeLimitOverride >= 0) {
      depositTaxFreeLimitOverride = Math.round(body.depositTaxFreeLimitOverride);
    } else {
      invalid("features.depositTaxFreeLimitOverride must be a valid non-negative number or null");
    }
  }
  return {
    loginEnabled: typeof body.loginEnabled === "boolean" ? bool(body, "loginEnabled") : true,
    consultationEnabled: typeof body.consultationEnabled === "boolean" ? bool(body, "consultationEnabled") : true,
    cbrKeyRateOverride,
    depositTaxFreeLimitOverride
  };
}

export function parseSiteSettingsUpdate(value: unknown): SiteSettingsUpdateRequest {
  const body = record(value, "settings");
  exactKeys(body, ["advertising", "aiAccess", "analytics", "features", "revision", "seo"], "settings");
  if (typeof body.revision !== "string" || !/^[1-9][0-9]*$/.test(body.revision)) {
    invalid('Field "revision" must be a positive integer encoded as a string.');
  }
  return {
    advertising: advertising(body.advertising),
    aiAccess: aiAccess(body.aiAccess),
    analytics: analytics(body.analytics),
    features: features(body.features),
    revision: body.revision,
    seo: seo(body.seo)
  };
}
