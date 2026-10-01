import { describe, expect, it } from "vitest";
import { productModalPath } from "./product-editor.js";
describe("public product modal links", () => {
  it("opens product information over the catalog instead of a standalone page", () => {
    expect(productModalPath("offer-id")).toBe("/deposits?modal=offer-id#banks");
  });
  it("preserves the exact rate row, amount, term and currency when sharing", () => {
    const url = new URL(
      productModalPath("offer-id", {
        variantId: "premium",
        amount: 500000,
        termDays: 365,
        currency: "RUB",
        bankSlug: "absolut"
      }),
      "https://example.com"
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      modal: "offer-id",
      variant: "premium",
      amount: "500000",
      termDays: "365",
      currency: "RUB",
      bank: "absolut"
    });
  });
  it("does not include invalid calculation values", () => {
    expect(productModalPath("offer-id", { amount: NaN, termDays: -1 })).toBe(
      "/deposits?modal=offer-id#banks"
    );
  });
});
