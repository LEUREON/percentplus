import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GeminiClientService,
  parseVerdict,
  resolveGeminiEndpoint,
  resolveOpenAiEndpoint
} from "./gemini-client.service.js";
import { safeHttp } from "./safe-http.js";
vi.mock("./safe-http.js", () => ({ safeHttp: vi.fn() }));
const modelAnswer = {
  status: "matched",
  detectedRate: 16.5,
  confidence: "high",
  summary: "Совпадает",
  sourceQuote: "Ставка 16,5% годовых",
  conditionsFound: "181 день",
  recommendation: "Оставить"
};
const doc = {
  text: "Тариф по вкладу: Ставка 16,5% годовых на 181 день.",
  format: "text" as const,
  rawBytesSize: 60,
  extractedLength: 60,
  tablesFound: 0
};
const config = { provider: "gemini" as const, apiKey: "secret-key", model: "gemini-3.8-flash" };
const context = {
  bankName: "Банк",
  productName: "Вклад",
  currentRate: 16.5,
  defaultPrompt: "ОБЩИЙ ПРОМПТ",
  customPrompt: "ЛИЧНЫЙ ПРОМПТ"
};
function response(json: unknown, status = 200) {
  return { status, headers: new Headers(), buffer: Buffer.from(JSON.stringify(json)) };
}
function native(text = JSON.stringify(modelAnswer)) {
  return response({
    candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 }
  });
}
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});
describe("verdict validation", () => {
  it("computes comparison locally and verifies the source", () => {
    expect(parseVerdict(JSON.stringify(modelAnswer), 16, doc.text, false)).toMatchObject({
      status: "mismatch",
      difference: 0.5
    });
  });
  it.each([
    { detectedRate: null },
    { status: "error" },
    { status: "mismatch" },
    { confidence: "low" },
    { confidence: "medium" },
    { sourceQuote: "Придуманная ставка 16,5%" }
  ])("does not confirm uncertain or unsupported answers %j", (patch) => {
    expect(
      parseVerdict(JSON.stringify({ ...modelAnswer, ...patch }), 16.5, doc.text, false).status
    ).toBe("error");
  });
  it("never marks an unknown catalogue rate as matched", () => {
    expect(parseVerdict(JSON.stringify(modelAnswer), null, doc.text, false).status).toBe("error");
  });
  it.each(["16.5 garbage", -1, 101, {}, undefined])("rejects invalid numeric rate %s", (rate) => {
    expect(() =>
      parseVerdict(JSON.stringify({ ...modelAnswer, detectedRate: rate }), 16.5, doc.text, false)
    ).toThrow();
  });
});
describe("gateway", () => {
  const client = new GeminiClientService();
  it("uses both prompts, bounds output and accounts for thinking tokens at x4", async () => {
    vi.mocked(safeHttp).mockResolvedValue(native());
    const verdict = await client.auditDepositRate(config, context, doc, "rates", "file");
    expect(verdict).toMatchObject({
      status: "matched",
      usage: { inputTokens: 100, outputTokens: 25, weightedTokens: 200 }
    });
    const body = JSON.parse(vi.mocked(safeHttp).mock.calls[0]![1]!.body!);
    expect(body.contents[0].parts[0].text).toContain("ОБЩИЙ ПРОМПТ");
    expect(body.contents[0].parts[0].text).toContain("ЛИЧНЫЙ ПРОМПТ");
    expect(body.generationConfig.maxOutputTokens).toBe(8192);
    expect(body.generationConfig.temperature).toBeUndefined();
    expect(body.generationConfig.thinkingConfig.thinkingLevel).toBe("medium");
    expect(body.systemInstruction).toBeDefined();
  });
  it("retries 429 but never exposes gateway response bodies or retries 401", async () => {
    vi.useFakeTimers();
    vi.mocked(safeHttp).mockResolvedValueOnce(response({}, 429)).mockResolvedValueOnce(native());
    const pending = client.auditDepositRate(config, context, doc, "rates", "file");
    await vi.runAllTimersAsync();
    expect((await pending).status).toBe("matched");
    expect(safeHttp).toHaveBeenCalledTimes(2);
    vi.mocked(safeHttp)
      .mockClear()
      .mockResolvedValue(response({ key: "secret-key" }, 401));
    const error = await client.auditDepositRate(config, context, doc, "rates", "file");
    expect(safeHttp).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error)).not.toContain("secret-key");
  });
  it("rejects truncated output and retains token usage for invalid JSON", async () => {
    vi.mocked(safeHttp).mockResolvedValue(
      response({ candidates: [{ finishReason: "MAX_TOKENS" }] })
    );
    expect((await client.auditDepositRate(config, context, doc, "rates", "file")).status).toBe(
      "error"
    );
    vi.mocked(safeHttp).mockResolvedValue(native("not json"));
    expect(await client.auditDepositRate(config, context, doc, "rates", "file")).toMatchObject({
      status: "error",
      usage: { weightedTokens: 200 }
    });
  });
  it.each([
    ["MAX_TOKENS", "2048 токенов (MAX_TOKENS)"],
    ["SAFETY", "заблокировал ответ (SAFETY)"],
    ["RECITATION", "заблокировал ответ (RECITATION)"],
    ["MALFORMED_FUNCTION_CALL", "вызов инструмента"],
    [undefined, "причина отсутствует или неизвестна"],
    ["secret-key", "причина отсутствует или неизвестна"]
  ])(
    "reports the actual finish reason %s and preserves spending without retry",
    async (reason, message) => {
      vi.mocked(safeHttp).mockResolvedValue(
        response({
          candidates: [{ finishReason: reason }],
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 }
        })
      );
      const verdict = await client.auditDepositRate(
        { ...config, maxOutputTokens: 2048 },
        context,
        doc,
        "rates",
        "file"
      );
      expect(verdict.error).toContain(message);
      expect(verdict.usage?.weightedTokens).toBe(200);
      expect(verdict.detectedRate).toBeNull();
      expect(safeHttp).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(verdict)).not.toContain("secret-key");
    }
  );
  it("distinguishes OpenAI-compatible token limit from content filtering", async () => {
    vi.mocked(safeHttp).mockResolvedValue(
      response({
        choices: [{ finish_reason: "length" }],
        usage: { prompt_tokens: 10, completion_tokens: 20 }
      })
    );
    const result = await client.auditDepositRate(
      { ...config, provider: "openai_compatible", maxOutputTokens: 4096 },
      context,
      doc,
      "rates",
      "file"
    );
    expect(result.error).toContain("4096 токенов (length)");
    expect(result.usage?.weightedTokens).toBe(90);
    expect(safeHttp).toHaveBeenCalledTimes(1);
  });
  it("reports Gemini prompt blocking when no candidate is returned", async () => {
    vi.mocked(safeHttp).mockResolvedValue(response({ promptFeedback: { blockReason: "SAFETY" } }));
    const result = await client.auditDepositRate(config, context, doc, "rates", "file");
    expect(result.error).toContain("заблокировал ответ (SAFETY)");
    expect(safeHttp).toHaveBeenCalledTimes(1);
  });
  it("does not silently truncate a large document", async () => {
    expect(
      (
        await client.auditDepositRate(
          { ...config, maxInputChars: 20 },
          context,
          doc,
          "rates",
          "file"
        )
      ).status
    ).toBe("error");
    expect(safeHttp).not.toHaveBeenCalled();
  });
  it("does not send scanned PDFs as empty text to an incompatible gateway", async () => {
    expect(
      (
        await client.auditDepositRate(
          { ...config, provider: "openai_compatible" },
          context,
          {
            ...doc,
            text: "",
            format: "pdf",
            inlineData: { mimeType: "application/pdf", data: "abcd" }
          },
          "scan.pdf",
          "file"
        )
      ).status
    ).toBe("error");
    expect(safeHttp).not.toHaveBeenCalled();
  });
  it("builds gateway endpoints without duplicate versions", () => {
    expect(resolveOpenAiEndpoint("https://example.org/openai/v1/")).toBe(
      "https://example.org/openai/v1/chat/completions"
    );
    expect(
      resolveGeminiEndpoint("https://example.org/google/v1beta", "models/gemini-3.8-flash")
    ).toBe("https://example.org/google/v1beta/models/gemini-3.8-flash:generateContent");
  });
});

