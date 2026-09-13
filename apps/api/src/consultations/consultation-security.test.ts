import { describe, expect, it } from "vitest";

import {
  encodeConsultationCursor,
  maskEmail,
  maskName,
  maskPhone,
  phoneHmac,
  sha256
} from "./consultation-security.js";

describe("consultation security helpers", () => {
  it("uses deterministic one-way hashes", () => {
    expect(sha256("value")).toMatch(/^[0-9a-f]{64}$/);
    expect(phoneHmac("+79990000001", "a-secure-local-key-with-32-characters")).toMatch(
      /^[0-9a-f]{64}$/
    );
  });

  it("masks all direct contact values", () => {
    expect(maskName("Иван")).toBe("И•••");
    expect(maskPhone("+79990000001")).toBe("+7•••••••01");
    expect(maskEmail("test@example.invalid")).toBe("t•••@example.invalid");
  });

  it("creates an opaque cursor", () => {
    const cursor = encodeConsultationCursor(
      new Date("2026-07-31T00:00:00.000Z"),
      "00000000-0000-4000-8000-000000000001"
    );
    expect(cursor).not.toContain("2026-07-31");
  });
});
