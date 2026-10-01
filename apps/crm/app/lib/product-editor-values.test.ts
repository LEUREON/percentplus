import { describe, expect, it } from "vitest";
import {
  productActionUrl,
  visibleProductActionLinks
} from "@bank-scanner/contracts/product-editor";
import { initialProductEditorValues, normalizeProductEditorValues } from "./product-editor-values";

describe("product payment and action links", () => {
  it("upgrades older drafts without changing entered amounts or conditions", () => {
    const values = initialProductEditorValues();
    const older = { ...values, minAmountOnline: 15000 };
    Reflect.deleteProperty(older, "interestPayment");
    Reflect.deleteProperty(older, "currencyCode");
    Reflect.deleteProperty(older, "actionLinks");
    const restored = normalizeProductEditorValues(older);
    expect(restored.minAmountOnline).toBe(15000);
    expect(restored.currencyCode).toBe("RUB");
    expect(restored.interestPayment.frequency).toBe("");
    expect(restored.actionLinks[0]?.showOnCard).toBe(true);
  });
  it("shows checked buttons on the card and every complete button in details", () => {
    const links = [
      {
        id: "a",
        label: "На сайт банка",
        url: "https://bank.example/?ref=abc%2Bdef",
        showOnCard: false
      },
      { id: "b", label: "Акция", url: "https://bank.example/promo", showOnCard: true },
      { id: "c", label: "Не дописана", url: "https://", showOnCard: true }
    ];
    expect(visibleProductActionLinks(links, "card").map((link) => link.id)).toEqual(["b"]);
    expect(visibleProductActionLinks(links, "details").map((link) => link.id)).toEqual(["a", "b"]);
    expect(
      visibleProductActionLinks(
        links.map((link) => ({ ...link, showOnCard: false })),
        "card"
      )
    ).toEqual([]);
    expect(productActionUrl(links[0]!.url)).toBe(links[0]!.url);
  });
  it("keeps the original primary button for older published links", () => {
    const links = [ { label: "Банк", url: "https://bank.example/" }, { label: "Акция", url: "https://bank.example/promo", isPrimary: true } ];
    expect(visibleProductActionLinks(links, "card")).toEqual([links[1]]);
    expect(visibleProductActionLinks(links, "details")).toEqual(links);
  });
  it("keeps executable or unfinished URLs out of rendered actions", () => {
    for (const raw of [
      "javascript:alert(1)",
      "data:text/html,test",
      "/relative",
      "https://",
      "https://user:secret@bank.example"
    ])
      expect(productActionUrl(raw)).toBeNull();
  });
});
