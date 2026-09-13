import { getPublicSiteSettings, publicApiBaseUrl } from "../../../../lib/site-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getPublicSiteSettings();
  if (!settings.aiAccess.publicApiEnabled)
    return Response.json({ detail: "Public API is disabled." }, { status: 404 });
  const response = await fetch(`${publicApiBaseUrl()}/banks?limit=100`, { cache: "no-store" });
  if (!response.ok)
    return Response.json({ detail: "Catalog is temporarily unavailable." }, { status: 503 });
  const catalog = (await response.json()) as unknown;
  return Response.json(
    {
      canonical: `${settings.seo.siteUrl.replace(/\/$/, "")}/banks`,
      data: catalog,
      generatedAt: new Date().toISOString()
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
