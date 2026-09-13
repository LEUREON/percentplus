import { createHash, createHmac } from "node:crypto";

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function phoneHmac(phone: string, key: string): string {
  return createHmac("sha256", key).update(phone).digest("hex");
}

export function maskName(value: string | null): string | null {
  if (value === null || value.length === 0) {
    return null;
  }

  return `${value[0]}${"•".repeat(Math.min(Math.max(value.length - 1, 2), 12))}`;
}

export function maskPhone(value: string | null): string | null {
  if (value === null) {
    return null;
  }

  return `${value.slice(0, 2)}•••••••${value.slice(-2)}`;
}

export function maskEmail(value: string | null): string | null {
  if (value === null) {
    return null;
  }

  const separator = value.indexOf("@");
  if (separator < 1) {
    return "•••";
  }

  return `${value[0]}•••${value.slice(separator)}`;
}

export function encodeConsultationCursor(createdAt: Date, publicId: string): string {
  return Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), publicId })).toString(
    "base64url"
  );
}
