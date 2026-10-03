export type SiteSeoPageKey = "banks" | "consultation" | "deposits" | "rates";

export interface SitePageSeoSettings {
  description: string;
  keywords: string[];
  noIndex: boolean;
  path: string;
  title: string;
}

export interface SiteSeoSettings {
  defaultDescription: string;
  defaultOgImageUrl: string;
  googleSiteVerification: string;
  indexSite: boolean;
  pages: Record<SiteSeoPageKey, SitePageSeoSettings>;
  siteName: string;
  siteUrl: string;
  titleTemplate: string;
  yandexSiteVerification: string;
}

export interface SiteAiAccessSettings {
  allowAnthropicAi: boolean;
  allowChatGptUser: boolean;
  allowClaudeBot: boolean;
  allowClaudeWeb: boolean;
  allowGoogleExtended: boolean;
  allowGptBot: boolean;
  allowOaiAdsBot: boolean;
  allowOaiSearchBot: boolean;
  allowOtherBots: boolean;
  allowPerplexityBot: boolean;
  llmsTxtEnabled: boolean;
  publicApiEnabled: boolean;
  summary: string;
}

export type SiteAdPlacementId = "bank_profile" | "catalog_inline" | "catalog_top" | "rates";

export interface SiteAdPlacement {
  description: string;
  embedCode: string;
  enabled: boolean;
  id: SiteAdPlacementId;
  imageUrl: string;
  label: string;
  renderMode: "embed" | "native";
  targetUrl: string;
  title: string;
}

export interface SiteAdvertisingSettings {
  disclosureLabel: string;
  enabled: boolean;
  placements: Record<SiteAdPlacementId, SiteAdPlacement>;
}

export interface SiteAnalyticsSettings {
  enabled: boolean;
  googleAnalyticsId: string;
  maskIp: boolean;
  customPixelUrl: string;
  yandexMetrikaId: string;
}

export interface SiteFeaturesSettings {
  loginEnabled: boolean;
  consultationEnabled: boolean;
  cbrKeyRateOverride?: number | null;
  depositTaxFreeLimitOverride?: number | null;
}

export interface SiteSettings {
  advertising: SiteAdvertisingSettings;
  aiAccess: SiteAiAccessSettings;
  analytics: SiteAnalyticsSettings;
  features: SiteFeaturesSettings;
  publicId: string;
  revision: string;
  seo: SiteSeoSettings;
  updatedAt: string;
}

export type PublicSiteSettings = Omit<SiteSettings, "publicId" | "revision">;

export interface SiteSettingsUpdateRequest {
  advertising: SiteAdvertisingSettings;
  aiAccess: SiteAiAccessSettings;
  analytics: SiteAnalyticsSettings;
  features: SiteFeaturesSettings;
  revision: string;
  seo: SiteSeoSettings;
}
