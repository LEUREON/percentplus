import { describe, expect, it } from "vitest";
import {
  productActionUrl,
  visibleProductActionLinks
} from "@bank-scanner/contracts/product-editor";
import { initialProductEditorValues, normalizeProductEditorValues } from "./product-editor-values";
import { newTableRow } from "./rate-table-model";
import type { CrmDepositOfferVersion } from "@bank-scanner/contracts/crm-catalog";

describe("product payment and action links", () => {
  it("does not import a condition group UUID as customer-facing text", () => {
    const version = {
      productLinks: [],
      conditions: [],
      interestPaymentFrequency: "at_maturity",
      rateBands: [
        {
          publicId: "row",
          rateKind: "conditional",
          nominalRate: "12",
          effectiveRate: null,
          conditionGroup: "47cdcb2d-990a-4691-bcdd-b2872d060754"
        }
      ]
    } as unknown as CrmDepositOfferVersion;
    expect(initialProductEditorValues(null, version).rates[0]!.descriptions).toEqual({});
    version.rateBands[0]!.conditionGroup = "За новые деньги";
    expect(initialProductEditorValues(null, version).rates[0]!.descriptions.conditional).toBe(
      "За новые деньги"
    );
  });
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
  it("moves legacy shared conditions to applicable rates without duplicating them", () => {
    const values = initialProductEditorValues();
    const condition = {
      id: "legacy",
      title: "Зарплата",
      description: "Получать зарплату",
      actionLabel: "Подробнее",
      actionUrl: "https://bank.example/terms"
    };
    values.conditions = { enabled: true, items: [condition] };
    values.rates = [
      newTableRow("base", true),
      {
        ...newTableRow("conditional", true),
        rateKind: "conditional",
        variantName: "При выполнении условий"
      }
    ];
    const migrated = normalizeProductEditorValues(values);
    expect(migrated.conditions).toEqual({ enabled: false, items: [] });
    expect(migrated.rates[0]?.conditions ?? []).toEqual([]);
    expect(migrated.rates[1]?.conditions).toEqual([
      {
        ...condition,
        buttonLabel: "Подробнее",
        buttonUrl: "https://bank.example/terms"
      }
    ]);
    expect(normalizeProductEditorValues(migrated)).toEqual(migrated);
    expect(values.conditions.items).toEqual([condition]);
  });
  it("keeps multiple conditions and links on a base rate without affecting other rates", () => {
    const values = initialProductEditorValues();
    const conditions = [
      { id: "a", title: "Новые деньги", description: "Внести новые средства" },
      {
        id: "b",
        title: "Подписка",
        description: "Оформить подписку",
        buttonLabel: "Оформить",
        buttonUrl: "https://bank.example/subscribe"
      }
    ];
    values.rates = [{ ...newTableRow("base", true), conditions }, newTableRow("other", true)];
    const normalized = normalizeProductEditorValues(values);
    expect(normalized.rates[0]?.conditions).toHaveLength(2);
    expect(normalized.rates[0]?.conditions?.[1]?.actionUrl).toBe(conditions[1]?.buttonUrl);
    expect(normalized.rates[1]?.conditions ?? []).toEqual([]);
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
    const links = [
      { label: "Банк", url: "https://bank.example/" },
      { label: "Акция", url: "https://bank.example/promo", isPrimary: true }
    ];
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
