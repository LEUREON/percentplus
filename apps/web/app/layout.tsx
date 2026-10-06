import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CookiePreferencesProvider } from "./components/cookie-preferences";
import { SiteSettingsProvider } from "./components/site-settings-provider";
import { getPublicSiteSettings } from "../lib/site-settings";

import "./globals.css";
import "./bank-ui-foundations.css";
import "./bank-ui-components.css";
import "./bank-ui-adapter.css";
import "./bank-ui-deposit-finder.css";
import "./deposit-catalog.css";
import "./deposit-finder-advanced.css";
import "./account.css";
import "./legal.css";
import "./brand.css";
import "./deposit-polish.css";
import "flag-icons/css/flag-icons.min.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await getPublicSiteSettings();
  const image =
    seo.defaultOgImageUrl.length > 0
      ? new URL(seo.defaultOgImageUrl, `${seo.siteUrl}/`).toString()
      : undefined;
  return {
    description: seo.defaultDescription,
    metadataBase: new URL(seo.siteUrl),
    openGraph: {
      description: seo.defaultDescription,
      ...(image === undefined ? {} : { images: [{ url: image }] }),
      siteName: seo.siteName,
      title: seo.siteName,
      type: "website"
    },
    robots: { follow: seo.indexSite, index: seo.indexSite },
    title: { default: seo.siteName, template: seo.titleTemplate },
    verification: {
      ...(seo.googleSiteVerification.length === 0 ? {} : { google: seo.googleSiteVerification }),
      ...(seo.yandexSiteVerification.length === 0 ? {} : { yandex: seo.yandexSiteVerification })
    }
  };
}

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const settings = await getPublicSiteSettings();
  const siteUrl = settings.seo.siteUrl.replace(/\/$/, "");
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@id": `${siteUrl}/#organization`,
        "@type": "Organization",
        alternateName: ["ПроцентПлюс", "ProcentPlus", "procentplus.ru"],
        contactPoint: {
          "@type": "ContactPoint",
          availableLanguage: ["Russian"],
          contactType: "customer support",
          email: "info@procentplus.ru"
        },
        logo: {
          "@type": "ImageObject",
          height: "50",
          url: `${siteUrl}/brand-logo.svg`,
          width: "180"
        },
        name: settings.seo.siteName,
        url: siteUrl
      },
      {
        "@id": `${siteUrl}/#website`,
        "@type": "WebSite",
        alternateName: ["ПроцентПлюс", "ProcentPlus", "procentplus.ru"],
        description: settings.aiAccess.summary,
        hasPart: [
          {
            "@id": `${siteUrl}/deposits#webpage`,
            "@type": "WebPage",
            description: "Сравнение и подбор выгодных банковских вкладов с максимальными процентными ставками",
            name: "Вклады",
            url: `${siteUrl}/deposits`
          },
          {
            "@id": `${siteUrl}/rates#webpage`,
            "@type": "WebPage",
            description: "Официальные курсы валют ЦБ РФ, доллар, евро, юань и ключевая ставка Банка России",
            name: "Валюты",
            url: `${siteUrl}/rates`
          },
          {
            "@id": `${siteUrl}/banks#webpage`,
            "@type": "WebPage",
            description: "Каталог проверенных банков России, условия продуктов, надежность и отзывы клиентов",
            name: "Банки",
            url: `${siteUrl}/banks`
          }
        ],
        inLanguage: "ru-RU",
        name: settings.seo.siteName,
        potentialAction: {
          "@type": "SearchAction",
          "query-input": "required name=search_term_string",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${siteUrl}/deposits?q={search_term_string}`
          }
        },
        publisher: { "@id": `${siteUrl}/#organization` },
        url: siteUrl
      },
      {
        "@id": `${siteUrl}/#navigation`,
        "@type": "SiteNavigationElement",
        name: ["Вклады", "Валюты", "Банки"],
        url: [
          `${siteUrl}/deposits`,
          `${siteUrl}/rates`,
          `${siteUrl}/banks`
        ]
      },
      {
        "@id": `${siteUrl}/#sitelinks`,
        "@type": "ItemList",
        itemListElement: [
          {
            "@type": "SiteNavigationElement",
            description: "Каталог и калькулятор банковских вкладов России, сравнение ставок и условий",
            name: "Вклады",
            position: 1,
            url: `${siteUrl}/deposits`
          },
          {
            "@type": "SiteNavigationElement",
            description: "Актуальные курсы валют Банка России, курсы доллара, евро, юаня и ключевая ставка",
            name: "Валюты",
            position: 2,
            url: `${siteUrl}/rates`
          },
          {
            "@type": "SiteNavigationElement",
            description: "Каталог надежных банков России, официальные рейтинги и отзывы клиентов",
            name: "Банки",
            position: 3,
            url: `${siteUrl}/banks`
          }
        ],
        name: "Главные разделы сайта"
      }
    ]
  };
  return (
    <html data-scroll-behavior="smooth" lang="ru">
      <head>
        {settings.analytics.googleAnalyticsId?.startsWith("GTM-") ? (
          <script
            dangerouslySetInnerHTML={{
              __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${settings.analytics.googleAnalyticsId}');`
            }}
          />
        ) : settings.analytics.googleAnalyticsId?.startsWith("G-") ? (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${settings.analytics.googleAnalyticsId}`}></script>
            <script
              dangerouslySetInnerHTML={{
                __html: `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  gtag('js', new Date());
                  gtag('config', '${settings.analytics.googleAnalyticsId}');
                `
              }}
            />
          </>
        ) : null}
      </head>
      <body className="app-shell ui-theme" data-brand="retail">
        {settings.analytics.googleAnalyticsId?.startsWith("GTM-") ? (
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${settings.analytics.googleAnalyticsId}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        ) : null}
        <script
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structuredData).replace(/</g, "\\u003c")
          }}
          type="application/ld+json"
        />
        <SiteSettingsProvider settings={settings}>
          <CookiePreferencesProvider>
            {children}
            {settings.analytics.yandexMetrikaId ? (
            <>
              <script
                dangerouslySetInnerHTML={{
                  __html: `
                    (function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
                    m[i].l=1*new Date();
                    for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
                    k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})
                    (window, document, "script", "https://mc.yandex.ru/metrika/tag.js", "ym");

                    ym(${settings.analytics.yandexMetrikaId}, "init", {
                         clickmap:true,
                         trackLinks:true,
                         accurateTrackBounce:true,
                         webvisor:true
                    });
                  `
                }}
              />
              <noscript>
                <div>
                  <img
                    src={`https://mc.yandex.ru/watch/${settings.analytics.yandexMetrikaId}`}
                    style={{ position: "absolute", left: "-9999px" }}
                    alt=""
                  />
                </div>
              </noscript>
            </>
          ) : null}
          </CookiePreferencesProvider>
        </SiteSettingsProvider>
      </body>
    </html>
  );
}
