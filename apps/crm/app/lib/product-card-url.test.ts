import { describe, expect, it } from "vitest";
import { isProductCardId, productCardUrl } from "./product-card-url";

const id = "22222222-2222-4222-8222-222222222222";

describe("CRM card URLs", () => {
  it("keeps the current origin and path while addressing the product workspace", () => {
    expect(productCardUrl("https://crm.example.test/admin/?view=all#banks", id).href)
      .toBe(`https://crm.example.test/admin/?view=all&card=${id}#products`);
  });

  it("replaces the previous card rather than accumulating IDs", () => {
    const url = productCardUrl("http://localhost:3001/?card=old&card=older#products", id);
    expect(url.searchParams.getAll("card")).toEqual([id]);
  });

  it("removes the card when returning to the list and preserves other parameters", () => {
    expect(productCardUrl(`http://localhost:3001/?view=all&card=${id}#products`, null).href)
      .toBe("http://localhost:3001/?view=all#products");
  });

  it("accepts only complete public UUIDs before constructing an API path", () => {
    expect(isProductCardId(id)).toBe(true);
    expect(isProductCardId(id.toUpperCase())).toBe(true);
    for (const invalid of ["", "new", "../banks", `${id}/publish`, `${id}?x=1`]) {
      expect(isProductCardId(invalid)).toBe(false);
    }
  });
});
