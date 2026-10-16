import { describe, expect, it } from "vitest";
import type {
  PublicDepositOfferDetails,
  PublicDepositOfferListItem,
  PublicRateBand
} from "@bank-scanner/contracts/catalog";
import type { ProductEditorValues, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { CatalogService } from "./catalog.service.js";
import { publicAccrualDefaults } from "@bank-scanner/contracts/product-editor-public";
const condition = {
  id: "rule",
  title: "Новые деньги",
  description: "Внести новые деньги",
  buttonLabel: "Подробнее",
  buttonUrl: "https://bank.example/rules"
};
const rate = (id: string, conditional = false): ProductRateRow => ({
  id,
  tableVersion: 1,
  variantName: conditional ? "При выполнении условий" : "Базовая",
  rateKind: conditional ? "conditional" : "base",
  ratePercent: conditional ? 15 : 10,
  durationMode: "all",
  termMode: "exact",
  termFromDays: 91,
  termToDays: null,
  amountFrom: 10000,
  amountTo: null,
  openingChannel: "any",
  includeCapitalization: false,
  capitalizationFrequency: "monthly",
  calculationDays: null,
  manualReturn: null,
  customTitle: "",
  titles: {},
  descriptions: {},
  conditions: conditional ? [condition] : []
});
const operation = { enabled: false, text: "", hasConditions: false, conditions: "" };
const values: ProductEditorValues = {
  schemaVersion: 1,
  bankPublicId: "bank",
  name: "Демо",
  productType: "deposit",
  currencyCode: "RUB",
  openingChannel: "any",
  minAmountOnline: 10000,
  minAmountBranch: 10000,
  interestPayment: {
    frequency: "at_maturity",
    destination: "separate_account",
    frequencyDescription: "",
    destinationDescription: ""
  },
  actionLinks: [],
  operations: { replenishment: operation, withdrawal: operation, renewal: operation },
  earlyClosure: { kind: "recalculate", rate: 0.01, rateInput: "0,01", descriptions: {} },
  conditions: { enabled: false, items: [] },
  rates: [rate("base"), rate("bonus", true)]
};
const bands: PublicRateBand[] = values.rates.map((r) => ({
  conditionGroup: r.id,
  rateKind: r.rateKind,
  nominalRate: String(r.ratePercent),
  effectiveRate: null,
  termFromDays: 91,
  termToDays: 91,
  amountFrom: "10000",
  amountTo: null
}));
const row = {
  extraConditions: { editorValues: values },
  productType: "deposit",
  bankName: "Банк",
  bankSlug: "bank",
  sourceCheckedAt: new Date("2026-10-09T00:00:00Z"),
  sourceUrl: "https://bank.example",
  validFrom: new Date("2026-10-01T00:00:00Z"),
  interestPaymentFrequency: "at_maturity",
  currencyCode: "RUB",
  minAmount: "10000",
  maxAmount: null,
  minTermDays: 91,
  maxTermDays: 91,
  offerPublicId: "offer",
  productName: "Демо"
};
// Exercise the same pure serialization used by the catalog and details endpoints, without a database.
const service = new CatalogService({} as never) as unknown as {
  toListItem(row: object, bands: PublicRateBand[]): PublicDepositOfferListItem;
  toDetails(row: object, bands: PublicRateBand[]): PublicDepositOfferDetails;
};
describe("published rate conditions in public API", () => {
  it("exports each variant's rules and the selected variant's balance basis", () => {
    const edited = structuredClone(values);
    edited.productType = "savings_account";
    edited.accrualRules = { ...publicAccrualDefaults, balance: "minimum_monthly" };
    edited.rates[0]!.accrualRules = publicAccrualDefaults;
    edited.rates[0]!.interestPayment = { frequency: "daily", frequencyDescription: "Каждый день" };
    const data = {
      ...row,
      productType: "savings_account",
      extraConditions: { editorValues: edited }
    };
    const daily = service.toListItem(data, bands);
    expect(daily.offer.terms?.balanceBasis).toBe("daily");
    expect(daily.offer.interestPaymentFrequency).toBe("daily");
    expect(daily.offer.rates[0]?.interestPayment).toEqual(edited.rates[0]!.interestPayment);
    expect(daily.offer.rates.map((r) => r.accrualRules?.balance)).toEqual([
      "daily",
      "minimum_monthly"
    ]);
    const minimum = service.toDetails(data, [...bands].reverse());
    expect(minimum.offer.terms?.balanceBasis).toBe("minimum_monthly");
    expect(minimum.offer.interestPaymentFrequency).toBe("at_maturity");
    expect(minimum.offer.rateBands[0]?.accrualRules?.balance).toBe("minimum_monthly");
    expect(minimum.offer.editorValues?.rates.map((r) => r.accrualRules)).toEqual(
      edited.rates.map((r) => r.accrualRules)
    );
  });
  it("keeps each condition on its own band and returns only the selected row conditions", () => {
    const base = service.toListItem(row, bands);
    expect(base.offer.conditions).toEqual([]);
    expect(base.offer.conditionTitle).toBeNull();
    expect(base.offer.matchedRateId).toBe("base");
    expect(base.offer.rates[1]?.conditions?.[0]).toMatchObject(condition);
    const bonus = service.toDetails(row, [...bands].reverse());
    expect(bonus.offer.conditions[0]).toMatchObject(condition);
    expect(bonus.offer.details.conditions).toEqual(bonus.offer.conditions);
    expect(bonus.offer.rateBands[1]?.conditions).toEqual([]);
    expect(Number(bonus.offer.termReturnPercent)).toBeCloseTo((15 * 91) / 365, 4);
    expect(bonus.offer.matchedRate).toBe("15");
  });
  it("exposes section headings without treating them as conditions", () => {
    const edited = structuredClone(values);
    edited.rates[0]!.sectionTitle = "Для всех клиентов";
    const data = service.toListItem({ ...row, extraConditions: { editorValues: edited } }, bands);
    expect(data.offer.editorValues?.rates[0]?.sectionTitle).toBe("Для всех клиентов");
    expect(data.offer.rates.map((r) => r.sectionTitle)).toEqual([
      "Для всех клиентов",
      "Для всех клиентов"
    ]);
    expect(data.offer.rates[0]?.conditions).toEqual([]);
  });
  it("preserves explicit conditions on base rates and does not infer them for empty rows", () => {
    const edited = structuredClone(values);
    edited.rates[0]!.conditions = [condition];
    edited.rates[1]!.conditions = [];
    const data = service.toListItem({ ...row, extraConditions: { editorValues: edited } }, bands);
    expect(data.offer.conditions[0]?.description).toBe(condition.description);
    expect(data.offer.rates[1]?.conditions).toEqual([]);
  });
});
