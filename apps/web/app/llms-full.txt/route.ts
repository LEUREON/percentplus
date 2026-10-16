import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import { fetchCompletePublicCatalog } from "../../lib/public-catalog";
import { PUBLIC_DATA_GUIDE } from "../../lib/public-data-guide";
import { getPublicSiteSettings } from "../../lib/site-settings";
export const dynamic = "force-dynamic";
export async function GET() {
  const settings = await getPublicSiteSettings();
  if (!settings.aiAccess.llmsTxtEnabled || !settings.aiAccess.publicApiEnabled)
    return new Response("Not found", { status: 404 });
  try {
    const items = await fetchCompletePublicCatalog<PublicDepositOfferListItem>("/deposits");
    const base = settings.seo.siteUrl.replace(/\/$/, "");
    const body = [
      `# ${settings.seo.siteName}: published deposits and savings accounts`,
      `> ${settings.aiAccess.summary}`,
      `Generated at: ${new Date().toISOString()}. Published products: ${items.length}.`,
      "## Data interpretation",
      PUBLIC_DATA_GUIDE,
      ...items.map((item) =>
        [
          `## ${item.bank.name} — ${item.product.name}`,
          `Canonical: ${base}/deposits/${encodeURIComponent(item.publicId)}`,
          "```json",
          JSON.stringify(item, null, 2),
          "```"
        ].join("\n\n")
      )
    ].join("\n\n");
    return new Response(body, {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
  } catch {
    return new Response(
      "Published catalog is temporarily unavailable. No complete export could be generated.",
      { status: 503, headers: { "cache-control": "no-store" } }
    );
  }
}
