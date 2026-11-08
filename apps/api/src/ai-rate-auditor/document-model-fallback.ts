import { BadRequestException } from "@nestjs/common";
import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";
import type { ParsedDocumentResult } from "./document-parser.service.js";
import type { ClientConnectionConfig } from "./gemini-client.service.js";
import { AuditRequestError, AutomationGatewayTimeout, isModelTimeoutCode } from "./audit-request-error.js";

export const AUTOMATION_MODEL_TIMEOUT_SECONDS = 195;

export function automationModelConfig<T extends ClientConnectionConfig>(config: T) {
  return {
    ...config,
    modelTimeoutSeconds: Math.min(
      config.modelTimeoutSeconds ?? AUTOMATION_MODEL_TIMEOUT_SECONDS,
      AUTOMATION_MODEL_TIMEOUT_SECONDS
    ),
    maxTransportAttempts: 1 as const
  };
}

export interface DocumentModelFallback {
  retry(
    primary: ClientConnectionConfig,
    reason: string,
    primaryTimedOut?: boolean
  ): Promise<ClientConnectionConfig | undefined>;
  active?(): ClientConnectionConfig | undefined;
  inspect(primary: ClientConnectionConfig, document: ParsedDocumentResult): Promise<boolean>;
}

export async function reserveDocumentModel(
  primary: ClientConnectionConfig,
  reserve?: (model?: string) => Promise<void>,
  fallback?: DocumentModelFallback
): Promise<ClientConnectionConfig> {
  const active = fallback?.active?.();
  if (active) await reserve?.(active.model);
  else await reserve?.();
  return active ?? primary;
}

export async function requestWithDocumentFallback<T>(
  primary: ClientConnectionConfig,
  reserve: (model?: string) => Promise<void>,
  fallback: DocumentModelFallback | undefined,
  signal: AbortSignal,
  reason: string,
  request: (config: ClientConnectionConfig) => Promise<T>
): Promise<T> {
  const active = await reserveDocumentModel(primary, reserve, fallback);
  try {
    return await request(active);
  } catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof AuditRequestError) || !isModelTimeoutCode(error.details.code)) throw error;
    if (fallback?.active?.()) throw new AutomationGatewayTimeout();
    const alternate = await fallback?.retry(primary, reason, true);
    if (!alternate) throw error;
    try {
      return await request(alternate);
    } catch (failure) {
      signal.throwIfAborted();
      if (failure instanceof AuditRequestError && isModelTimeoutCode(failure.details.code))
        throw new AutomationGatewayTimeout();
      throw failure;
    }
  }
}

export function documentFallbackConfig(
  primary: ClientConnectionConfig,
  model: string
): ClientConnectionConfig {
  const { reserveBaseUrl, reserveApiKey, ...connection } = primary;
  if (reserveBaseUrl) {
    const reserve = new URL(reserveBaseUrl);
    const primaryOrigin = new URL(primary.baseUrl || "https://generativelanguage.googleapis.com").origin;
    if (reserve.protocol !== "https:" || reserve.origin === primaryOrigin || reserve.username ||
        reserve.password || reserve.search || reserve.hash || reserve.pathname.includes(":generateContent") ||
        !reserveApiKey?.trim()) throw new BadRequestException("Проверьте адрес и ключ отдельного резервного шлюза.");
    return { ...connection, provider: reserve.origin === "https://generativelanguage.googleapis.com" ? "gemini" : "gemini_proxy",
      baseUrl: reserve.href, apiKey: reserveApiKey, model, maxTransportAttempts: 1 };
  }
  if (
    !["gemini", "gemini_proxy"].includes(primary.provider) ||
    primary.baseUrl?.includes(":generateContent")
  )
    throw new BadRequestException(
      "Для резервной модели нужен Gemini-совместимый шлюз с базовым URL без :generateContent."
    );
  if (model === primary.model?.trim().replace(/^models\//, ""))
    throw new BadRequestException("Резервная модель должна отличаться от основной.");
  return { ...connection, model, maxTransportAttempts: 1 };
}

export function canRetryDocumentAudit(document: ParsedDocumentResult, verdict: AiAuditVerdict) {
  if (document.incomplete || verdict.coverage?.verified || verdict.conditionReview?.changed)
    return false;
  const code = verdict.diagnostics?.code ?? "";
  if (verdict.diagnostics)
    return isModelTimeoutCode(code) || /^(?:GATEWAY_INVALID_JSON|MODEL_INCOMPLETE_ANSWER|MODEL_INVALID_.*)$/.test(code);
  return !!(verdict.coverage?.unverified || verdict.conditionReview?.unverified);
}
