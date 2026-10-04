import type { Metadata } from "next";
import dynamic from "next/dynamic";

const RatesDashboard = dynamic(
  () => import("../components/rates-dashboard").then((mod) => mod.RatesDashboard),
  {
    ssr: true,
    loading: () => (
      <div
        style={{ height: "400px", display: "flex", alignItems: "center", justifyContent: "center" }}
      >
        Загрузка котировок...
      </div>
    )
  }
);

import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { Breadcrumbs } from "../components/breadcrumbs";
import { ConfiguredAdSlot } from "../components/configured-ad-slot";
import { getPublicSiteSettings, pageMetadata } from "../../lib/site-settings";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("rates");
}

export default async function RatesPage() {
  const settings = await getPublicSiteSettings();
  const siteUrl = settings.seo.siteUrl.replace(/\/$/, "");
  const webPageSchema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    description: "Официальные курсы иностранных валют к российскому рублю и ключевая ставка Банка России",
    name: "Курсы валют ЦБ РФ",
    url: `${siteUrl}/rates`
  };

  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(webPageSchema).replace(/</g, "\\u003c")
        }}
        type="application/ld+json"
      />
      <SiteHeader />
      <Breadcrumbs
        items={[
          { href: "/", label: "Главная" },
          { label: "Валюты" }
        ]}
        siteUrl={settings.seo.siteUrl}
      />
      <main className="catalog-page deposits-page rates-page">
        <RatesDashboard />
        <div className="catalog-container configured-ad-container">
          <ConfiguredAdSlot placementId="rates" />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
