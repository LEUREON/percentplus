import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";

import {
  parseBankCreate,
  parseBankPatch,
  parseInvestmentReject,
  parseInvestmentProductCreate,
  parseInvestmentVersionNumber,
  parseInvestmentVersionPatch,
  parseProductCreate,
  parseProductPatch
} from "./crm-catalog.input.js";

describe("CRM catalog input", () => {
  it("normalizes a bank create request", () => {
    expect(
      parseBankCreate({
        bic: "044525225",
        checkedAt: "2026-07-31T21:00:00.000Z",
        logoUrl: " https://example.test/logo.svg ",
        name: " Банк ",
        rating: "4.8",
        slug: "test-bank",
        status: "draft"
      })
    ).toMatchObject({
      bic: "044525225",
      checkedAt: new Date("2026-07-31T21:00:00.000Z"),
      logoUrl: "https://example.test/logo.svg",
      name: "Банк",
      rating: "4.8",
      slug: "test-bank",
      status: "draft"
    });
  });

  it("keeps omitted patch fields absent", () => {
    expect(parseBankPatch({ name: "Новое имя", revision: "2" })).toEqual({
      name: "Новое имя",
      revision: 2n
    });
  });

  it("validates bank catalog presentation fields", () => {
    expect(
      parseBankCreate({ logoUrl: "/banks/test-bank.svg", name: "Банк", slug: "bank" })
    ).toMatchObject({ logoUrl: "/banks/test-bank.svg" });
    expect(() =>
      parseBankCreate({ logoUrl: "javascript:alert(1)", name: "Банк", slug: "bank" })
    ).toThrowError(BadRequestException);
    expect(() => parseBankCreate({ name: "Банк", rating: "5.1", slug: "bank" })).toThrowError(
      BadRequestException
    );
    expect(parseBankPatch({ checkedAt: null, logoUrl: null, rating: null, revision: "3" })).toEqual(
      {
        checkedAt: null,
        logoUrl: null,
        rating: null,
        revision: 3n
      }
    );
  });

  it("requires an existing bank public identifier for products", () => {
    expect(() =>
      parseProductCreate({ bankPublicId: "wrong", name: "Вклад", slug: "deposit" })
    ).toThrowError(BadRequestException);
  });

  it("accepts editable SEO metadata and the external product code", () => {
    expect(
      parseProductCreate({
        bankPublicId: "018f4f72-3d9b-7d1a-8d11-87cb21f58f02",
        externalCode: " deposit-001 ",
        name: "Вклад",
        productType: "savings_account",
        seoDescription: " Описание для поиска ",
        seoTitle: " Вклад банка ",
        slug: "deposit"
      })
    ).toMatchObject({
      externalCode: "deposit-001",
      productType: "savings_account",
      seoDescription: "Описание для поиска",
      seoTitle: "Вклад банка"
    });
    expect(
      parseProductPatch({ externalCode: null, revision: "2", seoTitle: "Новое название" })
    ).toEqual({ externalCode: null, revision: 2n, seoTitle: "Новое название" });
    expect(() =>
      parseProductCreate({
        bankPublicId: "018f4f72-3d9b-7d1a-8d11-87cb21f58f02",
        name: "Счёт",
        productType: "credit",
        slug: "account"
      })
    ).toThrowError(BadRequestException);
  });

  it("normalizes an investment product and checks its horizon", () => {
    const base = {
      bankPublicId: "018f4f72-3d9b-7d1a-8d11-87cb21f58f02",
      capitalProtection: "none",
      currencyCode: "rub",
      horizonFromMonths: 12,
      horizonToMonths: 36,
      liquidity: "high",
      minAmount: "1000.00",
      name: "Облигация",
      productType: "bond",
      qualifiedInvestorRequired: false,
      riskLevel: "low",
      slug: "demo-bond",
      sourceUrl: "https://example.test/investment"
    };

    expect(parseInvestmentProductCreate(base)).toMatchObject({
      currencyCode: "RUB",
      horizonFromMonths: 12,
      horizonToMonths: 36,
      riskLevel: "low"
    });
    expect(() => parseInvestmentProductCreate({ ...base, horizonToMonths: 6 })).toThrowError(
      BadRequestException
    );
  });

  it("validates investment version updates and review comments", () => {
    expect(parseInvestmentVersionNumber("2")).toBe(2);
    expect(parseInvestmentVersionPatch({ managementFee: "1.1000", revision: "3" })).toEqual({
      managementFee: "1.1000",
      revision: 3n
    });
    expect(parseInvestmentReject({ comment: " Уточнить риски ", revision: "4" })).toEqual({
      comment: "Уточнить риски",
      revision: 4n
    });
    expect(() => parseInvestmentVersionNumber("0")).toThrowError(BadRequestException);
  });
});
