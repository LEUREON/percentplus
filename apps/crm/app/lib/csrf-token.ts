import { CRM_CSRF_COOKIE_NAME } from "@bank-scanner/contracts/auth";

// Read for every mutation: another tab may have replaced the session cookie.
export function currentCsrfToken(): string | undefined {
  if (typeof document === "undefined") return undefined;
  for (const part of document.cookie.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== CRM_CSRF_COOKIE_NAME) continue;
    const token = part.slice(separator + 1).trim();
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) return token;
  }
  return undefined;
}
