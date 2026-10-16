import type { MetadataRoute } from "next";
import type {
  PublicBankDirectoryItem,
  PublicDepositOfferListItem
} from "@bank-scanner/contracts/catalog";

import { fetchCompletePublicCatalog } from "../lib/public-catalog";
import { getPublicSiteSettings } from "../lib/site-settings";

export const dynamic = "force-dynamic";

function parseValidDate(dateString: string | undefined | null, fallback: Date): Date {
  if (!dateString) return fallback;
  const parsed = new Date(dateString);
  return Number.isFinite(parsed.getTime()) ? parsed : fallback;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [settingsResult, banksResult, depositsResult] = await Promise.allSettled([
    getPublicSiteSettings(),
    fetchCompletePublicCatalog<PublicBankDirectoryItem>("/banks"),
    fetchCompletePublicCatalog<PublicDepositOfferListItem>("/deposits")
  ]);

  const settings = settingsResult.status === "fulfilled" ? settingsResult.value : null;

  // If search indexing is disabled globally, return empty sitemap to prevent crawling
  if (settings && !settings.seo.indexSite) {
    return [];
  }

  const base = (settings?.seo.siteUrl ?? "https://procentplus.ru").replace(/\/$/, "");
  const updatedAt = parseValidDate(settings?.updatedAt, new Date());
  const banks = banksResult.status === "fulfilled" ? banksResult.value : [];
  const offers = depositsResult.status === "fulfilled" ? depositsResult.value : [];

  // Determine latest content change date for the homepage
  let latestDepositDate = updatedAt;
  for (const offer of offers) {
    const d = parseValidDate(offer.offer.checkedAt, updatedAt);
    if (d > latestDepositDate) latestDepositDate = d;
  }

  const entries = new Map<string, MetadataRoute.Sitemap[number]>();
  const add = (entry: MetadataRoute.Sitemap[number]) => {
    if (!entry.url || entries.has(entry.url)) return;
    entries.set(entry.url, entry);
  };

  // 1. Main hub pages from SEO settings
  if (settings?.seo.pages) {
    for (const page of Object.values(settings.seo.pages)) {
      if (page.noIndex) continue;

      const pageUrl = new URL(page.path, `${base}/`).toString();
      const priority =
        page.path === "/deposits"
          ? 1.0
          : page.path === "/rates"
            ? 0.9
            : page.path === "/banks"
              ? 0.9
              : page.path === "/consultation"
                ? 0.75
                : 0.8;

      const changeFrequency =
        page.path === "/rates"
          ? ("hourly" as const)
          : page.path === "/deposits"
            ? ("daily" as const)
            : page.path === "/banks"
              ? ("daily" as const)
              : ("weekly" as const);

      const lastModified =
        page.path === "/deposits"
          ? latestDepositDate
          : page.path === "/rates"
            ? new Date()
            : updatedAt;

      add({
        url: pageUrl,
        changeFrequency,
        lastModified,
        priority
      });
    }
  }

  // 3. Consultation intake landings (if consultation is active)
  if (
    settings?.features?.consultationEnabled !== false &&
    !settings?.seo.pages.consultation?.noIndex
  ) {
    add({
      url: `${base}/financial-consultation`,
      changeFrequency: "weekly",
      lastModified: updatedAt,
      priority: 0.7
    });
    add({
      url: `${base}/financial-selection`,
      changeFrequency: "weekly",
      lastModified: updatedAt,
      priority: 0.7
    });
  }

  // 4. All Banks directory entries
  for (const bank of banks) {
    if (!bank.slug) continue;
    const bankUrl = `${base}/banks/${encodeURIComponent(bank.slug)}`;
    const images: string[] = [];
    if (bank.logoUrl) {
      const fullLogoUrl = bank.logoUrl.startsWith("http")
        ? bank.logoUrl
        : `${base}${bank.logoUrl.startsWith("/") ? "" : "/"}${bank.logoUrl}`;
      images.push(fullLogoUrl);
    }

    add({
      url: bankUrl,
      changeFrequency: "daily",
      lastModified: updatedAt,
      priority: bank.hasActiveDeposits ? 0.85 : 0.75,
      ...(images.length > 0 ? { images } : {})
    });
  }

  // 5. All Deposit and Account product entries
  for (const offer of offers) {
    if (!offer.publicId) continue;
    const depositUrl = `${base}/deposits/${encodeURIComponent(offer.publicId)}`;
    const lastModified = parseValidDate(offer.offer.checkedAt, updatedAt);

    add({
      url: depositUrl,
      changeFrequency: "daily",
      lastModified,
      priority: 0.85
    });
  }

  // 6. Sort sitemap hierarchically: priority DESC, then url ASC
  const sitemapList = Array.from(entries.values());
  sitemapList.sort((a, b) => {
    const pDiff = (b.priority ?? 0.5) - (a.priority ?? 0.5);
    if (Math.abs(pDiff) > 0.001) return pDiff;
    return a.url.localeCompare(b.url);
  });

  return sitemapList;
}
