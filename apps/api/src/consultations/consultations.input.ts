import { BadRequestException } from "@nestjs/common";
import type {
  ConsultationKind,
  ConsultationStatus,
  ConsultationTopic
} from "@bank-scanner/contracts/consultations";

export interface PublicConsultationInput {
  comment?: string | undefined;
  consents: {
    consultationContact: true;
    documentVersion: string;
    marketing: boolean;
    personalDataProcessing: true;
  };
  currencyCode?: string | undefined;
  desiredAmount?: string | undefined;
  desiredTermDays?: number | undefined;
  email?: string | undefined;
  kind: ConsultationKind;
  name: string;
  offerPublicId?: string | undefined;
  phone: string;
  preferredContactMethod: "email" | "phone";
  preferredContactTime?: string | undefined;
  regionCode?: string | undefined;
  topics: ConsultationTopic[];
  utm?:
    | {
        campaign?: string | undefined;
        content?: string | undefined;
        medium?: string | undefined;
        source?: string | undefined;
        term?: string | undefined;
      }
    | undefined;
}

export interface ConsultationListQuery {
  archived?: boolean | undefined;
  cursor?: { createdAt: Date; publicId: string } | undefined;
  kind?: ConsultationKind | undefined;
  limit: number;
  status?: ConsultationStatus | undefined;
}

export interface RevisionInput {
  revision: bigint;
}

export interface AssignInput extends RevisionInput {
  assigneePublicId: string;
}

export interface StatusInput extends RevisionInput {
  nextContactAt?: Date | undefined;
  status: ConsultationStatus;
}

const publicIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const amountPattern = /^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const statuses = new Set<ConsultationStatus>([
  "new",
  "assigned",
  "contacted",
  "scheduled",
  "completed",
  "declined",
  "spam"
]);
const kinds = new Set<ConsultationKind>(["financial", "financial_selection", "legal"]);
const topics = new Set<ConsultationTopic>([
  "claim_assistance",
  "contract_review",
  "deposit_selection",
  "fees_and_charges",
  "financial_plan",
  "investment_products",
  "portfolio_review",
  "savings_strategy"
]);
const topicsByKind: Record<ConsultationKind, ReadonlySet<ConsultationTopic>> = {
  financial: new Set(["financial_plan", "portfolio_review", "savings_strategy"]),
  financial_selection: new Set(["deposit_selection", "investment_products"]),
  legal: new Set(["claim_assistance", "contract_review", "fees_and_charges"])
};

function invalid(detail: string): never {
  throw new BadRequestException({
    detail,
    status: 400,
    title: "Invalid request",
    type: "about:blank"
  });
}

function record(value: unknown, label = "request body"): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return invalid(`The ${label} must be a JSON object.`);
  }

  return value as Record<string, unknown>;
}

function exactKeys(body: Record<string, unknown>, allowed: readonly string[], label: string): void {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));

  if (unknown.length > 0) {
    invalid(`Unknown ${label} field: "${unknown[0]}".`);
  }
}

function requiredString(body: Record<string, unknown>, field: string, maximum: number): string {
  const value = body[field];

  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > maximum) {
    return invalid(`Поле "${field}" должно содержать от 1 до ${maximum} символов.`);
  }

  return value.trim();
}

