import { PUBLIC_DATA_GUIDE } from "../../../../lib/public-data-guide";
import { getPublicSiteSettings } from "../../../../lib/site-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getPublicSiteSettings();
  if (!settings.aiAccess.publicApiEnabled)
    return Response.json({ detail: "Public API is disabled." }, { status: 404 });
  const base = settings.seo.siteUrl.replace(/\/$/, "");
  return Response.json(
    {
      description: settings.aiAccess.summary,
      dataGuide: PUBLIC_DATA_GUIDE.trim(),
      endpoints: {
        deposits: `${base}/api/open/deposits`,
        depositDetails: `${base}/api/open/deposits/{publicId}`,
        banks: `${base}/api/open/banks`,
        ...(settings.aiAccess.llmsTxtEnabled
          ? { llms: `${base}/llms.txt`, fullCatalog: `${base}/llms-full.txt` }
          : {})
      },
      name: settings.seo.siteName,
      pages: Object.values(settings.seo.pages)
        .filter((page) => !page.noIndex)
        .map((page) => ({
          description: page.description,
          title: page.title,
          url: new URL(page.path, `${base}/`).toString()
        })),
      schema: `${base}/api/open/openapi.json`,
      updatedAt: settings.updatedAt
    },
    { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } }
  );
}

export function OPTIONS() {
  return new Response(null, {
    headers: { "access-control-allow-methods": "GET, OPTIONS", "access-control-allow-origin": "*" },
    status: 204
  });
}
