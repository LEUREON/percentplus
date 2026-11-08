import { diagnosticRequestId } from "@bank-scanner/contracts/diagnostics";
import { currentCsrfToken } from "./csrf-token";

interface ApiErrorBody {
  detail?: string | string[];
  message?: string | string[];
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api/v1";

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly requestId?: string
  ) {
    super(message);
  }
}

export class ApiTransportError extends Error {
  constructor(
    readonly kind: "timeout" | "cancelled" | "network" | "invalid_response",
    readonly requestId?: string
  ) {
    super(
      {
        timeout: "Сервер не ответил вовремя. Не удалось подтвердить результат запроса.",
        cancelled: "Ожидание ответа отменено.",
        network: "Не удалось связаться с сервером. Проверьте подключение.",
        invalid_response:
          "Сервер вернул некорректный ответ. Не удалось подтвердить результат запроса."
      }[kind]
    );
    this.name = "ApiTransportError";
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  csrfToken?: string,
  timeoutMs = 15000
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  if (csrfToken !== undefined) headers.set("x-csrf-token", currentCsrfToken() ?? csrfToken);

  const controller = new AbortController();
  let timedOut = false;
  const timeoutTimer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener("abort", abort, { once: true });

  try {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      credentials: "include",
      headers,
      signal: controller.signal
    });
    const requestId = diagnosticRequestId(response.headers?.get("x-request-id"));
    const text = await response.text();
    let body: unknown;
    try {
      body = text.length === 0 ? undefined : JSON.parse(text);
    } catch {
      if (response.ok) throw new ApiTransportError("invalid_response", requestId);
      body = undefined;
    }
    if (!response.ok) {
      const error = body as ApiErrorBody | undefined;
      const message = error?.detail ?? error?.message;
      throw new ApiRequestError(
        (Array.isArray(message) ? message.join("\n") : message) ??
          (text.length > 0 && text.length < 200 ? text : `Ошибка API: ${response.status}`),
        response.status,
        requestId
      );
    }
    return body as T;
  } catch (err) {
    if (controller.signal.aborted) throw new ApiTransportError(timedOut ? "timeout" : "cancelled");
    if (err instanceof TypeError) throw new ApiTransportError("network");
    throw err;
  } finally {
    clearTimeout(timeoutTimer);
    options.signal?.removeEventListener("abort", abort);
  }
}
