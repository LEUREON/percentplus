import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { editorCalculation } from "@bank-scanner/contracts/product-editor-public";
import { editorValuesOf, importPayload, transferItems } from "./offers-transfer.js";
import { transferValues } from "./fixtures/transfer-values.js";
const now = new Date("2026-10-09T12:00:00Z");
describe("offer transfer parameters", () => {
  it("keeps independent balance, calendar payment, periods, linked rates, CBR and text after JSON serialization", () => {
    const values = transferValues(randomUUID());
    values.rates[0]!.sectionTitle = "Для всех клиентов";
    values.rates[2]!.sectionTitle = "С подпиской Only";
    const file = JSON.parse(
      JSON.stringify({
        formatVersion: 2,
        items: [
          {
            extraConditions: { editorValues: values, other: "preserved" },
            rateBands: [{ rate: "99" }]
          }
        ]
      })
    );
    const item = transferItems(file)[0]!;
    const result = importPayload(item, editorValuesOf(item), null, now);
    expect(result.editorValues).toEqual(values);
    expect(result.version.extraConditions).toMatchObject({
      other: "preserved",
      editorValues: values
    });
    expect(result.version.interestPaymentFrequency).toBe("monthly");
    expect(result.bands.map((b) => [b.conditionGroup, b.nominalRate])).toEqual([
      ["daily", "11.75"],
      ["minimum", "12.75"],
      ["promo", "13"],
      ["cbr", "13.6"]
    ]);
    expect(
      editorCalculation(result.editorValues!, result.editorValues!.rates[2]!, 180, "2026-10-09")
    ).toEqual(editorCalculation(values, values.rates[2]!, 180, "2026-10-09"));
  });
  it("preserves the deposit principal and maturity payment preset", () => {
    const values = transferValues(randomUUID(), true);
    const item = { extraConditions: { editorValues: values } };
    const result = importPayload(item, editorValuesOf(item), null, now);
    expect(result.editorValues).toEqual(values);
    expect(result.version.interestPaymentFrequency).toBe("at_maturity");
  });
  it("preserves reordered rows, linked periods and section headings through import", () => {
    const values = transferValues(randomUUID());
    const before = editorCalculation(values, values.rates[2]!, 180, "2026-10-09");
    values.rates.reverse();
    values.rates[0]!.sectionTitle = "С подпиской Only";
    const item = JSON.parse(JSON.stringify({ extraConditions: { editorValues: values } }));
    const result = importPayload(item, editorValuesOf(item), null, now);
    expect(result.editorValues?.rates).toEqual(values.rates);
    expect(result.bands.map((b) => b.conditionGroup)).toEqual(values.rates.map((r) => r.id));
    expect(
      editorCalculation(
        result.editorValues!,
        result.editorValues!.rates.find((r) => r.id === "promo")!,
        180,
        "2026-10-09"
      )
    ).toEqual(before);
  });
  it("reads older envelopes and inherited common payment/rules without adding row overrides", () => {
    const values = transferValues(randomUUID());
    values.interestPayment.frequency = "calendar_monthly";
    values.accrualRules = values.rates[0]!.accrualRules!;
    values.rates = [values.rates[0]!];
    delete values.rates[0]!.interestPayment;
    delete values.rates[0]!.accrualRules;
    const [item] = transferItems({ items: [{ extraConditions: { editorValues: values } }] });
    expect(importPayload(item!, editorValuesOf(item!), null, now).editorValues).toEqual(values);
  });
  it("supports old flat fields with correct database aliases and effective rates", () => {
    const item = {
      openingChannel: "all",
      interestPaymentFrequency: "end_of_term",
      sourceUrl: "https://bank.example/product",
      rateBands: [{ rate: "12.5", effectiveRate: "13.1" }]
    };
    const result = importPayload(item, null, null, now);
    expect(result.version).toMatchObject({
      openingChannel: "any",
      interestPaymentFrequency: "at_maturity",
      sourceCheckedAt: now
    });
    expect(result.bands[0]).toMatchObject({ nominalRate: "12.5", effectiveRate: "13.1" });
  });
  it("rejects malformed files and unsupported parameters instead of silently skipping them", () => {
    const id = randomUUID();
    for (const file of [
      null,
      {},
      { items: {} },
      { formatVersion: 99, items: [] },
      { items: [null] },
      { items: [{ offerId: "invalid" }] },
      { items: [{ offerId: id }, { offerId: id }] }
    ])
      expect(() => transferItems(file)).toThrow();
    const values = transferValues(randomUUID());
    const invalid = JSON.parse(JSON.stringify(values));
    invalid.rates[0].interestPayment.frequency = "unsupported";
    expect(() => editorValuesOf({ extraConditions: { editorValues: invalid } })).toThrow();
    expect(() =>
      importPayload(
        {
          sourceUrl: "https://bank.example",
          rateBands: [{ rate: 12 }],
          interestPaymentFrequency: "calendar_monthly"
        },
        null,
        null,
        now
      )
    ).toThrow("нужны параметры");
  });
  it("rejects invalid bounds, dates and duplicate legacy bands", () => {
    const item = { sourceUrl: "https://bank.example", rateBands: [{ rate: 12 }] };
    for (const patch of [
      { sourceCheckedAt: "bad-date" },
      { rateBands: [{ rate: 101 }] },
      { rateBands: [{ rate: 12, amountFrom: 100, amountTo: 50 }] },
      { rateBands: [{ rate: 12, termFromDays: 180, termToDays: 90 }] },
      { rateBands: [item.rateBands[0], item.rateBands[0]] }
    ])
      expect(() => importPayload({ ...item, ...patch }, null, null, now)).toThrow();
  });
});
