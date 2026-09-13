import { BadRequestException } from "@nestjs/common";

interface UserCreateBaseInput {
  displayName: string;
  email: string;
  password: string;
}

export type UserCreateInput = UserCreateBaseInput &
  ({ permissionCodes: string[]; roleName: string } | { roleCodes: string[] });

export interface UserPatchInput {
  displayName?: string | undefined;
  email?: string | undefined;
  revision: bigint;
  status?: "active" | "blocked" | undefined;
}

export interface UserListQuery {
  cursor?: { publicId: string; updatedAt: Date } | undefined;
  limit: number;
  status?: "active" | "archived" | "blocked" | undefined;
}

export interface RoleMutationInput {
  revision: bigint;
  roleCode: string;
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publicIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const roleCodePattern = /^[a-z][a-z0-9_]*$/;
const permissionCodePattern = /^[a-z][a-z0-9_.]*$/;
const statuses = new Set(["active", "archived", "blocked"]);

function invalid(detail: string): never {
  throw new BadRequestException({
    detail,
    status: 400,
    title: "Invalid CRM request",
    type: "about:blank"
  });
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return invalid("The request body must be a JSON object.");
  }
  return value as Record<string, unknown>;
}

function exactKeys(body: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    invalid(`Unknown field: "${unknown[0]}".`);
  }
}

function requiredString(body: Record<string, unknown>, field: string, maximum: number): string {
  const value = body[field];
  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > maximum) {
    return invalid(`Field "${field}" must contain from 1 to ${maximum} characters.`);
  }
  return value.trim();
}

function revision(body: Record<string, unknown>): bigint {
  const value = body.revision;
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) {
    return invalid('Field "revision" must be a positive integer encoded as a string.');
  }
  return BigInt(value);
}

function email(body: Record<string, unknown>): string {
  const value = requiredString(body, "email", 320).toLowerCase();
  if (!emailPattern.test(value)) {
    return invalid('Field "email" must be a valid email address.');
  }
  return value;
}

function roleCode(value: unknown): string {
  if (typeof value !== "string" || !roleCodePattern.test(value)) {
    return invalid("Role code is invalid.");
  }
  return value;
}

function permissionCode(value: unknown): string {
  if (typeof value !== "string" || !permissionCodePattern.test(value)) {
    return invalid("Permission code is invalid.");
  }
  return value;
}

export function parsePublicId(value: string): string {
  if (!publicIdPattern.test(value)) {
    return invalid("Path publicId must be a UUID.");
  }
  return value;
}

export function parseUserCreate(value: unknown): UserCreateInput {
  const body = record(value);
  exactKeys(body, ["displayName", "email", "password", "permissionCodes", "roleCodes", "roleName"]);
  const password = requiredString(body, "password", 128);
  if (password.length < 6) {
    return invalid('Field "password" must contain from 6 to 128 characters.');
  }
  const base = {
    displayName: requiredString(body, "displayName", 200),
    email: email(body),
    password
  };
  const hasCustomRole = body.roleName !== undefined || body.permissionCodes !== undefined;
  if (hasCustomRole) {
    if (body.roleCodes !== undefined) {
      return invalid('Fields "roleCodes" and "roleName" cannot be used together.');
    }
    if (
      !Array.isArray(body.permissionCodes) ||
      body.permissionCodes.length < 1 ||
      body.permissionCodes.length > 32
    ) {
      return invalid('Field "permissionCodes" must contain from 1 to 32 permissions.');
    }
    const permissionCodes = body.permissionCodes.map(permissionCode);
    if (new Set(permissionCodes).size !== permissionCodes.length) {
      return invalid('Field "permissionCodes" must not contain duplicates.');
    }
    return {
      ...base,
      permissionCodes: [...permissionCodes].sort(),
      roleName: requiredString(body, "roleName", 100)
    };
  }
  if (!Array.isArray(body.roleCodes) || body.roleCodes.length < 1 || body.roleCodes.length > 8) {
    return invalid('Field "roleCodes" must contain from 1 to 8 roles.');
  }
  const roleCodes = body.roleCodes.map(roleCode);
  if (new Set(roleCodes).size !== roleCodes.length) {
    return invalid('Field "roleCodes" must not contain duplicates.');
  }
  return {
    ...base,
    roleCodes: [...roleCodes].sort()
  };
}

export function parseUserPatch(value: unknown): UserPatchInput {
  const body = record(value);
  exactKeys(body, ["displayName", "email", "revision", "status"]);
  const result: UserPatchInput = { revision: revision(body) };
  if (body.displayName !== undefined) {
    result.displayName = requiredString(body, "displayName", 200);
  }
  if (body.email !== undefined) {
    result.email = email(body);
  }
  if (body.status !== undefined) {
    if (body.status !== "active" && body.status !== "blocked") {
      return invalid('Field "status" must be "active" or "blocked".');
    }
    result.status = body.status;
  }
  if (
    result.displayName === undefined &&
    result.email === undefined &&
    result.status === undefined
  ) {
    return invalid("At least one editable field is required.");
  }
  return result;
}

export function parseRevision(value: unknown): bigint {
  const body = record(value);
  exactKeys(body, ["revision"]);
  return revision(body);
}

export function parseRoleMutation(value: unknown): RoleMutationInput {
  const body = record(value);
  exactKeys(body, ["revision", "roleCode"]);
  return { revision: revision(body), roleCode: roleCode(body.roleCode) };
}

export function parseRoleRemoval(value: unknown, code: string): RoleMutationInput {
  return { revision: parseRevision(value), roleCode: roleCode(code) };
}

export function parseUserListQuery(value: Record<string, unknown>): UserListQuery {
  exactKeys(value, ["cursor", "limit", "status"]);
  let limit = 50;
  if (value.limit !== undefined) {
    if (typeof value.limit !== "string" || !/^[1-9][0-9]*$/.test(value.limit)) {
      return invalid('Query "limit" must be an integer from 1 to 100.');
    }
    limit = Number(value.limit);
    if (limit > 100) {
      return invalid('Query "limit" must be an integer from 1 to 100.');
    }
  }
  let status: UserListQuery["status"];
  if (value.status !== undefined) {
    if (typeof value.status !== "string" || !statuses.has(value.status)) {
      return invalid('Query "status" is not supported.');
    }
    status = value.status as UserListQuery["status"];
  }
  let cursor: UserListQuery["cursor"];
  if (value.cursor !== undefined) {
    if (typeof value.cursor !== "string") {
      return invalid('Query "cursor" is invalid.');
    }
    try {
      const parsed = JSON.parse(Buffer.from(value.cursor, "base64url").toString("utf8")) as unknown;
      const cursorBody = record(parsed);
      exactKeys(cursorBody, ["publicId", "updatedAt"]);
      if (typeof cursorBody.publicId !== "string" || typeof cursorBody.updatedAt !== "string") {
        return invalid('Query "cursor" is invalid.');
      }
      const updatedAt = new Date(cursorBody.updatedAt);
      if (!publicIdPattern.test(cursorBody.publicId) || Number.isNaN(updatedAt.getTime())) {
        return invalid('Query "cursor" is invalid.');
      }
      cursor = { publicId: cursorBody.publicId, updatedAt };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      return invalid('Query "cursor" is invalid.');
    }
  }
  return { cursor, limit, status };
}
