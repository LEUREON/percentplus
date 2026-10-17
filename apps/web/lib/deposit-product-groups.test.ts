import { describe, it, expect } from "vitest";
import { groupDepositProducts, paginationWindow } from "./deposit-product-groups";
import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import { selectionUrl } from "./deposit-filter-navigation";
import { depositResultView, depositResultCountLabel } from "./deposit-result-view";
describe("large catalog presentation and navigation", () => {
  it("starts with all rates and groups products only when explicitly requested", () => {
    expect(depositResultView()).toBe("rates");
    expect(depositResultView("rates")).toBe("rates");
    expect(depositResultView("unknown")).toBe("rates");
    expect(depositResultView("products")).toBe("products");
    expect([1, 3, 7, 11, 21, 175].map((count) => depositResultCountLabel(count, "rates"))).toEqual([
      "предложение",
      "предложения",
      "предложений",
      "предложений",
      "предложение",
      "предложений"
    ]);
    expect(depositResultCountLabel(7, "products")).toBe("продуктов");
  });
  it("shows one product using the first matching variant in the requested sort without losing other variants", () => {
    const items = [
      { publicId: "a", offer: { variantKey: "a1" } },
      { publicId: "b", offer: { variantKey: "b1" } },
      { publicId: "a", offer: { variantKey: "a2" } }
    ] as PublicDepositOfferListItem[];
    const groups = groupDepositProducts(items);
    expect(groups.map((group) => group.best.offer.variantKey)).toEqual(["a1", "b1"]);
    expect(groups[0]?.variants.map((item) => item.offer.variantKey)).toEqual(["a1", "a2"]);
  });
  it("bounds pagination chrome for thousands of products", () => {
    expect(paginationWindow(25, 1000)).toEqual([1, "gap", 23, 24, 25, 26, 27, "gap", 1000]);
    expect(paginationWindow(1, 3)).toEqual([1, 2, 3]);
  });
  it("does not reopen a previously closed product dialog when filtering", () => {
    const url = new URL(
      selectionUrl(
        "amount=500000&modal=offer&deposit=offer&variant=rate&calcAmount=600000&calcTermDays=90&calcRateBand=base&view=rates",
        { ids: ["rate:fixed"], banks: [], opening: "", minRate: 0, maxRate: 100 }
      ),
      "https://example.test"
    );
    expect([...url.searchParams.keys()]).toEqual(["amount", "view", "filter"]);
  });
});
