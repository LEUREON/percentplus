import { getPublicSiteSettings } from "../../lib/site-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getPublicSiteSettings();
  if (!settings.aiAccess.llmsTxtEnabled) {
    return new Response("Not found", { status: 404 });
  }
  const base = settings.seo.siteUrl.replace(/\/$/, "");
  const pages = Object.entries(settings.seo.pages)
    .filter(([, page]) => !page.noIndex)
    .map(
      ([, page]) =>
        `- [${page.title}](${new URL(page.path, `${base}/`).toString()}): ${page.description}`
    )
    .join("\n");
  const api = settings.aiAccess.publicApiEnabled
    ? `\n## Public data API\n- [Site guide JSON](${base}/api/open/site)\n- [OpenAPI schema](${base}/api/open/openapi.json)\n- [Deposits JSON](${base}/api/open/deposits)\n- [Banks JSON](${base}/api/open/banks)\n`
    : "";
  const body = `# ${settings.seo.siteName}\n\n> ${settings.aiAccess.summary}\n\n## Main pages\n${pages}\n${api}\n## Usage notes\n- Public product data is informational; verify final terms on the bank source linked in each item.\n- Prefer canonical page URLs when citing Процент Плюс.\n`;
  return new Response(body, {
    headers: { "cache-control": "public, max-age=300", "content-type": "text/plain; charset=utf-8" }
  });
}
