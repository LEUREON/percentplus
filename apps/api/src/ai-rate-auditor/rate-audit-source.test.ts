import { describe, expect, it } from "vitest";
import type {
  ProductEditorValues,
  ProductActionLink
} from "@bank-scanner/contracts/product-editor";
import { resolveRateAuditSource } from "./rate-audit-source.js";

const link = (url: string, showOnCard = true): ProductActionLink => ({
  id: url,
  label: "На сайт банка",
  url,
  showOnCard
});
const values = (actionLinks: ProductActionLink[]) => ({ actionLinks }) as ProductEditorValues;
describe("automatic rate audit source", () => {
  it("uses the visible product button before an old publication URL", () => {
    expect(
      resolveRateAuditSource(
        values([link("https://bank.example/extra", false), link("https://bank.example/deposit")]),
        undefined,
        "https://old.example/tariff"
      )
    ).toMatchObject({
      sourceUrl: "https://bank.example/deposit",
      sourceUrlOverride: "",
      sourceUrlOrigin: "button"
    });
  });
  it("respects an explicit override, and an empty override restores automatic selection", () => {
    const data = values([link("https://bank.example/account")]);
    expect(
      resolveRateAuditSource(data, "https://bank.example/rates.pdf", null).sourceUrlOrigin
    ).toBe("manual");
    expect(resolveRateAuditSource(data, "", null).sourceUrl).toBe("https://bank.example/account");
  });
  it("re-resolves a changed button rather than persisting a copied URL", () => {
    const data = values([link("https://bank.example/old")]);
    expect(resolveRateAuditSource(data, "", null).sourceUrl).toBe("https://bank.example/old");
    data.actionLinks[0]!.url = "https://bank.example/new";
    expect(resolveRateAuditSource(data, "", null).sourceUrl).toBe("https://bank.example/new");
  });
  it("uses the first complete button if all are hidden and never a condition button", () => {
    const data = values([
      link("https://bank.example/first", false),
      link("https://bank.example/second", false)
    ]);
    expect(resolveRateAuditSource(data, "", null).sourceUrl).toBe("https://bank.example/first");
    expect(
      resolveRateAuditSource(
        {
          ...data,
          actionLinks: [],
          rates: [{ conditions: [{ buttonUrl: "https://other.example/condition" }] }]
        } as unknown as ProductEditorValues,
        "",
        null
      ).sourceUrl
    ).toBe("");
  });
  it("rejects unsafe button URLs and falls back for legacy cards", () => {
    expect(
      resolveRateAuditSource(
        values([link("javascript:alert(1)"), link("https://user:password@bank.example/account")]),
        "",
        "https://bank.example/legacy"
      )
    ).toMatchObject({ sourceUrl: "https://bank.example/legacy", sourceUrlOrigin: "published" });
    expect(resolveRateAuditSource(undefined, undefined, undefined)).toMatchObject({
      sourceUrl: "",
      sourceUrlOrigin: "none"
    });
  });
});
