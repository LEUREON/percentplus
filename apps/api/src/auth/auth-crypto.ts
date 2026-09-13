import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const CRM_SESSION_COOKIE = "bank_scanner_session";

export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function constantTimeHashEquals(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOpaqueToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (cookieHeader === undefined) {
    return undefined;
  }

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");

    if (separator === -1) {
      continue;
    }

    const cookieName = part.slice(0, separator).trim();

    if (cookieName === name) {
      return part.slice(separator + 1).trim();
    }
  }

  return undefined;
}

export function sessionCookie(token: string, maxAgeSeconds: number, secure: boolean): string {
  const secureAttribute = secure ? "; Secure" : "";

  return `${CRM_SESSION_COOKIE}=${token}; Path=/api/v1/crm; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secureAttribute}`;
}

export function expiredSessionCookie(secure: boolean): string {
  return sessionCookie("", 0, secure);
}
