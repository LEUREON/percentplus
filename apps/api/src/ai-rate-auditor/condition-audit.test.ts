import { describe, expect, it } from "vitest";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import {
  conditionAuditTargets,
  conditionPeriodQuotes,
  compactConditionContexts,
  parseConditionAudit
} from "./condition-audit.js";
import { buildRateAuditTargets } from "./rate-only-policy.js";
import { parseRateVerdict } from "./rate-verdict.js";

const values = {
  productType: "deposit",
  currencyCode: "RUB",
  conditions: { enabled: false, items: [] },
  rates: [
    {
      id: "first",
      rateKind: "base",
      durationMode: "all",
      variantName: "Базовая",
      ratePercent: 10,
      variantDescription: "Рекламная подпись не является условием",
      termFromDays: 180,
      conditions: [
        { id: "one", title: "Новые деньги", description: "Средства не находились в банке 30 дней" }
      ]
    },
    {
      id: "second",
      rateKind: "base",
      durationMode: "all",
      ratePercent: 12,
      termFromDays: 365,
      conditions: [
        { id: "two", title: "Новые деньги", description: "Средства не находились в банке 30 дней" }
      ]
    }
  ]
} as unknown as ProductEditorValues;
const rates = buildRateAuditTargets([], { editorValues: values });
const targets = conditionAuditTargets(values, rates);
const sources = [
  { id: "S1", text: "Ставка 10% годовых. Средства не находились в банке 30 дней", visual: false }
];
const checked = {
  id: "C1",
  status: "matched",
  sourceId: "S1",
  sourceQuote: "Средства не находились в банке 30 дней",
  explanation: ""
};

