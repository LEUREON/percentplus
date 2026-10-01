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
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@id": `${settings.seo.siteUrl}/#organization`,
        "@type": "Organization",
        name: settings.seo.siteName,
        url: settings.seo.siteUrl
      },
      {
        "@id": `${settings.seo.siteUrl}/#website`,
        "@type": "WebSite",
        description: settings.aiAccess.summary,
        inLanguage: "ru-RU",
        name: settings.seo.siteName,
        publisher: { "@id": `${settings.seo.siteUrl}/#organization` },
        url: settings.seo.siteUrl
      }
    ]
  };
  return (
    <html data-scroll-behavior="smooth" lang="ru">
      <body className="app-shell ui-theme" data-brand="retail">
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
