import { describe, expect, it } from "vitest";
import type { SiteAdPlacement } from "@bank-scanner/contracts/site-settings";
import { hasAdContent } from "./ad-placement";

const empty: SiteAdPlacement = {
  id: "catalog_inline",
  enabled: true,
  renderMode: "native",
  label: "Реклама",
  title: "Реклама",
  description: "",
  imageUrl: "",
  targetUrl: "",
  embedCode: ""
};

describe("hasAdContent", () => {
  it("preserves intentional CRM placement-preview captions", () => {
    expect(hasAdContent(empty)).toBe(true);
    expect(hasAdContent({ ...empty, title: "  РЕКЛАМА  " })).toBe(true);
    expect(
      hasAdContent({ ...empty, label: "Партнёрский блок", title: "Партнёрский блок" })
    ).toBe(true);
  });
  it("hides native placements without any content", () => {
    expect(hasAdContent({ ...empty, title: " " })).toBe(false);
  });
  it("preserves real native and image-only ads", () => {
    expect(hasAdContent({ ...empty, title: "Предложение партнёра" })).toBe(true);
    expect(hasAdContent({ ...empty, title: "", imageUrl: "/banner.png" })).toBe(true);
    expect(hasAdContent({ ...empty, description: "Условия предложения" })).toBe(true);
  });
  it("requires actual content for embed mode", () => {
    expect(hasAdContent({ ...empty, renderMode: "embed", embedCode: " " })).toBe(false);
    expect(
      hasAdContent({ ...empty, renderMode: "embed", embedCode: "<div>Баннер</div>" })
    ).toBe(true);
  });
});
