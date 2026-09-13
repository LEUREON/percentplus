import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";

import {
  parseOfferCreate,
  parseRateBandCreate,
  parseVersionCreate,
  parseVersionPatch
} from "./crm-offers.input.js";

describe("CRM offer input", () => {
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
