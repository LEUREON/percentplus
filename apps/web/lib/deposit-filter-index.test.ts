import { describe, it, expect } from "vitest";
import { DepositFilterIndex } from "./deposit-filter-index";
import {
  matchesFacetSelection,
  type DepositFacetCatalog,
  type FacetSelection,
  compactDepositFacets
} from "./deposit-facets";
const base: FacetSelection = { ids: [], banks: [], opening: "", minRate: 0, maxRate: 100 };
function largeCatalog(products = 1250, variants = 24): DepositFacetCatalog {
  const entries = Array.from({ length: products * variants }, (_, index) => {
    const product = Math.floor(index / variants),
      variant = index % variants;
    return {
      key: `${product}:${variant}`,
      productId: `product-${product}`,
      bank: `bank-${product % 160}`,
      rate: 5 + (variant % 16),
      channels: variant % 2 ? ["online"] : ["online", "branch"],
      facets: [
        variant % 2 ? "client:premium" : "client:base",
        variant % 3 ? "rate:fixed" : "rate:variable",
        variant % 4 ? "payment:monthly" : "payment:at_maturity",
        ...(product % 2 ? ["management:replenishment"] : []),
        `condition:bank-prose-${product}`
      ]
    };
  });
  return { entries, options: [] };
}
function slow(catalog: DepositFacetCatalog, selection: FacetSelection) {
  return new Set(
    catalog.entries
      .filter((entry) => matchesFacetSelection(entry, selection))
      .map((entry) => entry.key)
  );
}
describe("indexed large catalog filtering", () => {
  it("matches the reference intersection on 1250 products and 30000 rate variants, including exclusions and legacy conditions", () => {
    const catalog = largeCatalog(),
      index = new DepositFilterIndex(catalog),
      rates = new DepositFilterIndex(catalog, "rates");
    expect(index.count(base)).toBe(1250);
    expect(rates.count(base)).toBe(30000);
    let seed = 13;
    const random = (n: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed % n;
    };
    const ids = [
      "rate:fixed",
      "not:rate:fixed",
      "client:new_customer",
      "client:premium",
      "payment:monthly",
      "payment:at_maturity",
      "not:payment:monthly",
      "management:replenishment",
      "not:management:replenishment",
      "condition:bank-prose-14",
      "unknown:nope"
    ];
    for (let i = 0; i < 36; i++) {
      const selection = {
        ...base,
        ids: [ids[random(ids.length)]!, ids[random(ids.length)]!],
        banks: i % 4 === 0 ? [`bank-${random(160)}`] : [],
        opening: i % 3 ? "" : "branch",
        minRate: i % 5 ? 0 : 12,
        maxRate: i % 7 ? 100 : 14
      };
      const keys = index.keys(selection);
      expect(keys).toEqual(slow(catalog, selection));
      expect(rates.count(selection)).toBe(keys.size);
      expect(index.count(selection)).toBe(
        new Set(
          catalog.entries.filter((entry) => keys.has(entry.key)).map((entry) => entry.productId)
        ).size
      );
    }
  });
  it("counts rate cards consistently for banks, property previews and empty-result suggestions", () => {
    const index = new DepositFilterIndex(largeCatalog(20, 4), "rates");
    const insight = index.insights(base);
    expect(insight.count).toBe(80);
    expect(insight.bankCounts["bank-1"]).toBe(4);
    expect(insight.choiceCounts.replenishment?.yes).toBe(40);
    const empty = index.insights({
      ...base,
      ids: ["management:replenishment", "not:management:replenishment"]
    });
    expect(empty.count).toBe(0);
    expect(empty.recoveries).toHaveLength(2);
    for (const recovery of empty.recoveries) expect(recovery.count).toBe(40);
  });
  it("gives exact prospective counts and explicit minimal recovery without changing the original request", () => {
    const catalog = largeCatalog(20, 4),
      index = new DepositFilterIndex(catalog);
    const selection = {
      ...base,
      ids: ["management:replenishment", "not:management:replenishment"]
    };
    const before = structuredClone(selection);
    const insight = index.insights(selection);
    expect(insight.count).toBe(0);
    expect(insight.recoveries.length).toBeGreaterThan(0);
    for (const recovery of insight.recoveries)
      expect(recovery.count).toBe(index.count(recovery.selection));
    expect(selection).toEqual(before);
    expect(insight.choiceCounts.replenishment?.yes).toBe(10);
    expect(insight.choiceCounts.replenishment?.no).toBe(10);
  });
  it("compacts bank prose while preserving exact legacy filters and never joins separate rate variants", () => {
    const catalog = largeCatalog(10, 2);
    const compact = compactDepositFacets(catalog, ["condition:bank-prose-1"]);
    expect(
      compact.entries
        .flatMap((entry) => entry.facets)
        .filter((id) => id.startsWith("condition:"))
        .every((id) => id === "condition:bank-prose-1")
    ).toBe(true);
    expect(
      new DepositFilterIndex(compact).count({ ...base, ids: ["condition:bank-prose-1"] })
    ).toBe(1);
    const split: DepositFacetCatalog = {
      options: [],
      entries: [
        {
          key: "a",
          productId: "p",
          bank: "b",
          rate: 10,
          channels: ["online"],
          facets: ["rate:fixed"]
        },
        {
          key: "b",
          productId: "p",
          bank: "b",
          rate: 10,
          channels: ["online"],
          facets: ["management:replenishment"]
        }
      ]
    };
    expect(
      new DepositFilterIndex(split).count({
        ...base,
        ids: ["rate:fixed", "management:replenishment"]
      })
    ).toBe(0);
  });
  it("handles the signed 32nd bit, empty datasets and rate boundaries", () => {
    const catalog = largeCatalog(33, 1),
      index = new DepositFilterIndex(catalog);
    expect(index.count(base)).toBe(33);
    expect(index.keys(base).size).toBe(33);
    expect(new DepositFilterIndex({ options: [], entries: [] }).count(base)).toBe(0);
    expect(index.count({ ...base, minRate: 10, maxRate: 9 })).toBe(0);
  });
});
