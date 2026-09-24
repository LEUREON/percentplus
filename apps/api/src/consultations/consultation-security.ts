import { createHash, createHmac } from "node:crypto";

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function phoneHmac(phone: string, key: string): string {
  return createHmac("sha256", key).update(phone).digest("hex");
}

export function maskName(value: string | null): string | null {
  if (value === null) return null;
  const chars = [...value];
  if (chars.length <= 1) return value;
  return `${chars[0]}${"•".repeat(chars.length - 1)}`;
}

export function maskPhone(value: string | null): string | null {
  if (value === null) return null;
  // Keep +7 prefix and last 2 digits, mask the middle digits
  if (value.length > 4) {
    const middle = value.slice(2, -2);
    return `+7${"•".repeat(middle.length - 1)}${value.slice(-2)}`;
  }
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
