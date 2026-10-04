import { Injectable, Logger } from "@nestjs/common";
import type {
  AiAuditorProvider,
  AiAuditVerdict,
  TestConnectionRequest,
  TestConnectionResponse
} from "@bank-scanner/contracts/ai-rate-auditor";
import type { ParsedDocumentResult } from "./document-parser.service.js";

export interface DepositAuditContext {
  bankName: string;
  productName: string;
  currentRate: number | null;
  minAmount?: string | null | undefined;
  minTermDays?: number | null | undefined;
  maxTermDays?: number | null | undefined;
  customPrompt?: string | undefined;
  defaultPrompt?: string | undefined;
}

export interface ClientConnectionConfig {
  provider: AiAuditorProvider;
  apiKey: string;
  baseUrl?: string;
  model?: string;
  temperature?: number;
}

export function resolveOpenAiEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  if (clean.endsWith("/chat/completions")) {
    return clean;
  }
  if (clean.endsWith("/v1")) {
    return `${clean}/chat/completions`;
  }
  return `${clean}/v1/chat/completions`;
}

export function resolveGeminiEndpoint(baseUrl: string, model: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  if (clean.includes(":generateContent")) {
    return clean;
  }
  if (clean.endsWith("/v1beta") || clean.endsWith("/v1")) {
    return `${clean}/models/${encodeURIComponent(model)}:generateContent`;
  }
  return `${clean}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

@Injectable()
export class GeminiClientService {
  private readonly logger = new Logger(GeminiClientService.name);

  /**
   * Test API connectivity with the given credentials and model
   */
  async testConnection(req: TestConnectionRequest): Promise<TestConnectionResponse> {
    const startTime = Date.now();
    const model = req.model.trim() || "gemini-2.0-flash";
    const apiKey = req.apiKey.trim();
    const baseUrl = req.baseUrl.trim() || "https://generativelanguage.googleapis.com";

    this.logger.log(`Testing connection to provider: ${req.provider}, baseUrl: ${baseUrl}, model: ${model}`);

    try {
      if (req.provider === "openai_compatible") {
        const endpoint = resolveOpenAiEndpoint(baseUrl);

        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model,
            messages: [
              {
                role: "user",
                content: "Ping. Ответь строго JSON: {\"status\":\"ok\",\"model\":\"" + model + "\"}"
              }
            ],
            temperature: 0.1,
            max_tokens: 100
          })
        });

        if (!res.ok) {
          const errText = await res.text();
          return {
            success: false,
            message: `Ошибка шлюза: HTTP ${res.status}`,
            latencyMs: Date.now() - startTime,
            error: errText.slice(0, 500)
          };
        }

        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const content = data.choices?.[0]?.message?.content ?? "";
        return {
          success: true,
          message: "Шлюз OpenAI-совместимого формата ответил успешно",
          latencyMs: Date.now() - startTime,
          modelDetails: content.slice(0, 200)
        };
      }

      // Gemini native or Gemini proxy
      // endpoint: ${baseUrl}/v1beta/models/${model}:generateContent
      const url = resolveGeminiEndpoint(baseUrl, model);
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
          Authorization: `Bearer ${apiKey}` // Some proxies accept Bearer
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: "Ping. Ответь строго JSON: {\"status\":\"ok\",\"model\":\"" + model + "\"}"
                }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json"
          }
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        return {
          success: false,
          message: `Ошибка Gemini API: HTTP ${res.status}`,
          latencyMs: Date.now() - startTime,
          error: errText.slice(0, 500)
        };
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

      return {
        success: true,
        message: "Подключение к Gemini успешно проверено",
        latencyMs: Date.now() - startTime,
        modelDetails: text.slice(0, 200)
      };
    } catch (err) {
      return {
        success: false,
        message: "Не удалось подключиться к серверу",
        latencyMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  /**
   * Audit deposit rate using the AI model
   */
  async auditDepositRate(
    config: ClientConnectionConfig,
    context: DepositAuditContext,
    doc: ParsedDocumentResult,
    sourceName: string,
    sourceType: "url" | "file" | "text"
  ): Promise<AiAuditVerdict> {
    const startTime = Date.now();
    const model = (config.model || "gemini-2.0-flash").trim();
    const apiKey = config.apiKey.trim();
    const baseUrl = (config.baseUrl || "https://generativelanguage.googleapis.com")
      .trim()
      .replace(/\/+$/, "");

    if (!apiKey) {
      return {
        status: "error",
        detectedRate: null,
        currentRate: context.currentRate,
        difference: null,
        confidence: "low",
        summary: "API ключ не настроен в настройках ИИ анализа",
        sourceQuote: "",
        conditionsFound: "",
        recommendation: "Укажите действующий API ключ в настройках",
        sourceType,
        sourceName,
        checkedAt: new Date().toISOString(),
        durationMs: 0,
        error: "API key is missing"
      };
    }

    const systemInstruction = `Ты — строгий финансовый аудитор банковских вкладов в Российской Федерации.
Твоя цель — проверить соответствие процентной ставки вклада в нашей базе данных официальным тарифам банка.

ВАЖНЫЕ ПРАВИЛА:
1. Ищи реальную базовую или актуальную процентную ставку по вкладу (годовых, в процентах).
2. Не ведись на маркетинговые уловки вроде "ставка ДО 22%", если эта ставка действует только при платных подписках или первый месяц.
3. Обязательно учитывай индивидуальные инструкции пользователя (если указаны).
4. Верни ответ СТРОГО в формате JSON по следующей схеме:
{
  "status": "matched" | "mismatch" | "error",
  "detectedRate": number | null (например, 16.5),
  "difference": number | null (разница между detectedRate и текущей ставкой в базе),
  "confidence": "high" | "medium" | "low",
  "summary": "Краткий вывод: подтверждена ли ставка или найдено расхождение",
  "sourceQuote": "Точная цитата из текста документа, где указана ставка и условия",
  "conditionsFound": "Кратко найденные условия (срок, сумма, ограничения)",
  "recommendation": "Рекомендация: обновить ставку в базе, оставить без изменений или проверить вручную"
}`;

    const userPromptText = `
ДАННЫЕ ИЗ НАШЕЙ БАЗЫ ДАННЫХ:
- Банк: ${context.bankName}
- Название вклада: ${context.productName}
- Текущая ставка в нашей базе: ${context.currentRate !== null ? `${context.currentRate}%` : "не указана"}
${context.minTermDays ? `- Срок: от ${context.minTermDays} до ${context.maxTermDays ?? context.minTermDays} дней` : ""}
${context.minAmount ? `- Мин. сумма: ${context.minAmount} ₽` : ""}

${context.customPrompt ? `ИНДИВИДУАЛЬНЫЕ ИНСТРУКЦИИ ДЛЯ ЭТОГО ВКЛАДА:\n${context.customPrompt}\n` : ""}

ДОКУМЕНТ / ТАРИФЫ БАНКА ДЛЯ АНАЛИЗА:
${doc.text.slice(0, 30000)}
`;

    try {
      let rawResponse = "";

      if (config.provider === "openai_compatible") {
        const endpoint = resolveOpenAiEndpoint(baseUrl);

        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: systemInstruction },
              { role: "user", content: userPromptText }
            ],
            temperature: config.temperature ?? 0.1,
            response_format: { type: "json_object" }
          })
        });

        if (!res.ok) {
          throw new Error(`Шлюз вернул ошибку HTTP ${res.status}: ${await res.text()}`);
        }

        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        rawResponse = json.choices?.[0]?.message?.content ?? "";
      } else {
        // Gemini Native or Proxy
        const url = resolveGeminiEndpoint(baseUrl, model);
        const parts: Array<Record<string, unknown>> = [];

        // If PDF base64 is available and reasonably sized (< 15MB), send directly as inlineData!
        if (doc.format === "pdf" && doc.pdfBase64 && doc.pdfBase64.length < 20_000_000) {
          parts.push({
            inlineData: {
              mimeType: "application/pdf",
              data: doc.pdfBase64
            }
          });
        }

        parts.push({
          text: `${systemInstruction}\n\n${userPromptText}`
        });

        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: config.temperature ?? 0.1,
              responseMimeType: "application/json"
            }
          })
        });

        if (!res.ok) {
          throw new Error(`Gemini API вернул ошибку HTTP ${res.status}: ${await res.text()}`);
        }

        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        rawResponse = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      }

      // Parse JSON from response
      const parsed = this.safeParseVerdictJson(rawResponse, context.currentRate);

      return {
        status: parsed.status,
        detectedRate: parsed.detectedRate,
        currentRate: context.currentRate,
        difference: parsed.difference,
        confidence: parsed.confidence,
        summary: parsed.summary,
        sourceQuote: parsed.sourceQuote,
        conditionsFound: parsed.conditionsFound,
        recommendation: parsed.recommendation,
        rawResponse,
        sourceType,
        sourceName,
        checkedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime
      };
    } catch (err) {
      this.logger.error(`Error during rate audit: ${err instanceof Error ? err.message : String(err)}`);
      return {
        status: "error",
        detectedRate: null,
        currentRate: context.currentRate,
        difference: null,
        confidence: "low",
        summary: `Ошибка проверки: ${err instanceof Error ? err.message : String(err)}`,
        sourceQuote: "",
        conditionsFound: "",
        recommendation: "Проверьте доступность ссылки или документа",
        sourceType,
        sourceName,
        checkedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  private safeParseVerdictJson(
    raw: string,
    currentRate: number | null
  ): {
    status: "matched" | "mismatch" | "error";
    detectedRate: number | null;
    difference: number | null;
    confidence: "high" | "medium" | "low";
    summary: string;
    sourceQuote: string;
    conditionsFound: string;
    recommendation: string;
  } {
    try {
      // Clean possible markdown code fences
      let cleaned = raw.trim();
      if (cleaned.startsWith("```")) {
        cleaned = cleaned.replace(/^```[a-z]*\s*/i, "").replace(/\s*```$/, "");
      }

      // Find first '{' and last '}'
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace !== -1) {
        cleaned = cleaned.substring(firstBrace, lastBrace + 1);
      }

      const obj = JSON.parse(cleaned) as Record<string, unknown>;

      let detectedRate: number | null = null;
      if (typeof obj.detectedRate === "number") {
        detectedRate = obj.detectedRate;
      } else if (typeof obj.detectedRate === "string") {
        const num = parseFloat(obj.detectedRate.replace(",", "."));
        if (!isNaN(num)) detectedRate = num;
      }

      let diff: number | null = null;
      if (detectedRate !== null && currentRate !== null) {
        diff = Math.round((detectedRate - currentRate) * 100) / 100;
      }

      let status: "matched" | "mismatch" | "error" = "matched";
      if (detectedRate === null) {
        status = "error";
      } else if (currentRate !== null && Math.abs(detectedRate - currentRate) > 0.05) {
        status = "mismatch";
      }

      const confidence =
        obj.confidence === "high" || obj.confidence === "medium" || obj.confidence === "low"
          ? obj.confidence
          : "medium";

      return {
        status,
        detectedRate,
        difference: diff,
        confidence,
        summary: String(obj.summary || (status === "matched" ? "Ставка подтверждена" : "Найдено расхождение")),
        sourceQuote: String(obj.sourceQuote || ""),
        conditionsFound: String(obj.conditionsFound || ""),
        recommendation: String(
          obj.recommendation || (status === "matched" ? "Оставить без изменений" : "Рекомендуется обновить")
        )
      };
    } catch {
      return {
        status: "error",
        detectedRate: null,
        difference: null,
        confidence: "low",
        summary: "Модель вернула некорректный формат ответа",
        sourceQuote: raw.slice(0, 200),
        conditionsFound: "",
        recommendation: "Проверьте логи"
      };
    }
  }
}
