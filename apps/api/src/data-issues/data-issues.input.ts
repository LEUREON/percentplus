import { BadRequestException } from "@nestjs/common";

export type DepositOfferDataIssueInput = {
  kind: "stale" | "incorrect" | "other";
  message: string;
  pageUrl?: string;
};

function invalid(detail: string): never {
  throw new BadRequestException({
    detail,
    status: 400,
    title: "Invalid request",
    type: "about:blank"
  });
}

export function parseDepositOfferDataIssue(bodyValue: unknown): DepositOfferDataIssueInput {
  if (typeof bodyValue !== "object" || bodyValue === null || Array.isArray(bodyValue)) {
    return invalid("The request body must be a JSON object.");
  }

  const body = bodyValue as Record<string, unknown>;
  const unknownField = Object.keys(body).find((key) => !["kind", "message", "pageUrl"].includes(key));
  if (unknownField !== undefined) return invalid(`Unknown request field: "${unknownField}".`);

  const kind = body.kind;
  if (kind !== "stale" && kind !== "incorrect" && kind !== "other") {
    return invalid('Field "kind" must be "stale", "incorrect" or "other".');
  }

  const message = body.message;
  if (typeof message !== "string" || message.trim().length < 10 || message.trim().length > 2000) {
    return invalid('Field "message" must contain from 10 to 2000 characters.');
  }

  const pageUrl = body.pageUrl;
  if (
    pageUrl !== undefined &&
    (typeof pageUrl !== "string" || pageUrl.length === 0 || pageUrl.length > 2000 || !pageUrl.startsWith("/deposits"))
  ) {
    return invalid('Field "pageUrl" must be a catalog path.');
  }

  return { kind, message: message.trim(), ...(pageUrl === undefined ? {} : { pageUrl }) };
}
