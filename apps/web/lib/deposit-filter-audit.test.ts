import { describe, expect, it } from "vitest";
import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import { DepositFilterIndex } from "./deposit-filter-index";
import { DEPOSIT_FILTER_CHOICES, setFilterChoiceMode } from "./deposit-filter-choices";
import {
  matchesFacetSelection,
  type DepositFacetCatalog,
  type FacetSelection
} from "./deposit-facets";
import { readDepositAmount, depositBankSlugs } from "./deposit-filter-input";
import { sortDepositVariants } from "./deposit-variants";
import type { DepositFilters } from "./catalog";

const empty: FacetSelection = { ids: [], banks: [], opening: "", minRate: 0, maxRate: 100 };
const catalog: DepositFacetCatalog = {
  options: [],
  entries: Array.from({ length: 120 }, (_, i) => ({
    key: String(i),
    productId: String(Math.floor(i / 4)),
    bank: `bank-${Math.floor(i / 4) % 3}`,
    rate: 5 + (i % 16),
    channels: i % 2 ? ["online"] : ["online", "branch"],
    facets: [
      `client:${["base", "new_customer", "salary", "premium", "pensioner"][i % 5]}`,
      `payment:${["monthly", "calendar_monthly", "at_maturity", "daily", "quarterly", "annually", "upfront", "custom"][i % 8]}`,
      `balance:${["principal", "daily", "minimum_monthly"][i % 3]}`,
      `closure:${["preferential", "demand_rate", "custom"][i % 3]}`,
      i % 3 ? "rate:fixed" : "rate:variable",
      ...(i % 2 ? ["management:replenishment"] : []),
      ...(i % 3 ? ["management:partialWithdrawal"] : []),
      ...(i % 5 ? ["management:capitalization"] : []),
      ...(i % 7 ? ["management:autoRenewal"] : []),
      ...(i % 4 ? ["access:nonResident"] : [])
    ]
  }))
};

// Independent truth table: do not use the production clause compiler as the oracle.
function expected(selection: FacetSelection, products: boolean): number {
  const matches = catalog.entries.filter((entry) => {
    if (selection.banks.length && !selection.banks.includes(entry.bank)) return false;
    const channel = selection.opening === "mobile" ? "online" : selection.opening;
    if (channel && !entry.channels.includes(channel)) return false;
    if (entry.rate < selection.minRate || entry.rate > selection.maxRate) return false;
    if (selection.ids.some((id) => id.startsWith("not:") && entry.facets.includes(id.slice(4))))
      return false;
    const positive = selection.ids.filter((id) => !id.startsWith("not:"));
    if (
      positive.some(
        (id) => /^(management|access|condition):/.test(id) && !entry.facets.includes(id)
      )
    )
      return false;
    for (const group of ["payment", "balance", "client", "rate", "closure"]) {
      const values = positive.filter((id) => id.startsWith(group + ":"));
      if (
        values.length &&
        !(group === "client" && entry.facets.includes("client:base")) &&
        !values.some((id) => entry.facets.includes(id))
      )
        return false;
    }
    return true;
  });
  return products ? new Set(matches.map((entry) => entry.productId)).size : matches.length;
}

