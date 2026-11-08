import { BadRequestException } from "@nestjs/common";
import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";
import type { ParsedDocumentResult } from "./document-parser.service.js";
import type { ClientConnectionConfig } from "./gemini-client.service.js";
import { isModelTimeoutCode } from "./audit-request-error.js";

export function automationModelConfig<T extends ClientConnectionConfig>(config: T) {
  return { ...config, modelTimeoutSeconds: Math.min(config.modelTimeoutSeconds ?? 180, 65),
    maxTransportAttempts: 1 as const };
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

export function documentFallbackConfig(
  primary: ClientConnectionConfig,
  model: string
): ClientConnectionConfig {
  if (
    !["gemini", "gemini_proxy"].includes(primary.provider) ||
    primary.baseUrl?.includes(":generateContent")
  )
    throw new BadRequestException(
      "Для резервной модели нужен Gemini-совместимый шлюз с базовым URL без :generateContent."
    );
  if (model === primary.model?.trim().replace(/^models\//, ""))
    throw new BadRequestException("Резервная модель должна отличаться от основной.");
  return { ...primary, model, maxTransportAttempts: 1 };
}

export function canRetryDocumentAudit(document: ParsedDocumentResult, verdict: AiAuditVerdict) {
  if (document.incomplete || verdict.coverage?.verified || verdict.conditionReview?.changed)
    return false;
  const code = verdict.diagnostics?.code ?? "";
  if (verdict.diagnostics)
    return isModelTimeoutCode(code) || /^(?:GATEWAY_INVALID_JSON|MODEL_INCOMPLETE_ANSWER|MODEL_INVALID_.*)$/.test(code);
  return !!(verdict.coverage?.unverified || verdict.conditionReview?.unverified);
}
