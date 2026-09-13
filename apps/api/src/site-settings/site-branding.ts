import type { SiteSeoSettings } from "@bank-scanner/contracts/site-settings";

// Compatibility for existing installations. Historical migrations and technical
// identifiers stay intact; a normal CRM save persists the current display values.
export function currentBrandText(value: string): string {
  return value.replace(/Bank Scanner/gi, "Процент Плюс");
}

export function currentBrandSeo(seo: SiteSeoSettings): SiteSeoSettings {
  return {
    ...seo,
    siteName: currentBrandText(seo.siteName),
    titleTemplate: currentBrandText(seo.titleTemplate),
    defaultDescription: currentBrandText(seo.defaultDescription),
    pages: Object.fromEntries(Object.entries(seo.pages).map(([key, page]) => [key, {
      ...page,
      title: currentBrandText(page.title),
      description: currentBrandText(page.description),
      keywords: page.keywords.map(currentBrandText)
    }])) as SiteSeoSettings["pages"]
  };
}
