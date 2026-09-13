import type { SiteAdPlacementId } from "@bank-scanner/contracts/site-settings";
import { getPublicSiteSettings } from "../../lib/site-settings";
import { hasAdContent } from "../../lib/ad-placement";
import { ConsentedAdSlot } from "./consented-ad-slot";

export async function ConfiguredAdSlot({ placementId }: { placementId: SiteAdPlacementId }) {
  const settings = await getPublicSiteSettings();
  const placement = settings.advertising.placements[placementId];
  if (!settings.advertising.enabled || !placement.enabled || !hasAdContent(placement)) return null;
  return (
    <ConsentedAdSlot placement={placement} disclosureLabel={settings.advertising.disclosureLabel} />
  );
}
