import { describe, expect, it } from "vitest";

import { assertPasswordPolicy, hashPassword, verifyPassword } from "./password.js";

describe("CRM password hashing", () => {
  it("verifies the password without storing it in clear text", async () => {
    const password = "correct horse battery staple";
    const encoded = await hashPassword(password);

    expect(encoded).not.toContain(password);
    await expect(verifyPassword(password, encoded)).resolves.toBe(true);
    await expect(verifyPassword("wrong password value", encoded)).resolves.toBe(false);
  });

  it("accepts six characters and rejects shorter passwords", async () => {
    expect(() => assertPasswordPolicy("secret")).not.toThrow();
    expect(() => assertPasswordPolicy("tiny")).toThrow();
    await expect(verifyPassword("any long password", "not-a-hash")).resolves.toBe(false);
  });
});
