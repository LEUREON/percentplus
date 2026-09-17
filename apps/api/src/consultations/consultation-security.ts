import { createHash, createHmac } from "node:crypto";

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function phoneHmac(phone: string, key: string): string {
  return createHmac("sha256", key).update(phone).digest("hex");
}

export function maskName(value: string | null): string | null {
  return value;
}

export function maskPhone(value: string | null): string | null {
  if (value === null) return null;
  if (value.length > 4) return `+7${"•".repeat(value.length - 6 > 0 ? value.length - 6 : 5)}${value.slice(-4)}`;
  return value;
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
