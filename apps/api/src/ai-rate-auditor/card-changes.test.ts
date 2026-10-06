import { describe, expect, it } from "vitest";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import type { AiAuditComparison } from "@bank-scanner/contracts/ai-rate-auditor";
import { buildAuditTargets } from "./audit-targets.js";
import { parseComparisonVerdict } from "./audit-comparison.js";
import { parseCardPlan, applyCardPlan, cardSnapshotHash, setComparedText } from "./card-changes.js";
const values = {
  name: "Новые деньги",
  currencyCode: "RUB",
  productType: "deposit",
  conditions: { enabled: true, items: [] },
  rates: [
    {
      id: "base",
      variantName: "Основной",
      rateKind: "base",
      ratePercent: 10,
      durationMode: "all",
      termMode: "exact",
      termFromDays: 91,
      termToDays: null,
      amountFrom: 15000,
      amountTo: null,
      openingChannel: "online",
      titles: {},
      descriptions: { base: "Новые деньги за 25 дней" },
      conditions: []
    }
  ]
} as unknown as ProductEditorValues;
const sources = [
  {
    id: "S1",
    visual: false,
    text: "Базовая ставка 10%. Новые деньги за 30 дней. Подписка Про добавляет 0,3% к базовой ставке на весь срок. Новое условие."
  }
];
function comparison(id: string, after: number | string): AiAuditComparison {
  return {
    ...buildAuditTargets([], { editorValues: values }).find((t) => t.id === id)!,
    after,
    status: "mismatch",
    sourceId: "S1",
    sourceQuote: sources[0]!.text,
    explanation: "Проверено"
  };
}
const bonus = {
  type: "add_rate",
  templateRowId: "base",
  title: "С подпиской Про",
  ratePercent: 10.3,
  bonusPercent: 0.3,
  conditionTitle: "Подписка Про",
  conditionText: "Подписка Про добавляет 0,3% к базовой ставке на весь срок.",
  termDays: null,
  amountFrom: null,
  amountTo: null,
  openingChannel: "online",
  sourceId: "S1",
  sourceQuote: sources[0]!.text,
  confidence: "high"
};
const plan = (changes: unknown[], comparisons: AiAuditComparison[] = []) =>
  parseCardPlan(JSON.stringify({ cardChanges: changes }), values, comparisons, sources, true);
