import type { SiteAdPlacement } from "@bank-scanner/contracts/site-settings";

/** Respect CRM content, including intentional placement-preview captions. */
export function hasAdContent(placement: SiteAdPlacement): boolean {
  if (placement.renderMode === "embed") return placement.embedCode.trim().length > 0;
  return (
    placement.imageUrl.trim().length > 0 ||
    placement.description.trim().length > 0 ||
    placement.title.trim().length > 0
  );
}
