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
import { ConfiguredAdSlot } from "../components/configured-ad-slot";
import { pageMetadata } from "../../lib/site-settings";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("rates");
}

export default function RatesPage() {
  return (
    <>
      <SiteHeader />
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
