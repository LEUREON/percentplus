import { describe, expect, it } from "vitest";
import { readDepositTerms } from "@bank-scanner/contracts/deposit-rate";
import type { PublicationValues } from "./deposit-editor-validation";
import { publicationIssues } from "./deposit-editor-validation";

function validForm(): PublicationValues {
  return {
    name: "Пример",
    bankPublicId: "bank",
    slug: "primer",
    currencyCode: "RUB",
    rateBands: [
      {
        key: "one",
        publicId: null,
        amountFrom: "10000",
        amountTo: "",
        termFromDays: "90",
        termToDays: "90",
        nominalRate: "15",
        rateKind: "base",
        conditionGroup: "",
        effectiveRate: "",
        pensionAllClients: false
      }
    ],
    terms: readDepositTerms({}),
    editorChecks: {
      capitalization: true,
      replenishment: true,
      withdrawal: true,
      renewal: true,
      earlyClosure: true,
      conditions: true
    },
    capitalizationInterval: "",
    minAmountOffline: "",
    earlyTerminationRate: "0.01",
    earlyTerminationRule: "demand_rate",
    earlyTerminationText: "",
    replenishmentHasAddl: false,
    partialWithdrawalHasAddl: false,
    capitalizationHasAddl: false,
    autoRenewalHasAddl: false,
    replenishmentConditionText: "",
    partialWithdrawalConditionText: "",
    capitalizationConditionText: "",
    autoRenewalConditionText: "",
    conditions: [],
    productLinks: [{ key: "source", label: "Тариф", url: "https://example.test/rates" }],
    sourceCheckedAt: "2026-01-01T12:00"
  };
}

describe("guided deposit editor publication", () => {
  it("accepts a simple confirmed deposit", () =>
    expect(publicationIssues(validForm())).toEqual([]));
  it("does not interpret unanswered operations as a prohibition", () => {
    const values = validForm();
    values.editorChecks.withdrawal = false;
    expect(publicationIssues(values)).toEqual([expect.objectContaining({ step: 2 })]);
  });
  it("routes a conditional rate without its explanation back to rates", () => {
    const values = validForm();
    values.rateBands[0]!.rateKind = "conditional";
    expect(publicationIssues(values)).toEqual([
      expect.objectContaining({ step: 1, message: expect.stringContaining("Объясните") })
    ]);
  });
  it("requires subscription costs and other selected requirements to be explained", () => {
    const values = validForm();
    values.terms.requiresSubscription = true;
    expect(publicationIssues(values)).toEqual([
      expect.objectContaining({ step: 3, message: expect.stringContaining("подписку") })
    ]);
    values.terms.subscription = "299 ₽ в месяц. Без подписки 10%.";
    expect(publicationIssues(values)).toEqual([]);
  });
  it("keeps a complete checklist from masking overlapping rate rows", () => {
    const values = validForm();
    values.rateBands.push({ ...values.rateBands[0]!, key: "two" });
    expect(publicationIssues(values)).toContainEqual(
      expect.objectContaining({ step: 1, message: expect.stringContaining("пересекаются") })
    );
  });
  it("requires an explicit post-promo rate for open-ended accounts", () => {
    const values = validForm();
    values.rateBands[0]!.termToDays = "36500";
    values.terms = readDepositTerms({
      rateModel: "stepped",
      periods: [{ fromDay: 1, toDay: 60, rate: 18 }]
    });
    expect(publicationIssues(values)).toContainEqual(
      expect.objectContaining({ step: 1, message: expect.stringContaining("оставшегося срока") })
    );
    values.terms.followingRate = "10";
    expect(publicationIssues(values)).toEqual([]);
  });
  it("blocks incomplete conditions and invalid or future sources", () => {
    const values = validForm();
    values.conditions = [
      { key: "condition", title: "Комиссия", description: "", displayPriority: 0 }
    ];
    values.sourceCheckedAt = "2099-01-01T00:00";
    values.productLinks[0]!.url = "javascript:alert(1)";
    expect(publicationIssues(values).map((issue) => issue.step)).toEqual([3, 4, 4, 4]);
  });
  it("requires early closure consequences and condition review", () => {
    const values = validForm();
    values.earlyTerminationRate = "";
    values.editorChecks.conditions = false;
    expect(publicationIssues(values).map((issue) => issue.step)).toEqual([2, 3]);
  });
});
