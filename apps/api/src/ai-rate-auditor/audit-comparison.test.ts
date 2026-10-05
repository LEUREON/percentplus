import { describe, expect, it } from "vitest";
import type { AiAuditTarget } from "@bank-scanner/contracts/ai-rate-auditor";
import { parseComparisonVerdict } from "./audit-comparison.js";
import { buildAuditTargets } from "./audit-targets.js";
const targets: AiAuditTarget[] = [
  {
    id: "base",
    label: "Базовая ставка",
    kind: "base_rate",
    unit: "percent",
    before: 10,
    context: "181 день"
  },
  {
    id: "bonus",
    label: "Новые деньги",
    kind: "conditions",
    unit: "text",
    before: "Надбавка +2 п.п. за новые деньги",
    context: "181 день"
  }
];
const source = [
  { id: "S1", text: "Базовая ставка 10%. Надбавка +1 п.п. за новые деньги", visual: false }
];
const rows = [
  {
    targetId: "base",
    after: 10,
    status: "matched",
    comparable: true,
    confidence: "high",
    sourceId: "S1",
    sourceQuote: "Базовая ставка 10%"
  },
  {
    targetId: "bonus",
    after: "Надбавка +1 п.п. за новые деньги",
    status: "mismatch",
    comparable: true,
    confidence: "high",
    sourceId: "S1",
    sourceQuote: "Надбавка +1 п.п. за новые деньги"
  }
];
const parse = (comparisons: unknown[], extra = {}) =>
  parseComparisonVerdict(
    JSON.stringify({ comparisons, complete: true, ...extra }),
    targets,
    source
  );
describe("rate and bonus coverage", () => {
  it("detects a changed bonus even when base rate is unchanged", () => {
    expect(parse(rows)).toMatchObject({
      status: "mismatch",
      coverage: { total: 2, verified: 2, changed: 1, unverified: 0 }
    });
  });
  it("overrides an incorrect unchanged label for a changed numeric bonus rule", () => {
    expect(parse([rows[0], { ...rows[1], status: "matched" }]).comparisons[1]?.status).toBe(
      "mismatch"
    );
  });
  it("does not trust model-supplied old values or numeric matched labels", () => {
    const result = parse([{ ...rows[0], before: 9, after: 9, sourceQuote: "9%" }, rows[1]]);
    expect(result.comparisons[0]).toMatchObject({ before: 10, after: null, status: "unverified" });
    expect(
      parseComparisonVerdict(
        JSON.stringify({
          complete: true,
          comparisons: [{ ...rows[0], after: 9, status: "matched", sourceQuote: "9%" }]
        }),
        [targets[0]!],
        [{ id: "S1", text: "9%", visual: false }]
      ).status
    ).toBe("mismatch");
  });
  it("does not mark skipped or duplicated rows as checked", () => {
    expect(parse([rows[0]])).toMatchObject({ status: "error", coverage: { unverified: 1 } });
    expect(parse([rows[0], rows[0]])).toMatchObject({
      status: "error",
      coverage: { unverified: 2 }
    });
  });
  it.each([
    { comparable: false },
    { confidence: "medium" },
    { sourceId: "S2" },
    { sourceQuote: "Ставка 10%, надбавка +1" },
    { after: "несуществующее правило" }
  ])("requires evidence and comparable conditions %j", (patch) => {
    expect(parse([rows[0], { ...rows[1], ...patch }]).comparisons[1]?.status).toBe("unverified");
  });
  it("keeps incomplete source coverage and new discoveries out of all-matched", () => {
    const raw = JSON.stringify({ complete: true, comparisons: [rows[0]] });
    expect(parseComparisonVerdict(raw, [targets[0]!], source, true).status).toBe("error");
    expect(
      parseComparisonVerdict(
        JSON.stringify({
          complete: true,
          comparisons: [rows[0]],
          discoveries: [
            {
              label: "Надбавка",
              description: "Новая надбавка",
              sourceId: "S1",
              sourceQuote: source[0]!.text
            }
          ]
        }),
        [targets[0]!],
        source
      ).status
    ).toBe("error");
  });
  it("builds independent published rate and bonus-condition targets", () => {
    const result = buildAuditTargets([], {
      editorValues: {
        currencyCode: "RUB",
        rates: [
          {
            id: "r1",
            variantName: "Новые деньги",
            rateKind: "conditional",
            ratePercent: 12,
            conditions: [
              { id: "c1", title: "Надбавка", description: "+2 п.п., остатки за 90 дней" }
            ],
            tiers: [],
            periods: []
          }
        ],
        conditions: {
          enabled: true,
          items: [{ id: "c2", title: "Совместимость", description: "Не суммируется с подпиской" }]
        }
      }
    });
    expect(result.map((t) => t.id)).toEqual([
      "rate:r1",
      "title:r1",
      "condition:r1:c1",
      "condition_title:r1:c1",
      "condition_title:c2",
      "condition:c2"
    ]);
    expect(result[0]).toMatchObject({ unit: "percent", before: 12, kind: "conditional_rate" });
  });
});
