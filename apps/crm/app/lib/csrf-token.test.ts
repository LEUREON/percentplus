import { afterEach, describe, expect, it, vi } from "vitest";
import { currentCsrfToken } from "./csrf-token";

afterEach(() => vi.unstubAllGlobals());

describe("current CRM CSRF token", () => {
  it("supports server rendering without document", () => {
    expect(currentCsrfToken()).toBeUndefined();
  });
  it("reads only the exact cookie name and a valid opaque token", () => {
    const token = "a".repeat(42) + "_";
    vi.stubGlobal("document", {
      cookie: `bank_scanner_crm_csrf_extra=bad; other=1; bank_scanner_crm_csrf=${token}; tail=2`
    });
    expect(currentCsrfToken()).toBe(token);
  });
  it.each(["", "short", "%invalid", "a".repeat(44)])("ignores malformed token %s", (token) => {
    vi.stubGlobal("document", { cookie: `bank_scanner_crm_csrf=${token}` });
    expect(currentCsrfToken()).toBeUndefined();
  });
});
