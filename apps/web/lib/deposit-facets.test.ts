import { describe, expect, it } from "vitest";
import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import type { ProductEditorValues, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import {
  buildDepositFacets,
  countDepositFacets,
  countDepositProducts,
  filterDepositFacets,
  matchesFacetSelection,
  selectedDepositFacets,
  type FacetSelection
} from "./deposit-facets";
import type { DepositFilters } from "./catalog";

const selection: FacetSelection = { ids: [], banks: [], opening: "", minRate: 0, maxRate: 100 };
function fixture() {
  const row: ProductRateRow = {
    id: "daily",
    rateKind: "base",
    termMode: "exact",
    termFromDays: 90,
    termToDays: null,
    amountFrom: 10000,
    amountTo: null,
    ratePercent: 10,
    includeCapitalization: false,
    capitalizationFrequency: "monthly",
    calculationDays: 90,
    manualReturn: null,
    customTitle: "",
    titles: {},
    descriptions: {},
    conditions: [],
    accrualRules: {
      balance: "daily",
      dayCount: "365",
      openingMonth: "partial",
      start: "opening",
      capitalizationTiming: "anniversary"
    },
    interestPayment: { frequency: "daily", frequencyDescription: "" }
  };
  const second: ProductRateRow = {
    ...row,
    id: "minimum",
    rateKind: "premium",
    ratePercent: 15,
    includeCapitalization: true,
    sectionTitle: "Просто заголовок, не условие",
    accrualRules: { ...row.accrualRules!, balance: "minimum_monthly" },
    interestPayment: { frequency: "calendar_monthly", frequencyDescription: "" },
    conditions: [{ id: "a", title: "  Покупки  по карте. ", description: "От 20 000 рублей" }]
  };
  const operation = { enabled: false, text: "", hasConditions: false, conditions: "" };
  const values: ProductEditorValues = {
    schemaVersion: 1,
    bankPublicId: "bank",
    name: "Счёт",
    productType: "savings_account",
    openingChannel: "any",
    minAmountOnline: 10000,
    minAmountBranch: 300000,
    currencyCode: "RUB",
    residentOnly: false,
    rates: [row, second],
    operations: { replenishment: operation, withdrawal: operation, renewal: operation },
    earlyClosure: { kind: "keep", rate: null, rateInput: "", descriptions: {} },
    conditions: {
      enabled: false,
      items: [{ id: "ignored", title: "Неактивное условие", description: "" }]
    },
    interestPayment: {
      frequency: "monthly",
      frequencyDescription: "",
      destination: "separate_account",
      destinationDescription: ""
    },
    actionLinks: []
  };
  return values.rates.map(
    (r) =>
      ({
        publicId: "offer",
        bank: { slug: "bank" },
        product: { productType: "savings_account" },
        offer: {
          editorValues: values,
          variantKey: r.id,
          variantRateKind: r.rateKind,
          matchedRate: String(r.ratePercent),
          minAmount: "10000",
          openingChannels: ["online", "branch"],
          primaryVariant: r.id === "daily",
          capitalizationAvailable: r.includeCapitalization,
          replenishmentAvailable: true,
          partialWithdrawalAvailable: false,
          autoRenewalAvailable: false,
          earlyTerminationRule: "preferential",
          conditions: []
        }
      }) as PublicDepositOfferListItem
  );
}

describe("automatic catalog facets", () => {
  it("keeps ordinary and conditional fixed deposits available to a new client without adding unrelated special statuses", () => {
    const kinds = [
      "base",
      "conditional",
      "custom",
      "new_customer",
      "salary",
      "premium",
      "pensioner"
    ] as const;
    const items = kinds.map((kind) => {
      const item = structuredClone(fixture()[0]!);
      item.publicId = kind;
      item.product.productType = "deposit";
      const values = item.offer.editorValues!;
      values.productType = "deposit";
      values.rates[0]!.rateKind = kind;
      values.rates[0]!.rateFixed = true;
      item.offer.variantRateKind = kind;
      return item;
    });
    const catalog = buildDepositFacets(items, 500000);
    const products = (ids: string[]) =>
      filterDepositFacets(items, catalog, { ...selection, ids }).map((item) => item.publicId);
    expect(products(["rate:fixed", "client:new_customer"])).toEqual([
      "base",
      "conditional",
      "custom",
      "new_customer"
    ]);
    expect(products(["rate:fixed", "client:salary"])).toEqual([
      "base",
      "conditional",
      "custom",
      "salary"
    ]);
    expect(products(["client:premium", "client:pensioner"])).toEqual([
      "base",
      "conditional",
      "custom",
      "premium",
      "pensioner"
    ]);
    expect(products(["client:base"])).toEqual(["base", "conditional", "custom"]);
    expect(products(["client:unknown"])).toEqual([]);
    expect(products(["client:new_customer", "management:capitalization"])).toEqual([]);
    expect(
      filterDepositFacets(items, catalog, {
        ...selection,
        ids: ["client:new_customer"],
        minRate: 11
      })
    ).toEqual([]);
    expect(
      filterDepositFacets(items, catalog, {
        ...selection,
        ids: ["client:new_customer"],
        opening: "branch",
        banks: ["missing"]
      })
    ).toEqual([]);
  });

  it("does not confuse a guaranteed changing schedule with one constant rate", () => {
    const item = fixture()[0]!;
    const values = item.offer.editorValues!;
    values.productType = "deposit";
    const row = values.rates[0]!;
    row.rateFixed = true;
    row.durationMode = "periods";
    row.periods = [
      {
        id: "intro",
        unit: "days",
        duration: 30,
        ratePercent: 10,
        countStartMonth: false,
        bankCanChange: false
      },
      {
        id: "following",
        unit: "remainder",
        duration: null,
        ratePercent: 8,
        countStartMonth: false,
        bankCanChange: false
      }
    ];
    const facets = () => buildDepositFacets([item], 500000).entries[0]!.facets;
    expect(facets()).not.toContain("rate:fixed");
    row.periods[1]!.ratePercent = 10;
    expect(facets()).toContain("rate:fixed");
    row.periods[1]!.rateSource = "row";
    row.periods[1]!.sourceRowId = "minimum";
    values.rates[1]!.ratePercent = 10;
    values.rates[1]!.rateFixed = true;
    expect(facets()).toContain("rate:fixed");
    values.rates[1]!.rateFixed = false;
    expect(facets()).not.toContain("rate:fixed");
    row.periods[1]!.sourceRowId = row.id;
    expect(facets()).not.toContain("rate:fixed");
    row.durationMode = "cbr";
    expect(facets()).not.toContain("rate:fixed");
    row.durationMode = "custom";
    expect(facets()).not.toContain("rate:fixed");
  });

  it("reads the saved row category consistently with cards, including old audience labels", () => {
    const item = fixture()[0]!;
    const row = item.offer.editorValues!.rates[0]!;
    row.tableVersion = 1;
    row.variantName = "Новым клиентам";
    item.offer.variantRateKind = "base";
    const catalog = buildDepositFacets([item], 500000);
    expect(catalog.entries[0]!.facets).toContain("client:new_customer");
    expect(catalog.entries[0]!.facets).not.toContain("client:base");
    expect(filterDepositFacets([item], catalog, { ...selection, ids: ["client:salary"] })).toEqual(
      []
    );
  });

  it("assigns row properties to one category and does not turn headings or disabled conditions into requirements", () => {
    const catalog = buildDepositFacets(fixture(), 500000);
    expect(new Set(catalog.options.map((o) => o.id)).size).toBe(catalog.options.length);
    const daily = catalog.entries[0]!;
    expect(daily.facets).toContain("balance:daily");
    expect(daily.facets).not.toContain("balance:minimum_monthly");
    expect(daily.facets).not.toContain("management:capitalization");
    expect(catalog.entries[1]!.facets).toContain("payment:calendar_monthly");
    expect(catalog.options.filter((o) => o.group === "condition").map((o) => o.id)).toEqual([
      "condition:покупки по карте"
    ]);
    expect(catalog.entries.every((entry) => entry.facets.includes("access:nonResident"))).toBe(
      true
    );
  });
  it("discovers new conditions and merges differences in case, spacing, ё and final punctuation", () => {
    const items = fixture();
    items[0]!.offer.editorValues!.rates[0]!.conditions = [
      { id: "b", title: "ПОКУПКИ ПО КАРТЕ", description: "От 10000" }
    ];
    const catalog = buildDepositFacets(items, 500000);
    expect(catalog.options.filter((o) => o.group === "condition")).toHaveLength(1);
    expect(countDepositFacets(catalog, selection).get("condition:покупки по карте")).toBe(2);
  });
  it("requires conditions on the same variant, allows alternatives within a group and intersects groups", () => {
    const catalog = buildDepositFacets(fixture(), 500000);
    const match = (ids: string[]) =>
      catalog.entries.filter((entry) => matchesFacetSelection(entry, { ...selection, ids }));
    expect(match(["balance:daily", "payment:calendar_monthly"])).toHaveLength(0);
    expect(match(["balance:daily", "balance:minimum_monthly"])).toHaveLength(2);
    expect(match(["management:capitalization", "management:replenishment"])).toHaveLength(1);
    expect(match(["client:base", "client:premium"])).toHaveLength(2);
    expect(match(["condition:больше нет в каталоге"])).toHaveLength(0);
    expect(match(["unknown:invalid"])).toHaveLength(0);
  });
  it("counts alternatives without locking the user into the selected option", () => {
    const catalog = buildDepositFacets(fixture(), 500000);
    const counts = countDepositFacets(catalog, { ...selection, ids: ["balance:daily"] });
    expect(counts.get("balance:minimum_monthly")).toBe(1);
    expect(counts.get("management:capitalization")).toBe(0);
    expect(counts.get("payment:calendar_monthly")).toBe(0);
  });
  it("applies bank, channel minimum and rate bounds to both previews and results", () => {
    const items = fixture();
    const catalog = buildDepositFacets(items, 20000);
    expect(catalog.entries.every((entry) => entry.channels.join() === "online")).toBe(true);
    expect(filterDepositFacets(items, catalog, { ...selection, opening: "branch" })).toHaveLength(
      0
    );
    expect(
      filterDepositFacets(items, catalog, { ...selection, banks: ["another-bank"] })
    ).toHaveLength(0);
    const chosen = filterDepositFacets(items, catalog, { ...selection, minRate: 12 });
    expect(chosen).toHaveLength(1);
    expect(chosen[0]!.offer.variantKey).toBe("minimum");
    expect(chosen[0]!.offer.primaryVariant).toBe(true);
    const full = buildDepositFacets(items, 500000);
    expect(
      filterDepositFacets(items, full, { ...selection, opening: "branch" })[0]!.offer.minAmount
    ).toBe("300000");
  });
  it("counts products once even when several rate variants match, with the same intersection rules", () => {
    const items = fixture();
    const another = structuredClone(items[0]!);
    another.publicId = "another-offer";
    another.bank.slug = "another-bank";
    const catalog = buildDepositFacets([...items, another], 500000);
    expect(catalog.entries).toHaveLength(3);
    expect(countDepositProducts(catalog, selection)).toBe(2);
    expect(countDepositProducts(catalog, { ...selection, banks: ["bank"] })).toBe(1);
    expect(countDepositProducts(catalog, { ...selection, minRate: 12 })).toBe(1);
    expect(
      countDepositProducts(catalog, {
        ...selection,
        ids: ["balance:daily", "payment:calendar_monthly"]
      })
    ).toBe(0);
    expect(
      countDepositProducts(catalog, {
        ...selection,
        ids: ["payment:monthly", "payment:calendar_monthly"]
      })
    ).toBe(1);
  });
  it("keeps existing URL filters including monthly schedules and deduplicates selections", () => {
    const filters = {
      premium: true,
      nonResident: true,
      replenishment: true,
      interestPaymentFrequency: "monthly"
    } as DepositFilters;
    expect(selectedDepositFacets(filters, ["client:premium"])).toEqual([
      "client:premium",
      "management:replenishment",
      "access:nonResident",
      "payment:monthly",
      "payment:calendar_monthly"
    ]);
  });
  it("uses explicit legacy properties without inventing unknown residency or rate guarantees", () => {
    const legacy = fixture()[0]!;
    delete legacy.offer.editorValues;
    legacy.offer.residentOnly = false;
    legacy.offer.interestPaymentFrequency = "at_maturity";
    const catalog = buildDepositFacets([legacy], 500000);
    expect(catalog.entries[0]!.facets).toContain("access:nonResident");
    expect(catalog.entries[0]!.facets).toContain("payment:at_maturity");
    expect(catalog.entries[0]!.facets).not.toContain("rate:fixed");
  });
});
