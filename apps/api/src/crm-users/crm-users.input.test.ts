import { describe, expect, it } from "vitest";

import {
  parseRoleMutation,
  parseUserCreate,
  parseUserListQuery,
  parseUserPatch
} from "./crm-users.input.js";

describe("CRM user input", () => {
  it("normalizes a valid employee", () => {
    expect(
      parseUserCreate({
        displayName: " Мария Тестовая ",
        email: " MARIA@EXAMPLE.INVALID ",
        password: "local-password-123",
        roleCodes: ["financial_consultant"]
      })
    ).toMatchObject({ displayName: "Мария Тестовая", email: "maria@example.invalid" });
  });

  it("accepts a six-character temporary password", () => {
    expect(
      parseUserCreate({
        displayName: "Test",
        email: "test@example.invalid",
        password: "123456",
        roleCodes: ["financial_consultant"]
      })
    ).toMatchObject({ password: "123456" });
  });

  it("normalizes a custom role with explicit permissions", () => {
    expect(
      parseUserCreate({
        displayName: " Мария Тестовая ",
        email: " MARIA@EXAMPLE.INVALID ",
        password: "local-password-123",
        permissionCodes: ["catalog.product.write", "catalog.read"],
        roleName: " Редактор вкладов "
      })
    ).toMatchObject({
      permissionCodes: ["catalog.product.write", "catalog.read"],
      roleName: "Редактор вкладов"
    });
  });

  it("rejects weak passwords, duplicate roles and unknown fields", () => {
    expect(() =>
      parseUserCreate({
        displayName: "Test",
        email: "test@example.invalid",
        password: "short",
        roleCodes: ["financial_consultant"]
      })
    ).toThrow();
    expect(() =>
      parseUserCreate({
        displayName: "Test",
        email: "test@example.invalid",
        password: "local-password-123",
        roleCodes: ["analyst", "analyst"]
      })
    ).toThrow();
    expect(() => parseUserPatch({ revision: "1", unknown: true })).toThrow();
    expect(() =>
      parseUserCreate({
        displayName: "Test",
        email: "test@example.invalid",
        password: "local-password-123",
        permissionCodes: ["catalog.read", "catalog.read"],
        roleName: "Редактор"
      })
    ).toThrow();
  });

  it("requires an actual patch", () => {
    expect(() => parseUserPatch({ revision: "1" })).toThrow();
  });

  it("parses role mutations and list filters", () => {
    expect(parseRoleMutation({ revision: "3", roleCode: "catalog_editor" })).toEqual({
      revision: 3n,
      roleCode: "catalog_editor"
    });
    expect(parseUserListQuery({ limit: "25", status: "active" })).toMatchObject({
      limit: 25,
      status: "active"
    });
  });
});
