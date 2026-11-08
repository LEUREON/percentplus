export const DIAGNOSTICS_SCHEMA = "procentplus-diagnostic-v1";

export function diagnosticRequestId(value: unknown): string | undefined {
  return typeof value === "string" &&
    /^(?:catalog-auto-)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : undefined;
}

export function diagnosticDigest(value: unknown): string | undefined {
  return typeof value === "string" && /^\d{1,16}(?:@[A-Z]\d{1,6})?$/.test(value)
    ? value
    : undefined;
}

export function diagnosticRoute(value: unknown): string | undefined {
  return typeof value === "string" && /^\/[A-Za-z0-9_/:.\[\]()-]{0,199}$/.test(value)
    ? value
    : undefined;
}

const errorNames = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "SyntaxError",
  "AbortError",
  "TimeoutError",
  "AuditRequestError",
  "SourceCollectionError",
  "BudgetReached",
  "DocumentModelAnswerError",
  "BadRequestException",
  "ForbiddenException",
  "ConflictException",
  "ServiceUnavailableException"
]);
const errorCodes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "MODEL_DEADLINE",
  "REQUEST_TIMEOUT",
  "AUTOMATION_GATEWAY_TIMEOUT",
  "UND_ERR_SOCKET",
  "23505",
  "40001",
  "40P01",
  "53300",
  "57014",
  "57P01"
]);

export function diagnosticErrorType(value: unknown): string | undefined {
  return typeof value === "string" && (errorNames.has(value) || value === "UnknownError")
    ? value
    : undefined;
}

export function diagnosticErrorCode(value: unknown): string | undefined {
  return typeof value === "string" && (errorCodes.has(value) || /^HTTP_[45]\d{2}$/.test(value))
    ? value
    : undefined;
}

export function diagnosticError(value: unknown): { errorType: string; errorCode?: string } {
  if (!(value instanceof Error)) return { errorType: "UnknownError" };
  const cause = value.cause instanceof Error ? value.cause : undefined;
  const failure = value as Error & { code?: unknown; details?: { code?: unknown } };
  const code =
    failure.code ??
    failure.details?.code ??
    (cause as (Error & { code?: unknown }) | undefined)?.code;
  const errorCode = diagnosticErrorCode(code);
  return {
    errorType: diagnosticErrorType(value.name) ?? "Error",
    ...(errorCode ? { errorCode } : {})
  };
}
