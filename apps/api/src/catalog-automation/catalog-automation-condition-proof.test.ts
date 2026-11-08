import { expect, it } from "vitest";
import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";
import { transferValues } from "../crm-offers/fixtures/transfer-values.js";
import { buildRateAuditTargets } from "../ai-rate-auditor/rate-only-policy.js";
import { conditionAuditTargets } from "../ai-rate-auditor/condition-audit.js";
import { parseRateVerdict } from "../ai-rate-auditor/rate-verdict.js";
import type { ParsedDocumentResult } from "../ai-rate-auditor/document-parser.service.js";
import { prepareConditionProofRetry } from "./catalog-automation-condition-proof.js";

it("completes an unverified condition from literal quotes while retaining the original rate comparison", () => {
  const values = transferValues("11111111-1111-4111-8111-111111111111", true);
  const rule = "Пополнение в течение 3 дней.";
  values.rates[0]!.conditions = [{ id: "bonus", title: "Условие надбавки", description: rule }];
  const rateQuote = "Годовая ставка 11,75% при выполнении условий.";
  const sources = [{ id: "S1", text: `${rateQuote} ${rule}`, visual: false }];
  const doc: ParsedDocumentResult = {
    ...sources[0]!,
    format: "text",
    rawBytesSize: 100,
    extractedLength: 85,
    tablesFound: 0
  };
  const rates = buildRateAuditTargets([], { editorValues: values });
  const targets = conditionAuditTargets(values, rates);
  const original = {
    complete: true,
    summary: "",
    comparisons: [
      {
        targetId: rates[0]!.id,
        after: 11.75,
        status: "matched",
        comparable: true,
        confidence: "high",
        sourceId: "S1",
        sourceQuote: rateQuote,
        explanation: ""
      }
    ],
    conditionChecks: [
      {
        id: targets[0]!.id,
        status: "matched",
        sourceId: "S1",
        sourceQuote: rateQuote,
        explanation: ""
      }
    ]
  };
  const rawResponse = JSON.stringify(original);
  const verdict: AiAuditVerdict = {
    ...parseRateVerdict(rawResponse, rates, sources, false, targets),
    currentRate: null,
    sourceType: "text",
    sourceName: "Тариф",
    checkedAt: "2026-11-08T00:00:00.000Z",
    durationMs: 1,
    rawResponse
  };
  expect(verdict.conditionReview?.unverified).toBe(1);
  expect(verdict.comparisons?.[0]?.status).toBe("unverified");
  const retry = prepareConditionProofRetry(values, rates, doc, verdict)!;
  const reference = JSON.parse(retry.prompt).conditionTargets[0].availableQuotes[0];
  expect(reference).toMatchObject({ sourceId: "S1", quote: rateQuote });
  const indexed = {
    ...original.conditionChecks[0],
    sourceId: null,
    sourceQuote: "",
    additionalEvidence: [{ sourceId: "S1", quote: rule }]
  };
  expect(
    retry.apply(JSON.stringify({ conditionChecks: [{ ...indexed, quoteIds: ["C2-Q1"] }] }))
  ).toBe(verdict);
  expect(
    retry.apply(JSON.stringify({ conditionChecks: [{ ...indexed, quoteIds: [reference.id] }] }))
      .conditionReview?.matched
  ).toBe(1);
  expect(
    retry.apply(
      JSON.stringify({
        conditionChecks: [
          { ...original.conditionChecks[0], sourceQuote: "Выдуманная цитата на 3 дня" }
        ]
      })
    )
  ).toBe(verdict);
  const checked = retry.apply(
    JSON.stringify({
      comparisons: [{ ...original.comparisons[0], after: 99 }],
      conditionChecks: [{ ...original.conditionChecks[0], sourceQuote: rule }]
    })
  );
  expect(checked.conditionReview?.unverified).toBe(0);
  expect(checked.comparisons?.[0]).toMatchObject({ status: "matched", after: 11.75 });
});
