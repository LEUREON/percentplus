import { getPublicSiteSettings } from "../../../../../lib/site-settings";
import {
  fetchPublicCatalog,
  publicCatalogError,
  publicDataHeaders
} from "../../../../../lib/public-catalog";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ publicId: string }> }
) {
  const settings = await getPublicSiteSettings();
  if (!settings.aiAccess.publicApiEnabled)
    return Response.json({ detail: "Public API is disabled." }, { status: 404 });
  const { publicId } = await params;
  try {
    const data = await fetchPublicCatalog(`/deposits/${encodeURIComponent(publicId)}`);
    return Response.json(
      {
        canonical: `${settings.seo.siteUrl.replace(/\/$/, "")}/deposits/${encodeURIComponent(publicId)}`,
        data,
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
    status: 204,
    headers: { "access-control-allow-methods": "GET, OPTIONS", "access-control-allow-origin": "*" }
  });
}
