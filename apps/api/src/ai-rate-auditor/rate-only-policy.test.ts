import { describe, expect, it } from "vitest";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import type { AiAuditComparison } from "@bank-scanner/contracts/ai-rate-auditor";
import {
  assertOnlyRateChanges,
  buildRateAuditTargets,
  rateUpdateReason
} from "./rate-only-policy.js";
import { parseRateVerdict } from "./rate-verdict.js";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";
import { publicAccrualDefaults } from "@bank-scanner/contracts/product-editor-public";

const values = {
  name: "Вклад",
  currencyCode: "RUB",
  productType: "deposit",
  rates: [
    {
      id: "base",
      rateKind: "base",
      durationMode: "all",
      variantName: "Базовая",
      ratePercent: 10,
      amountFrom: 10000,
      termFromDays: 180,
      descriptions: { base: "Авторское описание" },
      conditions: [{ id: "one", title: "Условие", description: "Только новые деньги" }],
      tiers: [{ id: "tier", ratePercent: 11, amountFrom: 100000 }],
      periods: [{ id: "period", ratePercent: 12, rateSource: "fixed" }]
    }
  ],
  conditions: { enabled: false, items: [] }
} as unknown as ProductEditorValues;
const target = buildRateAuditTargets([], { editorValues: values })[0]!;
const comparison: AiAuditComparison = {
  ...target,
  after: 12,
  status: "mismatch",
  confidence: "high",
  comparable: true,
  evidenceVerified: true,
  sourceId: "S1",
  sourceQuote: "Ставка 12% годовых",
  explanation: "Ставка изменилась"
};
const sources = [{ id: "S1", text: "Тариф. Ставка 12% годовых. Срок 180 дней.", visual: false }];
const answer = {
  complete: true,
  comparisons: [
    {
      targetId: target.id,
      after: 12,
      status: "matched",
      confidence: "high",
      comparable: true,
      sourceId: "S1",
      sourceQuote: "Ставка 12% годовых",
      explanation: "Новый тариф"
    }
  ]
};
const parse = (patch = {}, incomplete = false, evidence = sources) =>
  parseRateVerdict(JSON.stringify({ ...answer, ...patch }), [target], evidence, incomplete);