function optionalString(
  body: Record<string, unknown>,
  field: string,
  maximum: number
): string | undefined {
  const value = body[field];

  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > maximum) {
    return invalid(`Поле "${field}" должно содержать от 1 до ${maximum} символов.`);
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

export function parsePublicId(value: string): string {
  if (!publicIdPattern.test(value)) {
    return invalid("Path publicId must be a UUID.");
  }

  return value;
}

export function normalizeRussianPhone(value: string): string {
  const compact = value.replace(/[\s()\-]/g, "");
  const normalized = compact.startsWith("8") ? `+7${compact.slice(1)}` : compact;

  if (!/^\+7[0-9]{10}$/.test(normalized)) {
    return invalid('Укажите корректный номер телефона.');
  }

  return normalized;
}

export function parsePublicConsultation(bodyValue: unknown): PublicConsultationInput {
  const body = record(bodyValue);
  exactKeys(
    body,
    [
      "comment",
      "consents",
      "currencyCode",
      "desiredAmount",
      "desiredTermDays",
      "email",
      "kind",
      "name",
      "offerPublicId",
      "phone",
      "preferredContactMethod",
      "preferredContactTime",
      "regionCode",
      "topics",
      "utm"
    ],
    "consultation"
  );

  const kind = body.kind;
  if (typeof kind !== "string" || !kinds.has(kind as ConsultationKind)) {
    return invalid('Field "kind" must be "financial", "financial_selection" or "legal".');
  }

  if (!Array.isArray(body.topics) || body.topics.length < 1 || body.topics.length > 3) {
    return invalid('Выберите хотя бы одну тему.');
  }

  const parsedTopics = body.topics.map((topic) => {
    if (typeof topic !== "string" || !topics.has(topic as ConsultationTopic)) {
      return invalid('Field "topics" contains an unsupported topic.');
    }

    return topic as ConsultationTopic;
  });

  if (new Set(parsedTopics).size !== parsedTopics.length) {
    return invalid('Field "topics" must not contain duplicates.');
  }
  const allowedTopics = topicsByKind[kind as ConsultationKind];
  if (parsedTopics.some((topic) => !allowedTopics.has(topic))) {
    return invalid('Field "topics" contains a topic that does not match the consultation kind.');
  }

  const method = body.preferredContactMethod;
  if (method !== "phone" && method !== "email") {
    return invalid('Field "preferredContactMethod" must be "phone" or "email".');
  }

  const email = optionalString(body, "email", 320)?.toLowerCase();
  if (email !== undefined && !emailPattern.test(email)) {
    return invalid('Укажите корректный email.');
  }
  if (method === "email" && email === undefined) {
    return invalid('Укажите email, если выбрали этот способ связи.');
  }

  const desiredAmount = optionalString(body, "desiredAmount", 19);
  if (desiredAmount !== undefined && !amountPattern.test(desiredAmount)) {
    return invalid(
      'Field "desiredAmount" must be a non-negative decimal with at most two digits after the point.'
    );
  }

  const desiredTermDays = body.desiredTermDays;
  if (
    desiredTermDays !== undefined &&
    (typeof desiredTermDays !== "number" ||
      !Number.isInteger(desiredTermDays) ||
      desiredTermDays < 1 ||
      desiredTermDays > 36_500)
  ) {
    return invalid('Field "desiredTermDays" must be an integer from 1 to 36500.');
  }

  const currencyCode = optionalString(body, "currencyCode", 3)?.toUpperCase();
  if (currencyCode !== undefined && !/^[A-Z]{3}$/.test(currencyCode)) {
    return invalid('Field "currencyCode" must be a three-letter ISO code.');
  }

  const offerPublicId = optionalString(body, "offerPublicId", 36);
  if (offerPublicId !== undefined && !publicIdPattern.test(offerPublicId)) {
    return invalid('Field "offerPublicId" must be a UUID.');
  }
  if (kind !== "financial_selection" && offerPublicId !== undefined) {
    return invalid('Field "offerPublicId" is allowed only for financial selections.');
  }

  const comment = optionalString(body, "comment", 4_000);

  const consents = record(body.consents, '"consents" field');
  exactKeys(
    consents,
    ["consultationContact", "documentVersion", "marketing", "personalDataProcessing"],
    "consents"
  );
  if (consents.personalDataProcessing !== true || consents.consultationContact !== true) {
    return invalid("Необходимо согласие на обработку персональных данных.");
  }
  if (typeof consents.marketing !== "boolean") {
    return invalid('Field "consents.marketing" must be boolean.');
  }

  let utm: PublicConsultationInput["utm"];
  if (body.utm !== undefined) {
    const value = record(body.utm, '"utm" field');
    exactKeys(value, ["campaign", "content", "medium", "source", "term"], "utm");
    utm = {
      campaign: optionalString(value, "campaign", 200),
      content: optionalString(value, "content", 200),
      medium: optionalString(value, "medium", 200),
      source: optionalString(value, "source", 200),
      term: optionalString(value, "term", 200)
    };
  }

  return {
    comment,
    consents: {
      consultationContact: true,
      documentVersion: requiredString(consents, "documentVersion", 100),
      marketing: consents.marketing,
      personalDataProcessing: true
    },
    currencyCode,
    desiredAmount,
    desiredTermDays: desiredTermDays as number | undefined,
    email,
    kind: kind as ConsultationKind,
    name: requiredString(body, "name", 200),
    offerPublicId,
    phone: normalizeRussianPhone(requiredString(body, "phone", 40)),
    preferredContactMethod: method,
    preferredContactTime: optionalString(body, "preferredContactTime", 500),
    regionCode: optionalString(body, "regionCode", 100),
    topics: [...parsedTopics].sort(),
    utm
  };
}

export function parseIdempotencyKey(value: string | undefined): string {
  if (value === undefined || value.length < 16 || value.length > 200 || /\s/.test(value)) {
    return invalid(
      'Header "Idempotency-Key" must contain from 16 to 200 non-whitespace characters.'
    );
  }

  return value;
}

export function parseListQuery(value: Record<string, unknown>): ConsultationListQuery {
  exactKeys(value, ["archived", "cursor", "kind", "limit", "status"], "query");
  const rawLimit = value.limit;
  let limit = 50;
  if (rawLimit !== undefined) {
    if (typeof rawLimit !== "string" || !/^[1-9][0-9]*$/.test(rawLimit)) {
      return invalid('Query "limit" must be an integer from 1 to 100.');
    }
    limit = Number(rawLimit);
    if (limit > 100) {
      return invalid('Query "limit" must be an integer from 1 to 100.');
    }
  }

  let status: ConsultationStatus | undefined;
  if (value.status !== undefined) {
    if (typeof value.status !== "string" || !statuses.has(value.status as ConsultationStatus)) {
      return invalid('Query "status" is not supported.');
    }
    status = value.status as ConsultationStatus;
  }

  let kind: ConsultationKind | undefined;
  if (value.kind !== undefined) {
    if (typeof value.kind !== "string" || !kinds.has(value.kind as ConsultationKind)) {
      return invalid('Query "kind" is not supported.');
    }
    kind = value.kind as ConsultationKind;
  }

  let cursor: ConsultationListQuery["cursor"];
  if (value.cursor !== undefined) {
    if (typeof value.cursor !== "string") {
      return invalid('Query "cursor" is invalid.');
    }
    try {
      const decoded = JSON.parse(
        Buffer.from(value.cursor, "base64url").toString("utf8")
      ) as unknown;
      const parsed = record(decoded, "cursor");
      exactKeys(parsed, ["createdAt", "publicId"], "cursor");
      if (typeof parsed.createdAt !== "string" || typeof parsed.publicId !== "string") {
        return invalid('Query "cursor" is invalid.');
      }
      const createdAt = new Date(parsed.createdAt);
      if (Number.isNaN(createdAt.getTime()) || !publicIdPattern.test(parsed.publicId)) {
        return invalid('Query "cursor" is invalid.');
      }
      cursor = { createdAt, publicId: parsed.publicId };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      return invalid('Query "cursor" is invalid.');
    }
  }

  let archived: boolean | undefined;
  if (value.archived !== undefined) {
    if (value.archived !== "true" && value.archived !== "false") {
      return invalid('Query "archived" must be "true" or "false".');
    }
    archived = value.archived === "true";
  }

  return { archived, cursor, kind, limit, status };
}

export function parseAssign(bodyValue: unknown): AssignInput {
  const body = record(bodyValue);
  exactKeys(body, ["assigneePublicId", "revision"], "assignment");
  const assigneePublicId = requiredString(body, "assigneePublicId", 36);
  if (!publicIdPattern.test(assigneePublicId)) {
    return invalid('Field "assigneePublicId" must be a UUID.');
  }
  return { assigneePublicId, revision: revision(body) };
}

export function parseStatus(bodyValue: unknown, terminalOnly = false): StatusInput {
  const body = record(bodyValue);
  exactKeys(body, ["nextContactAt", "revision", "status"], "status update");
  const value = body.status;
  if (typeof value !== "string" || !statuses.has(value as ConsultationStatus)) {
    return invalid('Field "status" is not supported.');
  }
  if (terminalOnly && !["completed", "declined", "spam"].includes(value)) {
    return invalid('Close status must be "completed", "declined" or "spam".');
  }
  let nextContactAt: Date | undefined;
  if (body.nextContactAt !== undefined) {
    if (typeof body.nextContactAt !== "string") {
      return invalid('Field "nextContactAt" must be an ISO date-time string.');
    }
    nextContactAt = new Date(body.nextContactAt);
    const maximum = Date.now() + 366 * 2 * 24 * 60 * 60 * 1_000;
    if (
      Number.isNaN(nextContactAt.getTime()) ||
      nextContactAt.getTime() <= Date.now() ||
      nextContactAt.getTime() > maximum
    ) {
      return invalid(
        'Field "nextContactAt" must be in the future and no more than two years away.'
      );
    }
  }
  if (value === "scheduled" && nextContactAt === undefined) {
    return invalid('Field "nextContactAt" is required for status "scheduled".');
  }
  if (value !== "scheduled" && nextContactAt !== undefined) {
    return invalid('Field "nextContactAt" is allowed only for status "scheduled".');
  }
  return { nextContactAt, revision: revision(body), status: value as ConsultationStatus };
}

export function parseRevision(bodyValue: unknown): RevisionInput {
  const body = record(bodyValue);
  exactKeys(body, ["revision"], "revision");
  return { revision: revision(body) };
}

export function parseComment(bodyValue: unknown): string {
  const body = record(bodyValue);
  exactKeys(body, ["body"], "comment");
  return requiredString(body, "body", 4_000);
}


export interface ConsultationFlagsInput {
  flags: string[];
  revision: bigint;
}

export function parseFlags(bodyValue: unknown): ConsultationFlagsInput {
  const body = record(bodyValue);
  exactKeys(body, ["flags", "revision"], "flags");
  const flags = Array.isArray(body.flags) ? body.flags.filter(f => typeof f === "string") : [];
  return { flags: flags.map(String).slice(0, 50), revision: revision(body) };
}