describe("filter combination audit", () => {
  it("agrees with independent truth tables on 15,504 combinations in both result views", () => {
    const selections: string[][] = [[]];
    for (let a = 0; a < DEPOSIT_FILTER_CHOICES.length; a++)
      for (const mode of ["yes", "no"] as const) {
        const first = setFilterChoiceMode(DEPOSIT_FILTER_CHOICES[a]!, [], mode);
        selections.push(first);
        for (let b = a + 1; b < DEPOSIT_FILTER_CHOICES.length; b++)
          for (const second of ["yes", "no"] as const)
            selections.push(setFilterChoiceMode(DEPOSIT_FILTER_CHOICES[b]!, first, second));
      }
    const contexts: Partial<FacetSelection>[] = [
      {},
      { banks: ["bank-0"] },
      { banks: ["bank-0", "bank-1"] },
      { opening: "online" },
      { opening: "branch" },
      { minRate: 10, maxRate: 15 },
      { banks: ["bank-2"], opening: "branch", minRate: 10, maxRate: 20 },
      { opening: "mobile", minRate: 7, maxRate: 9 }
    ];
    let checked = 0;
    for (const view of ["rates", "products"] as const) {
      const index = new DepositFilterIndex(catalog, view);
      for (const ids of selections)
        for (const context of contexts) {
          const selection = { ...empty, ...context, ids };
          expect(index.count(selection), JSON.stringify({ view, selection })).toBe(
            expected(selection, view === "products")
          );
          checked++;
        }
    }
    expect(checked).toBe(15504);
  });
  it("previews choices, banks and recovery counts using the same independently verified results", () => {
    for (const view of ["rates", "products"] as const) {
      const index = new DepositFilterIndex(catalog, view);
      for (const ids of [
        [],
        ["client:new_customer", "rate:fixed"],
        ["not:payment:monthly", "not:payment:calendar_monthly"],
        ["management:replenishment", "not:management:replenishment"]
      ]) {
        const selection = { ...empty, ids, banks: ["bank-0"] };
        const result = index.insights(selection);
        expect(result.count).toBe(expected(selection, view === "products"));
        for (const choice of DEPOSIT_FILTER_CHOICES)
          for (const mode of ["yes", "no", "any"] as const)
            expect(result.choiceCounts[choice.id]![mode]).toBe(
              expected(
                { ...selection, ids: setFilterChoiceMode(choice, ids, mode) },
                view === "products"
              )
            );
        for (const bank of ["bank-0", "bank-1", "bank-2"])
          expect(result.bankCounts[bank] ?? 0).toBe(
            expected({ ...selection, banks: [bank] }, view === "products")
          );
        for (const recovery of result.recoveries)
          expect(recovery.count).toBe(expected(recovery.selection, view === "products"));
      }
    }
  });
  it("fails closed for unknown structured exclusions as well as inclusions", () => {
    for (const id of [
      "management:missing",
      "not:management:missing",
      "not:payment:unknown",
      "not:rate:missing",
      "client:missing",
      "not:client:missing"
    ])
      for (const view of ["rates", "products"] as const) {
        const selection = { ...empty, ids: [id] };
        expect(new DepositFilterIndex(catalog, view).count(selection)).toBe(0);
        expect(catalog.entries.some((entry) => matchesFacetSelection(entry, selection))).toBe(
          false
        );
      }
  });
  it("treats invalid, empty, zero and excessive amounts explicitly without inventing a default", () => {
    for (const value of ["", "0", "0.00", "bad", "-10", "Infinity", "1e6", "100000001", "500.001"])
      expect(readDepositAmount(value)).toBeNull();
    expect(readDepositAmount("500 000,50")).toBe(500000.5);
    expect(readDepositAmount("0.01")).toBe(0.01);
    expect(readDepositAmount("100000000")).toBe(100000000);
  });
  it("accepts repeated and comma-separated bank links without duplicates", () => {
    expect(depositBankSlugs(["gpb,vtb", "alfa", " gpb ", ",vtb,"])).toEqual(["gpb", "vtb", "alfa"]);
  });
  it("re-sorts after a channel changes the applicable minimum and does not mutate the input", () => {
    const items = [
      { publicId: "a", offer: { variantKey: "a", minAmount: "300000" } },
      { publicId: "b", offer: { variantKey: "b", minAmount: "200000" } }
    ] as PublicDepositOfferListItem[];
    const result = sortDepositVariants(items, { sort: "amount_asc" } as DepositFilters);
    expect(result.map((item) => item.publicId)).toEqual(["b", "a"]);
    expect(items.map((item) => item.publicId)).toEqual(["a", "b"]);
    expect(result.every((item) => item.offer.primaryVariant)).toBe(true);
  });
  it("counts bank slugs that happen to share JavaScript object prototype names", () => {
    const special = {
      ...catalog,
      entries: catalog.entries
        .slice(0, 2)
        .map((entry, i) => ({ ...entry, bank: i ? "__proto__" : "constructor" }))
    };
    const counts = new DepositFilterIndex(special, "rates").insights(empty).bankCounts;
    expect(counts.constructor).toBe(1);
    expect(counts.__proto__).toBe(1);
  });
});
