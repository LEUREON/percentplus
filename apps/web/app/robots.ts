import type { MetadataRoute } from "next";

import { getPublicSiteSettings } from "../lib/site-settings";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const settings = await getPublicSiteSettings();
  const base = settings.seo.siteUrl.replace(/\/$/, "");
  const rule = (userAgent: string, allow: boolean) => ({
    ...(allow ? { allow: "/" } : { disallow: "/" }),
    userAgent
  });

  if (!settings.seo.indexSite) {
    return { rules: [{ disallow: "/", userAgent: "*" }] };
  }

  return {
    rules: [
      rule("*", settings.aiAccess.allowOtherBots),
      rule("OAI-SearchBot", settings.aiAccess.allowOaiSearchBot),
      rule("ChatGPT-User", settings.aiAccess.allowChatGptUser),
      rule("GPTBot", settings.aiAccess.allowGptBot),
      rule("OAI-AdsBot", settings.aiAccess.allowOaiAdsBot)
    ],
    sitemap: `${base}/sitemap.xml`
  };
}
