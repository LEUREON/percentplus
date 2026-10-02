interface ApiErrorBody {
  detail?: string;
  message?: string;
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api/v1";

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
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
  if (csrfToken !== undefined) headers.set("x-csrf-token", csrfToken);

  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => controller.abort(), timeoutMs);
  if (options.signal) {
    options.signal.addEventListener("abort", () => controller.abort());
  }

  try {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      credentials: "include",
      headers,
      signal: controller.signal
    });
    const text = await response.text();
    let body: unknown;
    try {
      body = text.length === 0 ? undefined : JSON.parse(text);
    } catch {
      body = undefined;
    }
    if (!response.ok) {
      const error = body as ApiErrorBody | undefined;
      throw new ApiRequestError(
        error?.detail ?? error?.message ?? (text.length > 0 && text.length < 200 ? text : `Ошибка API: ${response.status}`),
        response.status
      );
    }
    return body as T;
  } finally {
    clearTimeout(timeoutTimer);
  }
}
