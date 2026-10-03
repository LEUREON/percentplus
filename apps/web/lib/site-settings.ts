import { cache } from "react";
import type { Metadata } from "next";
import type {
  PublicSiteSettings,
  SiteAdvertisingSettings,
  SiteAiAccessSettings,
  SiteAnalyticsSettings,
  SiteSeoPageKey,
  SiteSeoSettings
} from "@bank-scanner/contracts/site-settings";

const apiBaseUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000/api/v1";

const fallbackSeo: SiteSeoSettings = {
  defaultDescription:
    "Сравнивайте вклады и банки России, проверяйте условия и актуальные курсы валют.",
  defaultOgImageUrl: "",
  googleSiteVerification: "",
  indexSite: true,
  pages: {
    banks: {
      description: "Каталог банков России: продукты, рейтинги и отзывы клиентов.",
      keywords: ["банки России", "рейтинг банков", "отзывы о банках"],
      noIndex: false,
      path: "/banks",
      title: "Банки России и отзывы"
    },
    consultation: {
      description: "Помощь в подборе финансовых продуктов и разборе условий.",
      keywords: ["финансовая консультация", "подбор вклада"],
      noIndex: false,
      path: "/consultation",
      title: "Финансовая консультация"
    },
    deposits: {
      description: "Сравнение вкладов банков России по ставке, сроку, сумме и условиям.",
      keywords: ["вклады", "вклады банков", "процентные ставки"],
      noIndex: false,
      path: "/deposits",
      title: "Вклады банков России"
    },
    rates: {
      description: "Официальные курсы валют и ключевые денежные показатели.",
      keywords: ["курсы валют", "курс рубля", "ключевая ставка"],
      noIndex: false,
      path: "/rates",
      title: "Курсы валют и ставки"
    }
  },
  siteName: "Процент Плюс",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000",
  titleTemplate: "%s — Процент Плюс",
  yandexSiteVerification: ""
};

const fallbackAiAccess: SiteAiAccessSettings = {
  allowAnthropicAi: true,
  allowChatGptUser: true,
  allowClaudeBot: true,
  allowClaudeWeb: true,
  allowGoogleExtended: true,
  allowGptBot: true,
  allowOaiAdsBot: true,
  allowOaiSearchBot: true,
  allowOtherBots: true,
  allowPerplexityBot: true,
  llmsTxtEnabled: true,
  publicApiEnabled: true,
  summary:
    "Процент Плюс — независимый агрегатор вкладов, банковских условий, рейтингов и курсов валют."
};

const fallbackAdvertising: SiteAdvertisingSettings = {
  disclosureLabel: "Реклама",
  enabled: false,
  placements: {
    bank_profile: {
      description: "",
      embedCode: "",
      enabled: false,
      id: "bank_profile",
      imageUrl: "",
      label: "Реклама",
      renderMode: "native",
      targetUrl: "",
      title: ""
    },
    catalog_inline: {
      description: "",
      embedCode: "",
      enabled: false,
      id: "catalog_inline",
      imageUrl: "",
      label: "Реклама",
      renderMode: "native",
      targetUrl: "",
      title: ""
    },
    catalog_top: {
      description: "",
      embedCode: "",
      enabled: false,
      id: "catalog_top",
      imageUrl: "",
      label: "Реклама",
      renderMode: "native",
      targetUrl: "",
      title: ""
    },
    rates: {
      description: "",
      embedCode: "",
      enabled: false,
      id: "rates",
      imageUrl: "",
      label: "Реклама",
      renderMode: "native",
      targetUrl: "",
      title: ""
    }
  }
};

const fallbackAnalytics: SiteAnalyticsSettings = {
  customPixelUrl: "",
  enabled: false,
  googleAnalyticsId: "",
  maskIp: true,
  yandexMetrikaId: ""
};

const fallbackFeaturesSettings = {
  loginEnabled: true,
  consultationEnabled: true,
  cbrKeyRateOverride: null,
  depositTaxFreeLimitOverride: null
};

export const fallbackSiteSettings: PublicSiteSettings = {
  advertising: fallbackAdvertising,
  aiAccess: fallbackAiAccess,
  analytics: fallbackAnalytics,
  features: fallbackFeaturesSettings,
  seo: fallbackSeo,
  updatedAt: new Date(0).toISOString()
};

export const getPublicSiteSettings = cache(async (): Promise<PublicSiteSettings> => {
  try {
    const response = await fetch(`${apiBaseUrl}/site-settings/public`, { cache: "no-store" });
    if (!response.ok) return fallbackSiteSettings;
    return (await response.json()) as PublicSiteSettings;
  } catch {
    return fallbackSiteSettings;
  }
});

function absoluteAsset(siteUrl: string, value: string): string | undefined {
  if (value.length === 0) return undefined;
  try {
    return new URL(value, `${siteUrl}/`).toString();
  } catch {
    return undefined;
  }
}

export async function pageMetadata(pageKey: SiteSeoPageKey): Promise<Metadata> {
  const { seo } = await getPublicSiteSettings();
  const page = seo.pages[pageKey];
  const canonical = new URL(page.path, `${seo.siteUrl}/`).toString();
  const image = absoluteAsset(seo.siteUrl, seo.defaultOgImageUrl);
  return {
    alternates: { canonical },
    description: page.description,
    keywords: page.keywords,
    openGraph: {
      description: page.description,
      ...(image === undefined ? {} : { images: [{ url: image }] }),
      siteName: seo.siteName,
      title: page.title,
      type: "website",
      url: canonical
    },
    robots: {
      follow: seo.indexSite && !page.noIndex,
      index: seo.indexSite && !page.noIndex
    },
    title: page.title
  };
}

export function publicApiBaseUrl(): string {
  return apiBaseUrl;
}