describe("structured multi-source analysis", () => {
  it("compares every target and attaches multiple PDF sources in one request", async () => {
    const targets = [
      {
        id: "rate",
        label: "Базовая",
        kind: "base_rate" as const,
        unit: "percent" as const,
        before: 10,
        context: "181 день"
      }
    ];
    vi.mocked(safeHttp).mockResolvedValue(
      native(
        JSON.stringify({
          complete: true,
          summary: "Ставка снизилась",
          comparisons: [
            {
              targetId: "rate",
              after: 9,
              status: "mismatch",
              confidence: "high",
              comparable: true,
              sourceId: "S2",
              sourceQuote: "Базовая ставка 9%"
            }
          ],
          discoveries: []
        })
      )
    );
    const result = await new GeminiClientService().auditDepositRate(
      config,
      { ...context, auditTargets: targets },
      {
        ...doc,
        documents: [
          {
            id: "S1",
            document: {
              ...doc,
              format: "pdf",
              inlineData: { mimeType: "application/pdf", data: "Zmlyc3Q=" }
            }
          },
          {
            id: "S2",
            document: {
              ...doc,
              text: "Базовая ставка 9%",
              format: "pdf",
              inlineData: { mimeType: "application/pdf", data: "c2Vjb25k" }
            }
          }
        ]
      },
      "bank page",
      "url"
    );
    expect(result).toMatchObject({
      status: "mismatch",
      coverage: { total: 1, changed: 1, verified: 1 },
      comparisons: [{ before: 10, after: 9, sourceId: "S2" }]
    });
    const body = JSON.parse(vi.mocked(safeHttp).mock.calls[0]![1]!.body!);
    expect(
      body.contents[0].parts.filter((p: Record<string, unknown>) => p.inlineData)
    ).toHaveLength(2);
  });
  it("rejects scalar-only answers when catalogue contains comparison targets", async () => {
    vi.mocked(safeHttp).mockResolvedValue(native());
    const result = await new GeminiClientService().auditDepositRate(
      config,
      {
        ...context,
        auditTargets: [
          {
            id: "base",
            label: "Базовая",
            kind: "base_rate",
            unit: "percent",
            before: 16.5,
            context: ""
          }
        ]
      },
      doc,
      "rates",
      "file"
    );
    expect(result.status).toBe("error");
    expect(result.summary).toContain("по пунктам");
    expect(result.usage?.inputTokens).toBe(100);
  });
});

it("reports input size and source IDs before any paid request when the limit is exceeded", async () => {
  const largeDoc = { ...doc, text: "Полные условия тарифа. ".repeat(1000) };
  const verdict = await new GeminiClientService().auditDepositRate(
    { ...config, maxInputChars: 1000 },
    context,
    largeDoc,
    "official document",
    "file"
  );
  expect(verdict.status).toBe("error");
  expect(verdict.summary).toContain("при лимите 1 000");
  expect(verdict.summary).toContain("S1:");
  expect(verdict.summary).toContain("запрос модели не отправлен");
  expect(safeHttp).not.toHaveBeenCalled();
  expect(largeDoc.text.endsWith("Полные условия тарифа. ")).toBe(true);
});
