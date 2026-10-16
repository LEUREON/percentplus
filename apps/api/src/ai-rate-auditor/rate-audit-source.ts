import {
  productActionUrl,
  visibleProductActionLinks,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";

/** Resolve at read/run time so a changed product button never leaves a stale copied URL. */
export function resolveRateAuditSource(
  values: ProductEditorValues | undefined,
  override: string | null | undefined,
  publishedUrl: string | null | undefined
) {
  const valid = (raw?: string | null) => (raw?.trim() ? productActionUrl(raw) : null);
  const manual = valid(override);
  const links = values?.actionLinks ?? [];
  const button =
    visibleProductActionLinks(links, "card")[0] ?? visibleProductActionLinks(links, "details")[0];
  const buttonUrl = valid(button?.url);
  const published = valid(publishedUrl);
  return {
    sourceUrl: manual ?? buttonUrl ?? published ?? "",
    sourceUrlOverride: manual ?? "",
    automaticSourceUrl: buttonUrl ?? published ?? "",
    sourceUrlOrigin: manual ? "manual" : buttonUrl ? "button" : published ? "published" : "none"
  } as const;
}
