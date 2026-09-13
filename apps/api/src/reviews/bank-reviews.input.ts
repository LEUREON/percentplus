import { BadRequestException } from "@nestjs/common";
import type { CreateBankReviewRequest } from "@bank-scanner/contracts/reviews";

function optionalComment(
  source: Record<string, unknown>,
  field: "cons" | "pros"
): string | undefined {
  const value = source[field];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") {
    throw new BadRequestException(`Review field "${field}" must be a string.`);
  }

  const normalized = value.trim();
  if (normalized.length < 3 || normalized.length > 1_000) {
    throw new BadRequestException(
      `Review field "${field}" must contain from 3 to 1000 characters.`
    );
  }
  return normalized;
}

function rating(
  source: Record<string, unknown>,
  field:
    "digitalRating" | "openingRating" | "productRating" | "serviceRating" | "transparencyRating"
): number {
  const value = source[field];
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > 5) {
    throw new BadRequestException(`Review field "${field}" must be an integer from 1 to 5.`);
  }
  return Number(value);
}

export function parseBankReview(value: unknown): CreateBankReviewRequest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BadRequestException("Review body must be an object.");
  }

  const source = value as Record<string, unknown>;
  const title = typeof source.title === "string" ? source.title.trim() : "";
  const body = typeof source.body === "string" ? source.body.trim() : "";
  if (title.length < 5 || title.length > 120) {
    throw new BadRequestException("Review title must contain from 5 to 120 characters.");
  }
  if (body.length < 30 || body.length > 3_000) {
    throw new BadRequestException("Review text must contain from 30 to 3000 characters.");
  }

  const cons = optionalComment(source, "cons");
  const pros = optionalComment(source, "pros");

  return {
    body,
    ...(cons ? { cons } : {}),
    digitalRating: rating(source, "digitalRating"),
    openingRating: rating(source, "openingRating"),
    productRating: rating(source, "productRating"),
    ...(pros ? { pros } : {}),
    serviceRating: rating(source, "serviceRating"),
    title,
    transparencyRating: rating(source, "transparencyRating")
  };
}
