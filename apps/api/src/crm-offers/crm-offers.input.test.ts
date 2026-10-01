import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";

import {
  parseOfferCreate,
  parseRateBandCreate,
  parseVersionCreate,
  parseVersionPatch
} from "./crm-offers.input.js";

describe("CRM offer input", () => {
  it("preserves full operation explanations and manual calculation choice", () => {
    const explanation = "Подробные условия пополнения. ".repeat(30);
    const parsed = parseVersionPatch({ revision: "2", replenishmentConditionText: explanation, extraConditions: { terms: { manualCalculation: true } } });
    expect(parsed.replenishmentConditionText).toBe(explanation.trim());
    expect(parsed.extraConditions).toMatchObject({ terms: { manualCalculation: true } });
    expect(() => parseVersionPatch({ revision: "2", replenishmentConditionText: "x".repeat(2001) })).toThrow();
  });
  it("parses a currency and complete tariff replacement as one patch", () => {
    const rate = { amountFrom: "1000", nominalRate: "4", termFromDays: 30, termToDays: 90 };
    expect(parseVersionPatch({ revision: "2", currencyCode: "CNY", rateBands: [rate] })).toMatchObject({ revision: 2n, currencyCode: "CNY", rateBands: [rate] });
    expect(parseVersionPatch({ revision: "2", rateBands: [] }).rateBands).toEqual([]);
  });
  it("rejects malformed rows and unsafe product links before saving", () => {
    expect(() => parseVersionPatch({ revision: "2", rateBands: [{ nominalRate: "4" }] })).toThrow();
    expect(() => parseVersionPatch({ revision: "2", productLinks: [{ label: "Банк", url: "javascript:alert(1)" }] })).toThrow();
    expect(() => parseVersionPatch({ revision: "2", productLinks: "bad" })).toThrow();
  });
  it("preserves explicit informational condition flags", () => {
    expect(parseVersionPatch({ revision: "2", conditions: [{ title: "Информация", description: "Описание", required: false, affectsRate: false }] }).conditions?.[0]).toMatchObject({ required: false, affectsRate: false });
  });
  it("rejects malformed advanced rules but allows an unfinished rate schedule in a draft", () => {
    for (const terms of [null, { rateModel: "made-up" }, { balanceBasis: "guess" }, { periods: [{ fromDay: "1", toDay: 30, rate: 10 }] }, { newMoney: 42 }]) {
      expect(() => parseVersionPatch({ revision: "2", extraConditions: { terms } })).toThrow();
    }
    expect(parseVersionPatch({ revision: "2", extraConditions: { terms: { rateModel: "stepped", periods: [] } } }).extraConditions).toMatchObject({ terms: { rateModel: "stepped", periods: [] } });
  });
  it("normalizes a complete offer version", () => {
    expect(
      parseVersionCreate({
        currencyCode: "rub",
        earlyTerminationRule: "demand_rate",
        interestPaymentFrequency: "at_maturity",
        maxTermDays: 365,
        minAmount: "100000.00",
        minTermDays: 181,
        openingChannel: "online",
        residentOnly: false,
        allRegions: false,
        sourceCheckedAt: "2026-07-20T12:00:00.000Z"
      })
    ).toMatchObject({
      currencyCode: "RUB",
      maxTermDays: 365,
      minAmount: "100000.00",
      minTermDays: 181,
      residentOnly: false,
      allRegions: false
    });
  });

  it("keeps omitted version patch fields absent", () => {
    expect(parseVersionPatch({ revision: "3", specialConditions: "Для новых денег" })).toEqual({
      revision: 3n,
      specialConditions: "Для новых денег"
    });
  });

  it("requires a public product id when creating an offer", () => {
    expect(() =>
      parseOfferCreate({
        depositProductPublicId: "internal-id",
        slug: "retail-offer"
      })
    ).toThrowError(BadRequestException);
  });

  it("rejects an inverted rate range", () => {
    expect(() =>
      parseRateBandCreate({
        amountFrom: "200000.00",
        amountTo: "100000.00",
        nominalRate: "15.5000",
        termFromDays: 181,
        termToDays: 365,
        versionRevision: "1"
      })
    ).toThrowError(BadRequestException);
  });

  it("accepts an optional effective rate for a tariff band", () => {
    expect(
      parseRateBandCreate({
        amountFrom: "100000.00",
        effectiveRate: "16.5300",
        nominalRate: "15.5000",
        termFromDays: 181,
        termToDays: 365,
        versionRevision: "1"
      })
    ).toMatchObject({ effectiveRate: "16.5300", nominalRate: "15.5000" });
  });
});
