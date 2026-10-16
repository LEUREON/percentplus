import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";

import {
  decodeCatalogSortCursor,
  decodePublicCursor,
  encodeCatalogSortCursor,
  encodePublicCursor,
  parseBankListQuery,
  parseDepositListQuery,
  parseInvestmentListQuery
} from "./catalog-query.js";

describe("catalog query parsing", () => {
  it("accepts the principal accrual filter", () => {
    expect(parseDepositListQuery({ accrualBalance: "principal" }).accrualBalance).toBe("principal");
  });
  it("accepts one supported accrual basis and rejects ambiguous or unsupported values", () => {
    expect(parseDepositListQuery({ accrualBalance: "minimum_monthly" }).accrualBalance).toBe(
      "minimum_monthly"
    );
    expect(parseDepositListQuery({ accrualBalance: "daily" }).accrualBalance).toBe("daily");
    for (const value of ["daily,minimum_monthly", ["daily", "minimum_monthly"], "monthly", ""]) {
      expect(() => parseDepositListQuery({ accrualBalance: value })).toThrow();
    }
  });
  it("uses bounded defaults", () => {
    expect(parseBankListQuery({})).toEqual({ limit: 20 });
    expect(parseDepositListQuery({})).toEqual({ limit: 20, sort: "rate_desc" });
    expect(parseInvestmentListQuery({})).toEqual({ limit: 20, sort: "yield_desc" });
  });

  it("normalizes investment filters", () => {
    expect(
      parseInvestmentListQuery({
        amount: "150000",
        bank: "demo-bank",
        horizonMonths: "24",
        liquidity: "high",
        productType: "bond",
        qualifiedInvestor: "false",
        riskLevel: "low",
        sort: "amount_asc",
        yieldFrom: "8.5"
      })
    ).toEqual({
      amount: "150000",
      bankSlugs: ["demo-bank"],
      horizonMonths: 24,
      limit: 20,
      liquidity: "high",
      productType: "bond",
      qualifiedInvestor: false,
      riskLevel: "low",
      sort: "amount_asc",
      yieldFrom: "8.5"
    });
  });

  it("normalizes supported deposit filters", () => {
    expect(
      parseDepositListQuery({
        amount: "500000.00",
        autoRenewal: "true",
        bank: "demo-bank,second-bank",
        capitalization: "true",
        currency: "rub",
        earlyTerminationRule: "preferential",
        insuredOnly: "true",
        interestPaymentFrequency: "monthly",
        limit: "50",
        openingChannel: "online",
        partialWithdrawal: "false",
        productType: "savings_account",
        rateFrom: "15.5",
        rateTo: "19.5",
        replenishment: "true",
        sort: "term_asc",
        termFromDays: "90",
        termToDays: "730"
      })
    ).toEqual({
      amount: "500000.00",
      autoRenewal: true,
      bankSlugs: ["demo-bank", "second-bank"],
      capitalization: true,
      currency: "RUB",
      earlyTerminationRule: "preferential",
      insuredOnly: true,
      interestPaymentFrequency: "monthly",
      limit: 50,
      openingChannel: "online",
      partialWithdrawal: false,
      productType: "savings_account",
      rateFrom: "15.5",
      rateTo: "19.5",
      replenishment: true,
      sort: "term_asc",
      termFromDays: 90,
      termToDays: 730
    });
  });

  it("normalizes multiple exact deposit terms", () => {
    expect(parseDepositListQuery({ termDays: "30,91,365,30" })).toEqual({
      limit: 20,
      sort: "rate_desc",
      termDays: [30, 91, 365]
    });
  });

  it("round-trips a public cursor without internal database ids", () => {
    const publicId = "018f4f72-3d9b-7d1a-8d11-87cb21f58f02";
    const cursor = encodePublicCursor(publicId);

    expect(cursor).not.toContain(publicId);
    expect(decodePublicCursor(cursor)).toBe(publicId);
  });

  it("binds a sorted cursor to its catalog and sorting", () => {
    const publicId = "018f4f72-3d9b-7d1a-8d11-87cb21f58f02";
    const cursor = encodeCatalogSortCursor("deposits", "rate_desc", "15.5000", publicId);

    expect(decodeCatalogSortCursor(cursor, "deposits", "rate_desc")).toEqual({
      publicId,
      value: "15.5000"
    });
    expect(() => decodeCatalogSortCursor(cursor, "deposits", "rate_asc")).toThrowError(
      BadRequestException
    );
  });

  it.each([
    [{ limit: "0" }, "limit"],
    [{ limit: "101" }, "limit"],
    [{ termDays: "-1" }, "termDays"],
    [{ termDays: "30,,365" }, "termDays"],
    [{ termFromDays: "730", termToDays: "90" }, "termFromDays"],
    [{ rateFrom: "20", rateTo: "10" }, "rateFrom"],
    [{ termDays: "365", termFromDays: "90" }, "termDays"],
    [{ currency: "RUBLE" }, "currency"],
    [{ earlyTerminationRule: "always" }, "earlyTerminationRule"],
    [{ productType: "credit" }, "productType"],
    [{ interestPaymentFrequency: "weekly" }, "interestPaymentFrequency"],
    [{ capitalization: "yes" }, "capitalization"],
    [{ sort: "unknown" }, "sort"]
  ])("rejects an invalid query: %o", (query, expectedParameter) => {
    expect(() => parseDepositListQuery(query)).toThrowError(BadRequestException);

    try {
      parseDepositListQuery(query);
    } catch (error) {
      expect(JSON.stringify((error as BadRequestException).getResponse())).toContain(
        expectedParameter
      );
    }
  });

  it("rejects a malformed cursor", () => {
    expect(() => decodePublicCursor("not-a-cursor")).toThrowError(BadRequestException);
  });
});
