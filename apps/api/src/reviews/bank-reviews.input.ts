import { BadRequestException } from "@nestjs/common";
import { bankReviewSortOptions, type BankReviewSort } from "@bank-scanner/contracts/reviews";
import type {
  CreateBankReviewRequest,
  UpdateCustomerBankReviewRequest
} from "@bank-scanner/contracts/reviews";

export function parseReviewListQuery(
  sort: unknown,
  page: unknown
): { sort: BankReviewSort; page?: number } {
  if (sort !== undefined && !(bankReviewSortOptions as readonly unknown[]).includes(sort))
    throw new BadRequestException("Invalid review sort.");
  if (
    page !== undefined &&
    (typeof page !== "string" ||
      !/^[1-9]\d*$/.test(page) ||
      !Number.isSafeInteger(Number(page)) ||
      Number(page) > 100000)
  )
    throw new BadRequestException("Invalid review page.");
  return {
    sort: (sort ?? "newest") as BankReviewSort,
    ...(page === undefined ? {} : { page: Number(page) })
  };
}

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
  if (title.length < 1 || title.length > 40) {
    throw new BadRequestException("Заголовок должен содержать от 1 до 40 символов.");
  }
  if (body.length < 1 || body.length > 10_000) {
    throw new BadRequestException("Напишите комментарий (до 10 000 символов).");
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

export function parseBankReviewUpdate(value: unknown): UpdateCustomerBankReviewRequest {
  const fields = parseBankReview(value);
  const source = value as Record<string, unknown>;
  const allowed = new Set([
    "title",
    "body",
    "pros",
    "cons",
    "openingRating",
    "productRating",
    "serviceRating",
    "digitalRating",
    "transparencyRating",
    "updatedAt"
  ]);
  if (Object.keys(source).some((key) => !allowed.has(key)))
    throw new BadRequestException("Недопустимое поле отзыва.");
  if (
    typeof source.updatedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(source.updatedAt) ||
    !Number.isFinite(Date.parse(source.updatedAt))
  ) {
    throw new BadRequestException("Не указана версия отзыва. Обновите страницу.");
  }
  return { ...fields, updatedAt: source.updatedAt };
}

export function parseReaction(value: unknown): "like" | "dislike" | "none" {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BadRequestException("Reaction body must be an object.");
  }
  const source = value as Record<string, unknown>;
  const type = source.type;
  if (type === "like" || type === "dislike" || type === "none") {
    return type;
  }
  throw new BadRequestException("Reaction type must be 'like', 'dislike', or 'none'.");
}

export function parseComment(value: unknown): { body: string; parentId?: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new BadRequestException("Comment body must be an object.");
  }
  const source = value as Record<string, unknown>;
  const body = typeof source.body === "string" ? source.body.trim() : "";
  if (body.length < 1 || body.length > 2000) {
    throw new BadRequestException("Ответ должен содержать от 1 до 2000 символов.");
  }
  const parentId = typeof source.parentId === "string" ? source.parentId.trim() : undefined;
  if (parentId !== undefined && parentId.length === 0) {
    throw new BadRequestException("Parent ID cannot be empty if provided.");
  }
  if (
    parentId !== undefined &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parentId)
  )
    throw new BadRequestException("Invalid parent comment ID.");
  return { body, ...(parentId ? { parentId } : {}) };
}