describe("rates-only boundary", () => {
  it("passes calendar periods, own payment schedules and capitalization without mutable targets", () => {
    const account = structuredClone(values);
    account.productType = "savings_account";
    account.interestPayment = { frequency: "monthly", frequencyDescription: "",
      destination: "capitalize", destinationDescription: "" };
    const row = account.rates[0]!;
    row.accrualRules = { ...publicAccrualDefaults, balance: "minimum_monthly" };
    row.interestPayment = { frequency: "calendar_monthly", frequencyDescription: "Первый рабочий день" };
    row.includeCapitalization = true;
    row.capitalizationFrequency = "monthly";
    row.durationMode = "periods";
    row.periods = [{ id: "welcome", unit: "months", duration: 2, ratePercent: 13,
      countStartMonth: true, bankCanChange: true }];
    const result = buildRateAuditTargets([], { editorValues: account });
    const period = result.find((target) => target.id === "period:base:welcome")!;
    expect(JSON.parse(period.context)).toMatchObject({
      accrualRules: { balance: "minimum_monthly" },
      interestPayment: { frequency: "calendar_monthly", frequencyDescription: "Первый рабочий день" },
      unit: "calendar_months", duration: 2, countStartMonth: true, capitalization: "monthly"
    });
    expect(result.every((target) => target.unit === "percent")).toBe(true);
    expect(row.periods[0]!.unit).toBe("months");
    for (const edit of ["schedule", "period", "capitalization"] as const) {
      const next = structuredClone(account);
      if (edit === "schedule") next.rates[0]!.interestPayment!.frequency = "monthly";
      if (edit === "period") next.rates[0]!.periods![0]!.countStartMonth = false;
      if (edit === "capitalization") next.rates[0]!.includeCapitalization = false;
      expect(() => assertOnlyRateChanges(account, next)).toThrow("только числовую ставку");
    }
    const deposit = structuredClone(account);
    deposit.productType = "deposit";
    deposit.rates[0]!.durationMode = "all";
    deposit.rates[0]!.accrualRules!.balance = "principal";
    deposit.rates[0]!.interestPayment!.frequency = "at_maturity";
    expect(JSON.parse(buildRateAuditTargets([], { editorValues: deposit })[0]!.context))
      .toMatchObject({ accrualRules: { balance: "principal" }, interestPayment: { frequency: "at_maturity" } });
  });
  it("matches each rate by its own balance basis and keeps rules read-only", () => {
    const account = structuredClone(values);
    account.productType = "savings_account";
    account.accrualRules = { ...publicAccrualDefaults, balance: "minimum_monthly" };
    account.rates[0]!.accrualRules = { ...publicAccrualDefaults, balance: "daily" };
    const legacy = { ...account.rates[0]!, id: "minimum" };
    Reflect.deleteProperty(legacy, "accrualRules");
    account.rates.push(legacy);
    const targets = buildRateAuditTargets([], { editorValues: account });
    expect(
      JSON.parse(targets.find((t) => t.id === "rate:base")!.context).accrualRules.balance
    ).toBe("daily");
    expect(
      JSON.parse(targets.find((t) => t.id === "rate:minimum")!.context).accrualRules.balance
    ).toBe("minimum_monthly");
    const next = structuredClone(account);
    next.rates[0]!.accrualRules!.balance = "minimum_monthly";
    expect(() => assertOnlyRateChanges(account, next)).toThrow("только числовую ставку");
    const paymentChange = structuredClone(account);
    paymentChange.rates[0]!.interestPayment = { frequency: "daily", frequencyDescription: "" };
    expect(() => assertOnlyRateChanges(account, paymentChange)).toThrow("только числовую ставку");
  });
  it("provides period order and preceding durations for generic account matching", () => {
    const account = structuredClone(values);
    account.productType = "savings_account";
    account.rates[0]!.durationMode = "periods";
    account.rates[0]!.periods = [
      {
        id: "welcome",
        unit: "months",
        duration: 2,
        rateSource: "fixed",
        ratePercent: 15,
        countStartMonth: false,
        bankCanChange: false
      },
      {
        id: "later",
        unit: "remainder",
        duration: null,
        rateSource: "fixed",
        ratePercent: 10,
        countStartMonth: false,
        bankCanChange: false
      }
    ];
    const later = buildRateAuditTargets([], { editorValues: account }).find(
      (t) => t.id === "period:base:later"
    )!;
    expect(JSON.parse(later.context)).toMatchObject({
      productType: "savings_account",
      periodPosition: 2,
      precedingPeriods: [{ unit: "months", duration: 2 }],
      termFromDays: null
    });
  });
  it("provides numerical targets only and keeps conditions as read-only context", () => {
    const targets = buildRateAuditTargets([], { editorValues: values });
    expect(targets.map((t) => t.id)).toEqual(["rate:base", "tier:base:tier"]);
    expect(targets.every((t) => t.unit === "percent")).toBe(true);
    expect(target.context).toContain("Только новые деньги");
  });
  it("allows rate leaves on existing rows, tiers and periods", () => {
    const next = structuredClone(values);
    next.rates[0]!.ratePercent = 14;
    next.rates[0]!.tiers![0]!.ratePercent = 15;
    next.rates[0]!.periods![0]!.ratePercent = 16;
    expect(() => assertOnlyRateChanges(values, next)).not.toThrow();
  });
  it.each([
    "name",
    "amount",
    "term",
    "description",
    "condition",
    "new_row",
    "delete_row",
    "formula"
  ])("rejects any unrelated %s mutation", (field) => {
    const next = structuredClone(values),
      row = next.rates[0]!;
    if (field === "name") next.name = "Другое имя";
    if (field === "amount") row.amountFrom = 20000;
    if (field === "term") row.termFromDays = 365;
    if (field === "description") row.descriptions.base = "Текст модели";
    if (field === "condition") row.conditions![0]!.description = "Другое условие";
    if (field === "new_row") next.rates.push({ ...row, id: "new" });
    if (field === "delete_row") next.rates.pop();
    if (field === "formula") row.cbrOffset = 1;
    expect(() => assertOnlyRateChanges(values, next)).toThrow("только числовую ставку");
  });
  it("requires explicit independent proof for all applications", () => {
    expect(rateUpdateReason(comparison)).toBeNull();
    for (const patch of [
      { confidence: undefined },
      { confidence: "medium" },
      { evidenceVerified: false },
      { comparable: false },
      { status: "unverified" },
      { unit: "text" },
      { id: "condition:x" },
      { after: 101 },
      { context: '{"durationMode":"cbr"}' }
    ]) {
      expect(rateUpdateReason({ ...comparison, ...patch } as AiAuditComparison)).not.toBeNull();
    }
  });
  it("blocks former text, condition and whole-card endpoints before touching the database", async () => {
    const service = new AiRateAuditorService(undefined!, undefined!, undefined!);
    await expect(service.applyChanges(undefined!, undefined!)).rejects.toThrow("отключено");
    await expect(service.removeCondition(undefined!, undefined!)).rejects.toThrow("не может");
    await expect(service.dismissComparison(undefined!, undefined!)).rejects.toThrow("нельзя");
  });
});

