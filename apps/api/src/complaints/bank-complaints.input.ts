import { BadRequestException } from "@nestjs/common";
import type { CreateBankComplaintRequest } from "@bank-scanner/contracts/complaints";

import { normalizeRussianPhone } from "../consultations/consultations.input.js";

function invalid(detail: string): never {
  throw new BadRequestException({
    detail,
    status: 400,
    title: "Invalid complaint",
    type: "about:blank"
  });
}

function requiredString(
  source: Record<string, unknown>,
  field: string,
  minimum: number,
  maximum: number
): string {
  const value = source[field];
  if (typeof value !== "string") return invalid(`Field "${field}" must be a string.`);
  const normalized = value.trim();
  if (normalized.length < minimum || normalized.length > maximum) {
    return invalid(`Field "${field}" must contain from ${minimum} to ${maximum} characters.`);
  }
  return normalized;
}

function birthDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return invalid('Field "birthDate" must be an ISO date in YYYY-MM-DD format.');
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    return invalid('Field "birthDate" is not a valid date.');
  }

  const now = new Date();
  const age =
    now.getUTCFullYear() -
    parsed.getUTCFullYear() -
    Number(
      now.getUTCMonth() < parsed.getUTCMonth() ||
        (now.getUTCMonth() === parsed.getUTCMonth() && now.getUTCDate() < parsed.getUTCDate())
    );
  if (age < 14 || age > 120) {
    return invalid('Field "birthDate" must describe a person from 14 to 120 years old.');
  }
  return value;
}

export function parseBankComplaint(value: unknown): CreateBankComplaintRequest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return invalid("Complaint body must be an object.");
  }
  const source = value as Record<string, unknown>;
  const allowed = ["birthDate", "body", "fullName", "personalDataConsent", "phone"];
  const unknownField = Object.keys(source).find((field) => !allowed.includes(field));
  if (unknownField !== undefined) return invalid(`Unknown complaint field: "${unknownField}".`);
  if (source.personalDataConsent !== true) {
    return invalid('Field "personalDataConsent" must be true.');
  }

  return {
    birthDate: birthDate(source.birthDate),
    body: requiredString(source, "body", 30, 4_000),
    fullName: requiredString(source, "fullName", 5, 200),
    personalDataConsent: true,
    phone: normalizeRussianPhone(requiredString(source, "phone", 10, 40))
  };
}

export function parseComplaintIdempotencyKey(value: string | undefined): string {
  if (value === undefined || value.length < 16 || value.length > 200 || /\s/.test(value)) {
    return invalid(
      'Header "Idempotency-Key" must contain from 16 to 200 non-whitespace characters.'
    );
  }
  return value;
}
