import type { NextRequest } from "next/server";
import { getPublicSiteSettings } from "../../../../lib/site-settings";
import {
  fetchPublicCatalog,
  publicCatalogError,
  publicCatalogQuery,
  publicDataHeaders
} from "../../../../lib/public-catalog";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const settings = await getPublicSiteSettings();
  if (!settings.aiAccess.publicApiEnabled)
    return Response.json({ detail: "Public API is disabled." }, { status: 404 });
  try {
    const query = publicCatalogQuery(request.nextUrl.searchParams, ["cursor", "limit", "query"]);
    const catalog = await fetchPublicCatalog("/banks?" + query);
    return Response.json(
      {
        canonical: `${settings.seo.siteUrl.replace(/\/$/, "")}/banks`,
        data: catalog,
        generatedAt: new Date().toISOString()
      },
      { headers: publicDataHeaders }
    );
  } catch (error) {
    return publicCatalogError(error);
  }
}

export function OPTIONS() {
  return new Response(null, {
    headers: { "access-control-allow-methods": "GET, OPTIONS", "access-control-allow-origin": "*" },
    status: 204
  });
}
