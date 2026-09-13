export const COOKIE_CHOICE_KEY = "percentplus:cookie-choice:v1";
export const COOKIE_POLICY_VERSION = "2026-09-12-v2";
export const COOKIE_CHOICE_TTL = 180 * 24 * 60 * 60 * 1000;
export type CookieChoice = {
  version: typeof COOKIE_POLICY_VERSION;
  analytics: boolean;
  advertising: boolean;
  savedAt: number;
};

export function parseCookieChoice(value: string | null, now = Date.now()): CookieChoice | null {
  if (!value) return null;
  try {
    const choice: unknown = JSON.parse(value);
    if (typeof choice !== "object" || choice === null) return null;
    const item = choice as Record<string, unknown>;
    if (
      item.version !== COOKIE_POLICY_VERSION ||
      typeof item.analytics !== "boolean" ||
      typeof item.advertising !== "boolean" ||
      typeof item.savedAt !== "number" ||
      !Number.isFinite(item.savedAt) ||
      item.savedAt > now ||
      now - item.savedAt >= COOKIE_CHOICE_TTL
    )
      return null;
    return item as CookieChoice;
  } catch {
    return null;
  }
}

export function isAnalyticsPage(pathname: string): boolean {
  return /^\/(?:deposits(?:\/[^/]+)?|banks(?:\/[^/]+)?|rates)?\/?$/.test(pathname);
}
