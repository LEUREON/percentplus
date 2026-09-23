import { BadRequestException } from "@nestjs/common";
import type { UpdateCrmReviewRequest } from "@bank-scanner/contracts/crm-reviews";
import { parseBankReview } from "../reviews/bank-reviews.input.js";

export function parseReviewUpdate(value: unknown): UpdateCrmReviewRequest {
  const fields = parseBankReview(value);
  const source = value as Record<string, unknown>;
  const allowed = new Set(["title", "body", "pros", "cons", "openingRating", "productRating", "serviceRating", "digitalRating", "transparencyRating", "updatedAt"]);
  if (Object.keys(source).some(key => !allowed.has(key))) throw new BadRequestException("Unsupported review field.");
  if (typeof source.updatedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(source.updatedAt) ||
    !Number.isFinite(Date.parse(source.updatedAt))) throw new BadRequestException("Review updatedAt is required.");
  return { ...fields, updatedAt: source.updatedAt };
}
