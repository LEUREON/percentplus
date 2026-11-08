export type NetworkPhase = "dns" | "connect" | "headers" | "body";

// Deliberately contains no URL, request body or raw upstream error text.
export class AuditRequestError extends Error {
  constructor(
    message: string,
    readonly details: {
      code: string;
      networkPhase?: NetworkPhase;
      timeoutMs?: number;
      elapsedMs?: number;
    }
  ) {
    super(message);
    this.name = "AuditRequestError";
  }
}

export function isModelTimeoutCode(code: string | undefined): boolean {
  return /^(?:REQUEST_TIMEOUT|MODEL_DEADLINE|ETIMEDOUT|UND_ERR_(?:CONNECT|HEADERS|BODY)_TIMEOUT)$/.test(code ?? "");
}

export class AutomationGatewayTimeout extends AuditRequestError {
  constructor(message = "Основная и резервная модели не ответили. Автоматизация повторит проверку после паузы шлюза.") {
    super(message, { code: "AUTOMATION_GATEWAY_TIMEOUT" });
  }
}

export function networkError(
  error: unknown,
  phase: NetworkPhase,
  timeoutMs: number,
  elapsedMs: number,
  aborted: boolean
): AuditRequestError | undefined {
  let code = "";
  let current = error;
  const certificateCodes = new Set([
    "SELF_SIGNED_CERT_IN_CHAIN",
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "UNABLE_TO_GET_ISSUER_CERT",
    "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
    "CERT_HAS_EXPIRED",
    "CERT_NOT_YET_VALID",
    "ERR_TLS_CERT_ALTNAME_INVALID"
  ]);
  const allowed = new Set([
    ...certificateCodes,
    "UND_ERR_CONNECT_TIMEOUT",
    "UND_ERR_HEADERS_TIMEOUT",
    "UND_ERR_BODY_TIMEOUT",
    "UND_ERR_SOCKET",
    "ECONNRESET",
    "ECONNREFUSED",
    "EAI_AGAIN",
    "ENOTFOUND",
    "ETIMEDOUT"
  ]);
  for (let depth = 0; current && typeof current === "object" && depth < 5; depth++) {
    const item = current as { code?: unknown; cause?: unknown };
    if (typeof item.code === "string" && allowed.has(item.code)) {
      code = item.code;
      break;
    }
    current = item.cause;
  }
  if (!code && error instanceof TypeError && error.message === "fetch failed")
    code = "FETCH_FAILED";
  if (!aborted && !code) return undefined;
  if (certificateCodes.has(code))
    return new AuditRequestError(
      `Не удалось проверить сертификат HTTPS сервера (${code}). Проверьте срок действия сертификата и доверенные сертификаты на сервере CRM.`,
      { code, networkPhase: "connect", timeoutMs, elapsedMs }
    );
  const timeout = aborted || code.includes("TIMEOUT") || code === "ETIMEDOUT";
  const networkPhase =
    code === "UND_ERR_CONNECT_TIMEOUT"
      ? "connect"
      : code === "UND_ERR_HEADERS_TIMEOUT"
        ? "headers"
        : code === "UND_ERR_BODY_TIMEOUT"
          ? "body"
          : phase;
  const label = {
    dns: "определения адреса сервера",
    connect: "соединения с сервером",
    headers: "ожидания ответа сервера",
    body: "чтения ответа сервера"
  }[networkPhase];
  return new AuditRequestError(
    timeout
      ? `Истекло время ${label} (${Math.round(elapsedMs / 1000)} с; лимит запроса ${Math.ceil(timeoutMs / 1000)} с).`
      : `Сетевая ошибка на этапе ${label} (${code}).`,
    { code: code || "REQUEST_TIMEOUT", networkPhase, timeoutMs, elapsedMs }
  );
}
