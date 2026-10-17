import { describe, expect, it } from "vitest";
import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import type { ProductEditorValues, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import type { DepositFilters } from "./catalog";
import { depositCardKey, expandDepositVariants, productModalTarget } from "./deposit-variants";

const filters: DepositFilters = {
  amount: "500000",
  autoRenewal: false,
  bankSlugs: [],
  capitalization: false,
  currency: "RUB",
  earlyTerminationRule: "",
  interestPaymentFrequency: "",
  openingChannel: "",
  partialWithdrawal: false,
  productType: "",
  rateFrom: "",
  rateTo: "",
  nonResident: false,
  replenishment: false,
  sort: "rate_desc",
  termDays: "",
  termFromDays: "",
  termToDays: ""
};
it("filters the matching variant's basis instead of the common product setting", () => {
  const item = fixture();
  const v = item.offer.editorValues!;
  const rules = {
    balance: "minimum_monthly" as const,
    dayCount: "365" as const,
    start: "opening" as const,
    openingMonth: "partial" as const,
    capitalizationTiming: "anniversary" as const
  };
  v.accrualRules = rules;
  v.rates[0]!.accrualRules = { ...rules, balance: "daily" };
  const daily = expandDepositVariants([item], { ...filters, accrualBalance: "daily" });
  expect(daily.map((x) => x.offer.variantKey)).toEqual([v.rates[0]!.id]);
  expect(
    expandDepositVariants([item], { ...filters, accrualBalance: "minimum_monthly" }).every(
      (x) => x.offer.variantKey !== v.rates[0]!.id
    )
  ).toBe(true);
  expect(expandDepositVariants([item], filters)).toHaveLength(v.rates.length);
});
it("filters payment frequency on the same variant and preserves the legacy schedule", () => {
  const item = fixture();
  const v = item.offer.editorValues!;
  v.interestPayment.frequency = "monthly";
  v.rates[0]!.interestPayment = { frequency: "daily", frequencyDescription: "Ежедневная выплата" };
  const daily = expandDepositVariants([item], { ...filters, interestPaymentFrequency: "daily" });
  expect(daily.map((x) => x.offer.variantKey)).toEqual([v.rates[0]!.id]);
  expect(daily[0]?.offer.interestPaymentFrequency).toBe("daily");
  expect(
    expandDepositVariants([item], { ...filters, interestPaymentFrequency: "monthly" })
  ).toHaveLength(v.rates.length - 1);
});
it.each(["at_maturity", "monthly"] as const)(
  "keeps principal accrual independent of %s payment in catalog filters",
  (frequency) => {
    const item = fixture();
    const row = item.offer.editorValues!.rates[0]!;
    row.accrualRules = {
      balance: "principal",
      dayCount: "365",
      start: "opening",
      openingMonth: "partial",
      capitalizationTiming: "anniversary"
    };
    row.interestPayment = { frequency, frequencyDescription: "" };
    const selected = expandDepositVariants([item], {
      ...filters,
      accrualBalance: "principal",
      interestPaymentFrequency: frequency
    });
    expect(selected).toHaveLength(1);
    expect(selected[0]?.offer.variantKey).toBe(row.id);
    expect(selected[0]?.offer.interestPaymentFrequency).toBe(frequency);
    expect(selected[0]?.offer.terms?.balanceBasis).toBe("standard");
    expect(
      expandDepositVariants([item], {
        ...filters,
        accrualBalance: "principal",
        interestPaymentFrequency: frequency === "monthly" ? "at_maturity" : "monthly"
      })
    ).toEqual([]);
  }
);
it("includes calendar-month payment in monthly filters and supports its exact filter", () => {
  const item = fixture();
  const v = item.offer.editorValues!;
  v.interestPayment.frequency = "monthly";
  const row = v.rates[0]!;
  row.interestPayment = { frequency: "calendar_monthly", frequencyDescription: "" };
  const exact = expandDepositVariants([item], {
    ...filters,
    interestPaymentFrequency: "calendar_monthly"
  });
  expect(exact).toHaveLength(1);
  expect(exact[0]?.offer.variantKey).toBe(row.id);
  expect(exact[0]?.offer.interestPaymentFrequency).toBe("calendar_monthly");
  expect(
    expandDepositVariants([item], { ...filters, interestPaymentFrequency: "monthly" })
  ).toHaveLength(v.rates.length);
});
function fixture(): PublicDepositOfferListItem {
  const rates: ProductRateRow[] = [90, 180, 365].flatMap((days, i) =>
    [
      { kind: "base" as const, name: "Базовая", percent: 12 - i },
      // Older saved rows had salary names but a base enum.
      { kind: "base" as const, name: "ЗП клиентам", percent: 13 + i }
    ].map(({ kind, name, percent }, j) => ({
      id: `${days}-${j}`,
      tableVersion: 1 as const,
      variantName: name,
      rateKind: kind,
      termMode: "exact" as const,
      termFromDays: days,
      termToDays: null,
      amountFrom: 10000,
      amountTo: null,
      amountEnabled: true,
      openingChannel: "any" as const,
      rateMode: "single" as const,
      ratePercent: percent,
      includeCapitalization: false,
      capitalizationFrequency: "monthly" as const,
      calculationDays: null,
      manualReturn: null,
      customTitle: "",
      titles: {},
      descriptions: {}
    }))
  );
  rates.push({ ...rates[5]!, id: "premium", variantName: "Особая программа", rateKind: "premium" });
  const operation = { enabled: false, text: "", hasConditions: false, conditions: "" };
  const values: ProductEditorValues = {
    schemaVersion: 1,
    bankPublicId: "bank",
    name: "Демо",
    productType: "deposit",
    openingChannel: "any",
    minAmountOnline: 10000,
    minAmountBranch: 300000,
    rates,
    operations: { replenishment: operation, withdrawal: operation, renewal: operation },
    earlyClosure: { kind: "recalculate", rate: 0.01, rateInput: "0,01", descriptions: {} },
    conditions: { enabled: false, items: [] },
    currencyCode: "RUB",
    actionLinks: [],
    interestPayment: {
      frequency: "at_maturity",
      destination: "separate_account",
      frequencyDescription: "",
      destinationDescription: ""
    }
  };
  return {
    publicId: "canonical-offer-id",
    bank: { name: "Абсолют", slug: "absolut" },
    product: { name: "Демо", productType: "deposit" },
    offer: {
      editorValues: values,
      minAmount: "10000",
      matchedRate: "15",
      matchedTermDays: 365,
      capitalizationAvailable: false,
      includeCapitalizationInRate: false,
      interestPaymentFrequency: "at_maturity",
      capitalizationInterval: null,
      rates: rates.map((r) => ({
        conditionGroup: r.id,
        rateKind: r.rateKind,
        nominalRate: String(r.ratePercent),
        effectiveRate: null,
        termFromDays: r.termFromDays!,
        termToDays: r.termFromDays!,
        amountFrom: "10000",
        amountTo: null
      }))
    }
  } as PublicDepositOfferListItem;
}

describe("rate-specific catalog cards", () => {
  it("shows every term and audience, without changing canonical offer identities", () => {
    const cards = expandDepositVariants([fixture()], filters);
    expect(cards).toHaveLength(7);
    expect(new Set(cards.map(depositCardKey)).size).toBe(7);
    expect(new Set(cards.map((c) => c.publicId))).toEqual(new Set(["canonical-offer-id"]));
    expect(cards.filter((c) => c.offer.primaryVariant)).toHaveLength(1);
    expect(
      cards
        .filter((c) => c.offer.variantRateKind === "base")
        .map((c) => [c.offer.matchedTermDays, c.offer.matchedRate])
    ).toEqual([
      [90, "12"],
      [180, "11"],
      [365, "10"]
    ]);
    expect(
      Number(cards.find((c) => c.offer.variantKey === "90-1")!.offer.effectiveRate)
    ).toBeCloseTo((13 * 90) / 365, 2);
  });
  it("filters actual row categories, including legacy salary labels and edited Premium names", () => {
    expect(
      expandDepositVariants([fixture()], { ...filters, premium: true }).map(
        (c) => c.offer.variantKey
      )
    ).toEqual(["premium"]);
    const salary = expandDepositVariants([fixture()], { ...filters, salary: true });
    expect(salary).toHaveLength(3);
    expect(salary.every((c) => !c.offer.premium)).toBe(true);
    expect(
      expandDepositVariants([fixture()], { ...filters, premium: true, salary: true })
    ).toHaveLength(4);
    expect(expandDepositVariants([fixture()], { ...filters, pension: true })).toHaveLength(0);
  });
  it("keeps server-matched rows and their exact days when the month filter is approximate", () => {
    const item = fixture();
    item.offer.editorRateIds = ["90-0", "90-1"];
    item.offer.rates = item.offer.rates.filter((r) => r.termFromDays === 90);
    const cards = expandDepositVariants([item], { ...filters, termDays: "91" });
    expect(cards).toHaveLength(2);
    expect(cards.every((c) => c.offer.matchedTermDays === 90)).toBe(true);
    expect(
      expandDepositVariants([item], { ...filters, termDays: "91", premium: true })
    ).toHaveLength(0);
  });
  it("does not bypass opening amounts for Premium and respects online versus branch", () => {
    const f = { ...filters, premium: true };
    expect(expandDepositVariants([fixture()], { ...f, amount: "9999" })).toHaveLength(0);
    expect(
      expandDepositVariants([fixture()], { ...f, amount: "20000", openingChannel: "branch" })
    ).toHaveLength(0);
    expect(
      expandDepositVariants([fixture()], { ...f, amount: "20000", openingChannel: "online" })
    ).toHaveLength(1);
  });
  it("checks capitalization on individual rows and sorts by each row's income", () => {
    const item = fixture();
    item.offer.editorValues!.rates[0]!.includeCapitalization = true;
    expect(
      expandDepositVariants([item], { ...filters, capitalization: true }).map(
        (c) => c.offer.variantKey
      )
    ).toEqual(["90-0"]);
    const cards = expandDepositVariants([fixture()], { ...filters, sort: "income_desc" });
    expect(cards.slice(0, 3).map((c) => c.offer.matchedTermDays)).toEqual([365, 365, 365]);
    const ascending = expandDepositVariants([fixture()], { ...filters, sort: "rate_asc" });
    expect(ascending[0]!.offer.matchedRate).toBe("10");
  });
  it("uses the selected calculation horizon for savings accounts", () => {
    const item = fixture();
    item.product.productType = "savings_account";
    item.offer.editorValues!.productType = "savings_account";
    item.offer.editorValues!.rates.forEach((row) => {
      row.calculationDays = 180;
    });
    const cards = expandDepositVariants([item], { ...filters, termDays: "91" });
    expect(cards.every((card) => card.offer.editorTermDays === 91)).toBe(true);
    expect(
      Number(cards.find((card) => card.offer.variantKey === "90-0")!.offer.effectiveRate)
    ).toBeCloseTo((12 * 91) / 365, 2);
  });
  it("opens shared variants even when catalog filters would exclude them", () => {
    const item = fixture();
    const target = productModalTarget(item, { variantId: "premium", termDays: 365 });
    expect(target?.offer.editorRateIds).toEqual(["premium"]);
    expect(target?.offer.editorTermDays).toBe(365);
    expect(productModalTarget(item, { variantId: "deleted-row" })).toBeNull();
    expect(productModalTarget(item, {})?.offer.primaryVariant).toBe(true);
  });
  it("expands legacy bands with unique keys instead of losing lower-rate bands", () => {
    const item = fixture();
    delete item.offer.editorValues;
    item.offer.rates = item.offer.rates
      .slice(0, 2)
      .map((r, i) => ({ ...r, rateKind: i ? "premium" : "base" }));
    expect(expandDepositVariants([item], filters)).toHaveLength(2);
    const premium = expandDepositVariants([item], { ...filters, premium: true });
    expect(premium).toHaveLength(1);
    expect(premium[0]!.offer.premium).toBe(true);
  });
});
