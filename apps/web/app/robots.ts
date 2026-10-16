import type { MetadataRoute } from "next";

import { getPublicSiteSettings } from "../lib/site-settings";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const settings = await getPublicSiteSettings();
  const base = settings.seo.siteUrl.replace(/\/$/, "");
  const rule = (userAgent: string, allow: boolean) => ({
    ...(allow
      ? { allow: "/", disallow: ["/account", "/auth", "/favorites", "/api/auth/", "/api/crm/"] }
      : { disallow: "/" }),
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
      rule("OAI-AdsBot", settings.aiAccess.allowOaiAdsBot),
      rule("Google-Extended", settings.aiAccess.allowGoogleExtended),
      rule("ClaudeBot", settings.aiAccess.allowClaudeBot),
      rule("Claude-Web", settings.aiAccess.allowClaudeWeb),
      rule("anthropic-ai", settings.aiAccess.allowAnthropicAi),
      rule("PerplexityBot", settings.aiAccess.allowPerplexityBot)
    ],
    sitemap: `${base}/sitemap.xml`
  };
}
