"use client";

function apiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_BASE_URL !== undefined) {
    return process.env.NEXT_PUBLIC_API_BASE_URL;
  }

  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:4000/api/v1`;
  }

  return "http://127.0.0.1:4000/api/v1";
}
const csrfCookieName = "bank_scanner_customer_csrf";

function csrfToken(): string | undefined {
  for (const part of document.cookie.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === csrfCookieName) return value.join("=");
  }
  return undefined;
}

export class PublicApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export async function publicApiRequest<T>(
  path: string,
  init: RequestInit = {},
  csrf = false
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("content-type", "application/json");
  if (csrf) {
    const token = csrfToken();
    if (token !== undefined) headers.set("x-csrf-token", token);
  }

  const response = await fetch(`${apiBaseUrl()}${path}`, {
    ...init,
    credentials: "include",
    headers
  });

  if (!response.ok) {
    let message = "Не удалось выполнить запрос.";
    try {
      const body = (await response.json()) as { detail?: string; message?: string | string[] };
      if (typeof body.detail === "string") message = body.detail;
      else if (typeof body.message === "string") message = body.message;
    } catch {
      // Use the stable local fallback above.
    }
    throw new PublicApiError(message, response.status);
  }

  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}
