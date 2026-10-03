import type {
  SiteAdvertisingSettings,
  SiteAiAccessSettings,
  SiteAnalyticsSettings,
  SiteSeoSettings
} from "@bank-scanner/contracts/site-settings";

export const defaultSiteSeoSettings: SiteSeoSettings = {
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
  siteUrl: "http://127.0.0.1:3000",
  titleTemplate: "%s — Процент Плюс",
  yandexSiteVerification: ""
};

export const defaultSiteAiAccessSettings: SiteAiAccessSettings = {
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

export const defaultSiteAdvertisingSettings: SiteAdvertisingSettings = {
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

export const defaultSiteAnalyticsSettings: SiteAnalyticsSettings = {
  customPixelUrl: "",
  enabled: false,
  googleAnalyticsId: "",
  maskIp: true,
  yandexMetrikaId: ""
};

import type { SiteFeaturesSettings } from "@bank-scanner/contracts/site-settings";
export const defaultSiteFeaturesSettings: SiteFeaturesSettings = {
  loginEnabled: true,
  consultationEnabled: true,
  cbrKeyRateOverride: null,
  depositTaxFreeLimitOverride: null
};
