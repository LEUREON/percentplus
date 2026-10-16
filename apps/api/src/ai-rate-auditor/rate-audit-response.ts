import { AuditRequestError } from "./audit-request-error.js";

// generateContent's schema constrains formatting; evidence and permissions are still checked locally.
export const RATE_AUDIT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    complete: { type: "BOOLEAN" },
    summary: { type: "STRING" },
    comparisons: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          targetId: { type: "STRING" },
          after: { type: "NUMBER", nullable: true },
          status: { type: "STRING", enum: ["matched", "mismatch", "unverified"] },
          comparable: { type: "BOOLEAN" },
          confidence: { type: "STRING", enum: ["high", "medium", "low"] },
          sourceId: { type: "STRING", nullable: true },
          sourceQuote: { type: "STRING" },
          explanation: { type: "STRING" }
        },
        required: [
          "targetId",
          "after",
          "status",
          "comparable",
          "confidence",
          "sourceId",
          "sourceQuote",
          "explanation"
        ]
      }
    }
  },
  required: ["complete", "summary", "comparisons"]
};

export function parseRateAuditResponse(
  raw: string
): Record<string, unknown> & { comparisons: unknown[] } {
  let answer: unknown;
  try {
    answer = JSON.parse(
      raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
    );
  } catch (error) {
    // SyntaxError may contain upstream text. Retain only its numeric location in the user-facing error.
    const position =
      error instanceof SyntaxError ? error.message.match(/position (\d+)/)?.[1] : undefined;
    throw new AuditRequestError(
      `Модель вернула повреждённый JSON${position ? ` (позиция ${position})` : ""}. Ответ не принят, ставки не изменены. Исходный ответ сохранён в подробном журнале. Повторный платный запрос автоматически не отправлялся.`,
      { code: "MODEL_INVALID_JSON" }
    );
  }
  if (
    !answer ||
    typeof answer !== "object" ||
    Array.isArray(answer) ||
    !Array.isArray((answer as Record<string, unknown>).comparisons)
  )
    throw new AuditRequestError(
      "Модель не вернула сравнение ставок по пунктам в ожидаемом формате. Ставки не изменены; исходный ответ сохранён в подробном журнале.",
      { code: "MODEL_INVALID_RESPONSE" }
    );
  return answer as Record<string, unknown> & { comparisons: unknown[] };
}