describe("economical read-only condition review", () => {
  it("matches written Russian durations and numbered months without inferring an extra month", () => {
    const quote = "Действует в течение первых двух месяцев. С третьего месяца ставка снижается.";
    const source = { id: "S1", text: quote, visual: false };
    const check = { ...checked, sourceQuote: quote };
    const verify = (before: string) =>
      parseConditionAudit({ conditionChecks: [check] }, [{ ...targets[0]!, before }], [source]);
    expect(
      verify("Действует первые 2 расчётных месяца. С 3-го месяца ставка снижается.").matched
    ).toBe(1);
    expect(verify("Ставка действует 3 месяца.").unverified).toBe(1);
    expect(verify("Действует первые 2 недели.").unverified).toBe(1);
    expect(verify("С 1-го месяца при повторном открытии.").unverified).toBe(1);
  });

  it("keeps literal billing dates from a PDF as candidate proof", () => {
    const quote =
      "Надбавка применяется начиная с пятого числа каждого\nкалендарного месяца по четвёртое число следующего месяца.";
    const before = "Надбавка действует с 5-го числа по 4-е число следующего месяца.";
    const bank = [{ id: "S1", text: quote, visual: false }];
    expect(conditionPeriodQuotes(before, bank)).toEqual([{ sourceId: "S1", quote }]);
    expect(
      parseConditionAudit(
        { conditionChecks: [{ ...checked, sourceQuote: quote }] },
        [{ ...targets[0]!, before }],
        bank
      ).matched
    ).toBe(1);
  });

  it("verifies an additional rate parameter using grounded table and footnote fragments", () => {
    const card = structuredClone(values);
    card.rates[0]!.parameters = [
      { id: "cap", name: "Лимит акции", value: "До 1 000 000 ₽ на 3 месяца", affectsReturn: false }
    ];
    const parameter = conditionAuditTargets(card, rates).find(
      ({ label }) => label === "Лимит акции"
    );
    expect(parameter?.rateIds).toEqual(["rate:first"]);
    const bank = [
      { id: "S1", text: "Максимальная сумма: 1 млн ₽. Надбавка действует 3 месяца.", visual: false }
    ];
    const answer = {
      ...checked,
      id: parameter!.id,
      sourceQuote: "Максимальная сумма: 1 млн ₽",
      additionalEvidence: [{ sourceId: "S1", quote: "Надбавка действует 3 месяца" }]
    };
    expect(parseConditionAudit({ conditionChecks: [answer] }, [parameter!], bank)).toMatchObject({
      matched: 1,
      checks: [{ additionalEvidence: answer.additionalEvidence }]
    });
    expect(
      parseConditionAudit(
        {
          conditionChecks: [
            {
              ...answer,
              additionalEvidence: [{ sourceId: "S1", quote: "Надбавка действует 4 месяца" }]
            }
          ]
        },
        [parameter!],
        bank
      ).unverified
    ).toBe(1);
  });
  it("deduplicates conditions across variants but retains every affected rate", () => {
    expect(targets).toHaveLength(1);
    expect(targets[0]?.rateIds).toEqual(["rate:first", "rate:second"]);
    expect(JSON.stringify(targets)).not.toContain("Рекламная подпись");
    expect(conditionAuditTargets(undefined, rates)).toEqual([]);
  });

  it("includes common and legacy condition text without duplicate descriptions", () => {
    const copy = structuredClone(values);
    copy.conditions = {
      enabled: true,
      items: [{ id: "common", title: "Сумма", description: "От 100 000 рублей" }]
    };
    copy.rates[0]!.customRateDescription = copy.rates[0]!.conditions![0]!.description;
    copy.rates[1]!.customRateDescription = "Ставка зависит от ключевой ставки ЦБ";
    const result = conditionAuditTargets(copy, rates);
    expect(result).toHaveLength(3);
    expect(result.find((item) => item.label === "Сумма")?.rateIds).toHaveLength(2);
  });
  it("reviews conditions on formula variants even when they have no numeric audit target", () => {
    const copy = structuredClone(values);
    copy.rates[0]!.ratePercent = null;
    copy.rates[0]!.durationMode = "cbr";
    copy.rates[0]!.cbrOffset = -0.4;
    const plan = conditionAuditTargets(
      copy,
      rates.filter((rate) => rate.id !== "rate:first")
    );
    expect(plan).toHaveLength(1);
    expect(plan[0]?.rateIds).toEqual(["rate:second"]);
    expect(JSON.parse(plan[0]!.contexts![0]!)).toMatchObject({
      durationMode: "cbr",
      cbrOffset: -0.4,
      termFromDays: 180
    });
  });

  it("includes every written condition without a hidden count or length cap", () => {
    const copy = structuredClone(values);
    copy.rates[0]!.conditions = Array.from({ length: 10 }, (_, index) => ({
      id: String(index),
      title: `Условие ${index}`,
      description: `Ограничение ${index}`
    }));
    copy.rates[1]!.conditions = [{ id: "long", title: "Длинное", description: "a".repeat(8001) }];
    const plan = conditionAuditTargets(copy, rates);
    expect(plan.filter((item) => !item.skippedReason)).toHaveLength(11);
    expect(plan.filter((item) => item.skippedReason)).toHaveLength(0);
    expect(plan[10]?.before).toContain("a".repeat(8001));
    expect(parseConditionAudit({}, plan, sources)).toMatchObject({
      total: 11,
      skipped: 0,
      unverified: 11
    });
  });

  it("compacts outbound contexts while keeping full original snapshots and rate restrictions", () => {
    const original = JSON.stringify(rates);
    const compact = compactConditionContexts(rates, targets);
    expect(JSON.stringify(rates)).toBe(original);
    expect(JSON.stringify(compact).length).toBeLessThan(original.length);
    expect(JSON.parse(compact[0]!.context)).toMatchObject({
      termFromDays: 180,
      conditionRefs: ["C1"]
    });
    expect(JSON.parse(compact[0]!.context).conditions).toBeUndefined();
    expect(compactConditionContexts(rates, [{ ...targets[0]!, skippedReason: "Лимит" }])).toEqual(
      rates
    );
  });

  it("accepts text evidence only from the cited source, without trusting missing or duplicate results", () => {
    expect(parseConditionAudit({ conditionChecks: [checked] }, targets, sources).matched).toBe(1);
    for (const answer of [
      {},
      { conditionChecks: [] },
      { conditionChecks: [checked, checked] },
      { conditionChecks: [{ ...checked, id: "invented" }] },
      { conditionChecks: [{ ...checked, sourceId: "other" }] },
      { conditionChecks: [{ ...checked, sourceQuote: "Выдуманное условие" }] }
    ])
      expect(parseConditionAudit(answer, targets, sources).unverified).toBe(1);
    expect(
      parseConditionAudit({ conditionChecks: [checked] }, targets, sources, true).unverified
    ).toBe(1);
    expect(
      parseConditionAudit({ conditionChecks: [checked] }, targets, [
        { ...sources[0]!, text: "", visual: true }
      ]).unverified
    ).toBe(1);
  });

  it("does not call a changed numeric restriction unchanged, including sign and amount formatting", () => {
    const source = [{ id: "S1", text: "От 100000 рублей; надбавка -0,4%", visual: false }];
    const target = { ...targets[0]!, before: "От 100 000 рублей; надбавка -0.4%" };
    const result = { ...checked, sourceQuote: source[0]!.text };
    expect(parseConditionAudit({ conditionChecks: [result] }, [target], source).matched).toBe(1);
    expect(
      parseConditionAudit(
        { conditionChecks: [result] },
        [{ ...target, before: "От 100 000 рублей; надбавка +0.4%" }],
        source
      ).unverified
    ).toBe(1);
  });

  it("reads a spaced dash in the bank's account limit as punctuation", () => {
    const quote = "Максимальное количество вкладов, открытых вкладчиком – 1 вклад.";
    const verify = (before: string) => parseConditionAudit(
      { conditionChecks: [{ ...checked, sourceQuote: quote }] },
      [{ ...targets[0]!, before }],
      [{ id: "S1", text: quote, visual: false }]
    );
    expect(verify("Максимальное количество на одного клиента — 1 вклад.").matched).toBe(1);
    expect(verify("Максимальное количество на одного клиента — 2 вклада.").unverified).toBe(1);
  });

  it("blocks publication of affected rates on uncertain or different conditions, without creating edits", () => {
    const answer = {
      complete: true,
      comparisons: [
        {
          targetId: rates[0]!.id,
          after: 10,
          status: "matched",
          comparable: true,
          confidence: "high",
          sourceId: "S1",
          sourceQuote: "Ставка 10% годовых"
        }
      ],
      conditionChecks: [checked],
      cardChanges: [{ type: "remove_condition", conditionId: "one" }]
    };
    expect(
      parseRateVerdict(JSON.stringify(answer), [rates[0]!], sources, false, targets).comparisons[0]
        ?.status
    ).toBe("matched");
    for (const conditionChecks of [[], [{ ...checked, status: "mismatch" }]]) {
      const verdict = parseRateVerdict(
        JSON.stringify({ ...answer, conditionChecks }),
        [rates[0]!],
        sources,
        false,
        targets
      );
      expect(verdict.comparisons[0]?.status).toBe("unverified");
      expect(verdict.comparisons[0]?.notAppliedReason).toContain("Условия этой ставки");
      expect(verdict).not.toHaveProperty("cardChanges");
      expect(verdict).not.toHaveProperty("cardPlan");
    }
    // Disabling the optional review preserves the established rate-only behaviour.
    expect(
      parseRateVerdict(JSON.stringify({ ...answer, conditionChecks: [] }), [rates[0]!], sources)
        .comparisons[0]?.status
    ).toBe("matched");
  });
});
