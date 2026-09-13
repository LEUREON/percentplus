import { BadRequestException } from "@nestjs/common";
import type {
  CustomerAvatarUploadRequest,
  CustomerLoginRequest,
  CustomerPasswordUpdateRequest,
  CustomerProfileUpdateRequest,
  CustomerRegisterRequest
} from "@bank-scanner/contracts/customer-auth";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BadRequestException("Request body must be an object.");
  }

  return value as Record<string, unknown>;
}

function email(value: unknown): string {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";

  if (normalized.length < 3 || normalized.length > 254 || !emailPattern.test(normalized)) {
    throw new BadRequestException("Enter a valid email address.");
  }

  return normalized;
}

function password(value: unknown): string {
  if (typeof value !== "string" || value.length < 6 || value.length > 128) {
    throw new BadRequestException("Password must contain from 6 to 128 characters.");
  }

  return value;
}

function displayName(value: unknown): string {
  const normalized = typeof value === "string" ? value.trim() : "";

  if (normalized.length < 2 || normalized.length > 80) {
    throw new BadRequestException("Display name must contain from 2 to 80 characters.");
  }

  return normalized;
}

export function parseCustomerLogin(value: unknown): CustomerLoginRequest {
  const body = record(value);

  return {
    email: email(body.email),
    password: password(body.password)
  };
}

export function parseCustomerRegistration(value: unknown): CustomerRegisterRequest {
  const body = record(value);

  return {
    displayName: displayName(body.displayName),
    email: email(body.email),
    password: password(body.password)
  };
}

export function parseCustomerProfileUpdate(value: unknown): CustomerProfileUpdateRequest {
  const body = record(value);

  return {
    displayName: displayName(body.displayName),
    email: email(body.email)
  };
}

export function parseCustomerPasswordUpdate(value: unknown): CustomerPasswordUpdateRequest {
  const body = record(value);
  const currentPassword = password(body.currentPassword);
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (newPassword.length < 8 || newPassword.length > 128) {
    throw new BadRequestException("New password must contain from 8 to 128 characters.");
  }
  if (currentPassword === newPassword) {
    throw new BadRequestException("The new password must differ from the current password.");
  }

  return { currentPassword, newPassword };
}

export function parseCustomerAvatarUpload(value: unknown): {
  content: Buffer;
  fileName: string;
  mimeType: CustomerAvatarUploadRequest["mimeType"];
} {
  const body = record(value);
  if (
    typeof body.fileName !== "string" ||
    body.fileName.trim().length === 0 ||
    body.fileName.length > 240 ||
    (body.mimeType !== "image/png" && body.mimeType !== "image/webp") ||
    typeof body.dataBase64 !== "string" ||
    body.dataBase64.length === 0 ||
    body.dataBase64.length > 720_000 ||
    body.dataBase64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(body.dataBase64)
  ) {
    throw new BadRequestException("Use a PNG or WebP image up to 512 KB.");
  }

  const content = Buffer.from(body.dataBase64, "base64");
  if (content.byteLength === 0 || content.byteLength > 524_288) {
    throw new BadRequestException("The avatar file must not exceed 512 KB.");
  }

  return {
    content,
    fileName: body.fileName.trim(),
    mimeType: body.mimeType
  };
}