describe("complete card reconciliation", () => {
  it("routes long tariff text into a condition instead of the rate caption", () => {
    const text = "Подробное условие получения повышенной ставки. ".repeat(8);
    const cs = [comparison("description:base", text)];
    const result = applyCardPlan(
      values,
      {
        snapshotHash: cardSnapshotHash(values),
        changes: [
          {
            id: "long",
            type: "text",
            targetId: "description:base",
            value: text,
            label: "Условие",
            sourceId: "S1",
            sourceQuote: text
          }
        ],
        complete: true,
        autoEligible: true,
        warnings: []
      },
      cs
    );
    expect(result.rates[0]!.descriptions.base).toBe("При выполнении условий.");
    expect(result.rates[0]!.conditions!.at(-1)!.description).toBe(text);
  });
  it("removes only an explicitly cancelled condition and rejects absence or future cancellation", () => {
    const v = structuredClone(values);
    v.conditions.items = [
      { id: "pro", title: "Подписка Про", description: "Обязательна подписка" },
      { id: "keep", title: "Другие условия", description: "Сохраняются" }
    ];
    const change = {
      type: "remove_condition",
      rowId: null,
      conditionId: "pro",
      sourceId: "S1",
      confidence: "high"
    };
    for (const [quote, allowed] of [
      ["Подписка Про отменена", true],
      ["Подписка Про не найдена на странице", false],
      ["Подписка Про будет отменена", false]
    ] as const) {
      const p = parseCardPlan(
        JSON.stringify({ cardChanges: [{ ...change, sourceQuote: quote }] }),
        v,
        [],
        [{ id: "S1", text: quote, visual: false }],
        true
      );
      expect(p.changes.length).toBe(allowed ? 1 : 0);
      if (allowed)
        expect(applyCardPlan(v, p, []).conditions.items.map((c) => c.id)).toEqual(["keep"]);
    }
  });
  it("changes 25 to 30 days and fixes title atomically without modifying the input", () => {
    const cs = [
      comparison("description:base", "Новые деньги за 30 дней"),
      comparison("title:base", "Базовая")
    ];
    const result = applyCardPlan(values, plan([], cs), cs);
    expect(result.rates[0]!.descriptions.base).toBe("Новые деньги за 30 дней");
    expect(result.rates[0]!.variantName).toBe("Базовая");
    expect(values.rates[0]!.variantName).toBe("Основной");
  });
  it("keeps semantically matched text byte-for-byte", () => {
    const c = { ...comparison("description:base", "Другой текст"), status: "matched" as const };
    expect(applyCardPlan(values, plan([], [c]), [c])).toEqual(values);
  });
  it("adds a subscription as a full rate with a linked condition, deduplicates it", () => {
    const c = { ...comparison("rate:base", 10), status: "matched" as const };
    const p = plan([bonus, bonus], [c]);
    expect(p.autoEligible).toBe(true);
    const result = applyCardPlan(values, p, [c]);
    expect(result.rates).toHaveLength(2);
    expect(result.rates[1]).toMatchObject({
      ratePercent: 10.3,
      variantName: "С подпиской Про",
      termFromDays: 91
    });
    expect(result.rates[1]!.conditions?.at(-1)?.title).toBe("Подписка Про");
  });
  it("rejects invented total, future archive and disappearance as archive", () => {
    expect(plan([{ ...bonus, ratePercent: 99 }]).changes).toHaveLength(0);
    for (const quote of [
      "Новые деньги: страница не найдена",
      "Новые деньги будет архивным",
      "Новые деньги архивный с 01.01.2099"
    ]) {
      const p = parseCardPlan(
        JSON.stringify({
          cardChanges: [{ type: "archive", sourceId: "S1", sourceQuote: quote, confidence: "high" }]
        }),
        values,
        [],
        [{ id: "S1", text: quote, visual: false }],
        true
      );
      expect(p.changes).toHaveLength(0);
      expect(p.autoEligible).toBe(false);
    }
  });
  it("requires explicit archive evidence for this product and allows it without old rates", () => {
    const quote = "Вклад «Новые деньги» архивный. Прием новых вкладов прекращен.";
    const p = parseCardPlan(
      JSON.stringify({
        cardChanges: [{ type: "archive", sourceId: "S1", sourceQuote: quote, confidence: "high" }]
      }),
      values,
      [],
      [{ id: "S1", text: quote, visual: false }],
      false
    );
    expect(p.changes[0]?.type).toBe("archive");
    expect(p.autoEligible).toBe(true);
  });
  it("blocks stale snapshots, incomplete checks and scan-only evidence", () => {
    const cs = [comparison("rate:base", 10)];
    const p = plan([bonus], cs);
    const updated = structuredClone(values);
    updated.rates[0]!.ratePercent = 9;
    expect(() => applyCardPlan(updated, p, cs)).toThrow("изменилась");
    expect(parseCardPlan('{"cardChanges":[]}', values, cs, sources, false).autoEligible).toBe(
      false
    );
    expect(
      parseCardPlan('{"cardChanges":[]}', values, cs, [{ id: "S1", text: "", visual: true }], true)
        .autoEligible
    ).toBe(false);
    expect(parseCardPlan("{}", values, [], sources, true).autoEligible).toBe(false);
  });
  it("does not render UUIDs as customer-facing condition text", () => {
    const v = structuredClone(values);
    v.rates[0]!.descriptions.base = "47cdcb2d-990a-4691-bcdd-b2872d060754";
    expect(
      buildAuditTargets([], { editorValues: v }).find((t) => t.id === "description:base")?.before
    ).toContain("Описание не заполнено");
  });
  it("accepts canonical base label supported by a tariff without a bonus", () => {
    const target = buildAuditTargets([], { editorValues: values }).find(
      (t) => t.id === "title:base"
    )!;
    const result = parseComparisonVerdict(
      JSON.stringify({
        complete: true,
        comparisons: [
          {
            targetId: target.id,
            after: "Базовая",
            status: "mismatch",
            comparable: true,
            confidence: "high",
            sourceId: "S1",
            sourceQuote: "Ставка без надбавки 10%"
          }
        ]
      }),
      [target],
      [{ id: "S1", text: "Ставка без надбавки 10%", visual: false }]
    );
    expect(result.comparisons[0]!.status).toBe("mismatch");
  });
  it("handles period and formula targets gracefully in setComparedText", () => {
    const v = structuredClone(values);
    v.rates[0]!.periods = [{ id: "p1", startDay: 1, endDay: 30, unit: "days", rateSource: "base", bankCanChange: false }];
    expect(() => setComparedText(v, "period:base:p1", "text")).not.toThrow();
    expect(() => setComparedText(v, "formula:base", "text")).not.toThrow();
    expect(() => setComparedText(v, "legacy:special", "text")).not.toThrow();
  });
});

