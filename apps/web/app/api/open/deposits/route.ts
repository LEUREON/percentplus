import type { NextRequest } from "next/server";

import { getPublicSiteSettings, publicApiBaseUrl } from "../../../../lib/site-settings";

export const dynamic = "force-dynamic";

const allowedQuery = new Set(["amount", "bank", "currency", "rateFrom", "sort", "termDays"]);

export async function GET(request: NextRequest) {
  const settings = await getPublicSiteSettings();
  if (!settings.aiAccess.publicApiEnabled)
    return Response.json({ detail: "Public API is disabled." }, { status: 404 });
  const query = new URLSearchParams({ currency: "RUB", limit: "100", sort: "rate_desc" });
  for (const [key, value] of request.nextUrl.searchParams) {
    if (allowedQuery.has(key)) query.set(key, value.slice(0, 200));
  }
  const response = await fetch(`${publicApiBaseUrl()}/deposits?${query}`, { cache: "no-store" });
  if (!response.ok)
    return Response.json({ detail: "Catalog is temporarily unavailable." }, { status: 503 });
  const catalog = (await response.json()) as unknown;
  return Response.json(
    {
      canonical: `${settings.seo.siteUrl.replace(/\/$/, "")}/deposits`,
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
