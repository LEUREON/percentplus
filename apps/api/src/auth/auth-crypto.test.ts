import { describe, expect, it } from "vitest";

import {
  constantTimeHashEquals,
  csrfCookie,
  expiredAuthCookies,
  generateOpaqueToken,
  hashOpaqueToken,
  readCookie,
  sessionCookie
} from "./auth-crypto.js";

describe("CRM session primitives", () => {
  it("stores and compares only opaque token hashes", () => {
    const token = generateOpaqueToken();
    const hash = hashOpaqueToken(token);

    expect(token).toHaveLength(43);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(constantTimeHashEquals(token, hash)).toBe(true);
    expect(constantTimeHashEquals(generateOpaqueToken(), hash)).toBe(false);
  });

  it("reads an exact cookie name", () => {
    expect(
      readCookie("other=1; bank_scanner_session=abc.def; tail=2", "bank_scanner_session")
    ).toBe("abc.def");
    expect(readCookie("bank_scanner_session_extra=no", "bank_scanner_session")).toBeUndefined();
  });

  it("creates a scoped secure cookie", () => {
    expect(sessionCookie("token", 3_600, true)).toBe(
      "bank_scanner_session=token; Path=/api/v1/crm; HttpOnly; SameSite=Strict; Max-Age=3600; Secure"
    );
  });

  it("pairs a readable CSRF cookie with the HTTP-only session and clears both on logout", () => {
    expect(csrfCookie("csrf-token", 3600, true)).toBe(
      "bank_scanner_crm_csrf=csrf-token; Path=/; SameSite=Strict; Max-Age=3600; Secure"
    );
    expect(csrfCookie("csrf-token", 3600, false)).not.toContain("Secure");
    expect(expiredAuthCookies(true)).toEqual([
      "bank_scanner_session=; Path=/api/v1/crm; HttpOnly; SameSite=Strict; Max-Age=0; Secure",
      "bank_scanner_crm_csrf=; Path=/; SameSite=Strict; Max-Age=0; Secure"
    ]);
  });
});
