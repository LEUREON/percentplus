interface ApiErrorBody {
  detail?: string;
  message?: string;
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:4000/api/v1";

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  csrfToken?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  if (csrfToken !== undefined) headers.set("x-csrf-token", csrfToken);
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    credentials: "include",
    headers
  });
  const text = await response.text();
  const body = text.length === 0 ? undefined : (JSON.parse(text) as T | ApiErrorBody);
  if (!response.ok) {
    const error = body as ApiErrorBody | undefined;
    throw new Error(error?.detail ?? error?.message ?? `Ошибка API: ${response.status}`);
  }
  return body as T;
}
