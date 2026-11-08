import { describe, expect, it } from "vitest";
import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { depositStructuredData } from "./deposit-structured-data";
function fixture(): PublicDepositOfferListItem {
  const row = {
    id: "base",
    tableVersion: 1,
    rateKind: "base",
    variantName: "Базовая",
    titles: {},
    customTitle: "",
    ratePercent: 10,
    durationMode: "all",
    rateFixed: true,
    termMode: "exact",
    termFromDays: 91,
    termToDays: null,
    amountFrom: 10000,
    amountTo: null,
    conditions: []
  };
  const editorValues = {
    productType: "deposit",
    currencyCode: "RUB",
    openingChannel: "any",
    conditions: { enabled: false, items: [] },
    rates: [
      row,
      {
        ...row,
        id: "bonus",
        variantName: "При выполнении условий",
        rateKind: "conditional",
        ratePercent: 15,
        conditions: [{ id: "new", title: "Новые деньги", description: "Средства за 30 дней" }]
      }
    ]
  } as unknown as ProductEditorValues;
  return {
    publicId: "offer",
    bank: { name: "Банк", slug: "bank" },
    product: { name: "Демо", productType: "deposit" },
    offer: {
      editorValues,
      sourceUrl: "https://bank.example/terms",
      checkedAt: "2026-10-09T00:00:00Z",
      sourceNeedsReview: false
    }
  } as PublicDepositOfferListItem;
}
describe("deposit search-engine structured data", () => {
  it("uses the entered rate description instead of falsely declaring no conditions", () => {
    const item = fixture();
    const row = item.offer.editorValues!.rates[0]!;
    row.durationMode = "cbr";
    row.customRateDescription =
      "Итоговая процентная ставка = ключевая ставка Банка России + фиксированное значение.";
    const data = depositStructuredData(item, "https://procentplus.ru");
    expect(data.offers[0]?.itemOffered.description).toContain(row.customRateDescription);
    expect(data.offers[0]?.itemOffered.description).not.toContain(
      "Дополнительные условия не указаны"
    );
    expect(data.offers[1]?.itemOffered.description).toContain("Средства за 30 дней");
  });
  it("ignores empty condition drafts and still reports an actually empty rate correctly", () => {
    const item = fixture();
    item.offer.editorValues!.rates[0]!.conditions = [{ id: "empty", title: " ", description: " " }];
    item.offer.editorValues!.rates[0]!.customRateDescription = " ";
    const data = depositStructuredData(item, "https://procentplus.ru");
    expect(data.offers[0]?.itemOffered.description).toContain("Дополнительные условия не указаны");
  });
  it("publishes every rate with its own descriptions, bounds and source verification date", () => {
    const data = depositStructuredData(fixture(), "https://procentplus.ru/");
    expect(data.offers).toHaveLength(2);
    expect(data.offers[0]?.itemOffered.description).toContain("Дополнительные условия не указаны");
    expect(data.offers[1]?.itemOffered.description).toContain("Средства за 30 дней");
    expect(data.offers[0]?.itemOffered.description).not.toContain("Новые деньги");
    expect(data.offers[1]?.itemOffered.feesAndCommissionsSpecification).toContain(
      '"termFromDays":91'
    );
    expect(data.subjectOf.description).toContain("Дата проверки источника: 2026-10-09T00:00:00Z");
    expect(JSON.stringify(data)).not.toContain("annualPercentageRate");
  });
  it("does not invent a numerical annual rate for custom rules or period schedules", () => {
    const item = fixture();
    item.offer.editorValues!.rates[0]!.durationMode = "custom";
    item.offer.editorValues!.rates[1]!.durationMode = "periods";
    item.offer.editorValues!.rates[1]!.periods = [
      { id: "period", unit: "days", duration: 30, ratePercent: 18, bankCanChange: true }
    ];
    const data = depositStructuredData(item, "https://procentplus.ru");
    expect(data.offers[0]?.itemOffered).not.toHaveProperty("interestRate");
    expect(data.offers[1]?.itemOffered).not.toHaveProperty("interestRate");
    expect(data.offers[1]?.itemOffered.description).toContain("Ставка зависит от периода");
  });
});