describe("rate evidence", () => {
  it("computes differences locally, ignores new fields and never builds card operations", () => {
    const result = parse({
      cardChanges: [{ type: "archive" }],
      discoveries: [{ label: "Новое условие" }],
      parameters: { arbitrary: true }
    });
    expect(result.comparisons[0]).toMatchObject({
      before: 10,
      after: 12,
      status: "mismatch",
      evidenceVerified: true
    });
    expect(result).not.toHaveProperty("cardPlan");
    expect(result.discoveries).toEqual([]);
    expect(rateUpdateReason(result.comparisons[0]!)).toBeNull();
  });
  it("leaves an unchanged rate as matched", () => {
    const result = parseRateVerdict(JSON.stringify(answer), [{ ...target, before: 12 }], sources);
    expect(result.status).toBe("matched");
    expect(result.comparisons[0]!.notAppliedReason).toContain("изменение не требуется");
  });
  it.each([
    { confidence: "medium" },
    { comparable: false },
    { sourceId: "unknown" },
    { sourceQuote: "Выдуманная ставка 12%" },
    { status: "unverified", explanation: "Другой срок" }
  ])("retains uncertain candidate %j with a reason but disallows application", (patch) => {
    const result = parse({ comparisons: [{ ...answer.comparisons[0], ...patch }] });
    expect(result.comparisons[0]).toMatchObject({ after: 12, status: "unverified" });
    expect(result.comparisons[0]!.notAppliedReason).toBeTruthy();
    expect(rateUpdateReason(result.comparisons[0]!)).not.toBeNull();
  });
  it("does not confuse a matching term with the percentage rate", () => {
    const result = parse(
      { comparisons: [{ ...answer.comparisons[0], sourceQuote: "Срок 12 месяцев, ставка 10%" }] },
      false,
      [{ id: "S1", text: "Срок 12 месяцев, ставка 10%", visual: false }]
    );
    expect(result.comparisons[0]!.status).toBe("unverified");
  });
  it("blocks incomplete evidence, duplicated targets and unconfirmed scan quotes", () => {
    for (const result of [
      parse({}, true),
      parse({ complete: false }),
      parse({ comparisons: [answer.comparisons[0], answer.comparisons[0]] }),
      parse({}, false, [{ id: "S1", text: "", visual: true }]),
      parse({ comparisons: [] })
    ]) {
      expect(result.comparisons[0]!.status).toBe("unverified");
      expect(rateUpdateReason(result.comparisons[0]!)).not.toBeNull();
    }
  });
});
