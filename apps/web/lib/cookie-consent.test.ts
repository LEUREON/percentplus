import { describe, expect, it } from "vitest";
import {
  COOKIE_CHOICE_TTL,
  COOKIE_POLICY_VERSION,
  isAnalyticsPage,
  parseCookieChoice
} from "./cookie-consent";

describe("cookie consent", () => {
  const now = 1_800_000_000_000;
  const valid = {
    version: COOKIE_POLICY_VERSION,
    analytics: true,
    advertising: false,
    savedAt: now
  };
  it("preserves independently selected categories", () => {
    expect(parseCookieChoice(JSON.stringify(valid), now)).toEqual(valid);
  });
  it.each([
    null,
    "",
    "broken",
    "null",
    "[]",
    "true",
    JSON.stringify({ ...valid, analytics: "true" }),
    JSON.stringify({ ...valid, version: "old" }),
    JSON.stringify({ ...valid, version: "2026-09-12-v1" }),
    JSON.stringify({ ...valid, savedAt: now + 1 }),
    JSON.stringify({ ...valid, savedAt: now - COOKIE_CHOICE_TTL })
  ])("fails closed for invalid or expired choice: %s", (value) => {
    expect(parseCookieChoice(value, now)).toBeNull();
  });
  it.each(["/", "/deposits", "/deposits/example", "/banks", "/banks/example", "/rates"])(
    "allows catalogue analytics: %s",
    (route) => expect(isAnalyticsPage(route)).toBe(true)
  );
  it.each([
    "/account",
    "/auth",
    "/favorites",
    "/consultation",
    "/financial-selection",
    "/financial-consultation",
    "/privacy",
    "/cookies",
    "/deposits/one/secret"
  ])("excludes sensitive and unknown routes: %s", (route) =>
    expect(isAnalyticsPage(route)).toBe(false)
  );
});
