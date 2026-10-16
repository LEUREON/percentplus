import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchCompletePublicCatalog,
  publicCatalogError,
  publicCatalogQuery
} from "./public-catalog";
vi.mock("./site-settings", () => ({ publicApiBaseUrl: () => "https://api.example/api/v1" }));
afterEach(() => vi.unstubAllGlobals());
describe("public catalog export", () => {
  it("keeps currencies unfiltered by default and preserves filters, cursors and duplicate validation", () => {
    const input = new URLSearchParams(
      "cursor=next%2Bpage&limit=25&currency=CNY&termDays=90,180&withoutSubscription=true&sort=income_desc&amount=500000&amount=600000"
    );
    const query = publicCatalogQuery(input);
    query.sort();
    input.sort();
    expect(query.toString()).toBe(input.toString());
    expect(publicCatalogQuery(new URLSearchParams()).has("currency")).toBe(false);
  });
  it("exports later pages and all currencies without silently truncating results", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          items: [{ currency: "RUB" }],
          pageInfo: { hasNextPage: true, nextCursor: "next+page" }
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          items: [{ currency: "CNY" }],
          pageInfo: { hasNextPage: false, nextCursor: null }
        })
      );
    vi.stubGlobal("fetch", fetcher);
    expect(await fetchCompletePublicCatalog("/deposits")).toEqual([
      { currency: "RUB" },
      { currency: "CNY" }
    ]);
    expect(fetcher.mock.calls[1]?.[0]).toBe(
      "https://api.example/api/v1/deposits?limit=100&cursor=next%2Bpage"
    );
  });
  it("fails the entire export on missing/repeating cursors or an upstream failure", async () => {
    for (const nextCursor of [null, "repeat"]) {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockImplementation(() =>
            Promise.resolve(
              Response.json({ items: [{}], pageInfo: { hasNextPage: true, nextCursor } })
            )
          )
      );
      await expect(fetchCompletePublicCatalog("/deposits")).rejects.toThrow();
    }
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    await expect(fetchCompletePublicCatalog("/deposits")).rejects.toThrow();
    expect(publicCatalogError(new Error("offline")).status).toBe(503);
  });
});
