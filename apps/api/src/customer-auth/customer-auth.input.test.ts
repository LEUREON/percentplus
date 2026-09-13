import { describe, expect, it } from "vitest";

import {
  parseCustomerAvatarUpload,
  parseCustomerLogin,
  parseCustomerPasswordUpdate,
  parseCustomerProfileUpdate,
  parseCustomerRegistration
} from "./customer-auth.input.js";

describe("customer auth input", () => {
  it("normalizes a registration", () => {
    expect(
      parseCustomerRegistration({
        displayName: "  Вячеслав  ",
        email: "  USER@Example.COM ",
        password: "correct horse battery staple"
      })
    ).toEqual({
      displayName: "Вячеслав",
      email: "user@example.com",
      password: "correct horse battery staple"
    });
  });

  it("rejects weak credentials", () => {
    expect(() => parseCustomerLogin({ email: "invalid", password: "short" })).toThrow();
    expect(() =>
      parseCustomerRegistration({
        displayName: "A",
        email: "user@example.com",
        password: "correct horse battery staple"
      })
    ).toThrow();
  });

  it("accepts a six-character password", () => {
    expect(
      parseCustomerRegistration({
        displayName: "Вячеслав",
        email: "user@example.com",
        password: "secret"
      })
    ).toMatchObject({ password: "secret" });
  });

  it("normalizes a profile update", () => {
    expect(
      parseCustomerProfileUpdate({ displayName: "  Анна  ", email: " USER@Example.COM " })
    ).toEqual({ displayName: "Анна", email: "user@example.com" });
  });

  it("requires a stronger new password", () => {
    expect(() =>
      parseCustomerPasswordUpdate({ currentPassword: "secret", newPassword: "short" })
    ).toThrow();
    expect(
      parseCustomerPasswordUpdate({ currentPassword: "secret", newPassword: "new-secret" })
    ).toEqual({ currentPassword: "secret", newPassword: "new-secret" });
  });

  it("accepts a small supported avatar payload", () => {
    expect(
      parseCustomerAvatarUpload({
        dataBase64: Buffer.from("avatar").toString("base64"),
        fileName: "avatar.png",
        mimeType: "image/png"
      })
    ).toMatchObject({ fileName: "avatar.png", mimeType: "image/png" });
  });
});
