import type { MetadataRoute } from "next";
import type { CursorPage, PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";

import { getBanks } from "../lib/catalog";
import { getPublicSiteSettings, publicApiBaseUrl } from "../lib/site-settings";

export const dynamic = "force-dynamic";

async function deposits(): Promise<PublicDepositOfferListItem[]> {
  try {
    const response = await fetch(
      `${publicApiBaseUrl()}/deposits?currency=RUB&limit=100&sort=rate_desc`,
      { cache: "no-store" }
    );
    if (!response.ok) return [];
    return ((await response.json()) as CursorPage<PublicDepositOfferListItem>).items;
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [settings, banks, offers] = await Promise.all([
    getPublicSiteSettings(),
    getBanks(),
    deposits()
  ]);
  if (!settings.seo.indexSite) return [];
  const base = settings.seo.siteUrl.replace(/\/$/, "");
  const updatedAt = new Date(settings.updatedAt);
  const pageEntries = Object.values(settings.seo.pages)
    .filter((page) => !page.noIndex)
    .map((page) => ({
      changeFrequency: "daily" as const,
      lastModified: updatedAt,
      priority: page.path === "/deposits" ? 1 : 0.8,
      url: new URL(page.path, `${base}/`).toString()
    }));
  const bankEntries = banks.map((bank) => ({
    changeFrequency: "weekly" as const,
    lastModified: updatedAt,
    priority: 0.7,
    url: `${base}/banks/${encodeURIComponent(bank.slug)}`
  }));
  const depositEntries = offers.map((offer) => ({
    changeFrequency: "daily" as const,
    lastModified: new Date(offer.offer.checkedAt),
    priority: 0.8,
    url: `${base}/deposits/${encodeURIComponent(offer.publicId)}`
  }));
  return [...pageEntries, ...bankEntries, ...depositEntries];
}
