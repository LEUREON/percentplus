import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException
} from "@nestjs/common";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type {
  ConsultationAcceptedResponse,
  ConsultationIntakeConfigResponse
} from "@bank-scanner/contracts/consultations";
import { parseApiEnvironment } from "@bank-scanner/config/runtime";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  consentRecords,
  consultationRequests,
  consultationRequestTopics,
  depositOffers
} from "@bank-scanner/database/schema";

import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { ConsultationRateLimiterService } from "./consultation-rate-limiter.service.js";
import type { PublicConsultationInput } from "./consultations.input.js";
import { phoneHmac, sha256 } from "./consultation-security.js";

export interface PublicRequestMetadata {
  ipAddress: string;
  requestId: string;
  userAgent?: string | undefined;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Injectable()
export class PublicConsultationsService {
  private readonly environment = parseApiEnvironment(process.env);

  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection,
    @Inject(ConsultationRateLimiterService)
    private readonly limiter: ConsultationRateLimiterService
  ) {}

  config(): ConsultationIntakeConfigResponse {
    return {
      consentVersion: this.environment.CONSULTATION_CONSENT_VERSION,
      enabled: this.isIntakeConfigured(),
      operatorName: this.environment.PERSONAL_DATA_OPERATOR_NAME.trim()
    };
  }

  async submit(
    input: PublicConsultationInput,
    idempotencyKey: string,
    metadata: PublicRequestMetadata
  ): Promise<ConsultationAcceptedResponse> {
    this.assertIntakeConfigured();

    if (input.consents.documentVersion !== this.environment.CONSULTATION_CONSENT_VERSION) {
      throw new ConflictException(
        "The consent document has changed. Reload the form and try again."
      );
    }

    const idempotencyKeyHash = sha256(idempotencyKey);
    const submissionHash = sha256(JSON.stringify(input));
    const repeated = await this.findIdempotent(idempotencyKeyHash);
    if (repeated !== undefined) {
      return this.resolveRepeated(repeated, submissionHash);
    }

    const phoneSearchHash = phoneHmac(input.phone, this.environment.CONSULTATION_PHONE_HMAC_KEY);
    this.limiter.consume(metadata.ipAddress, phoneSearchHash);

    let depositOfferId: bigint | null = null;
    if (input.offerPublicId !== undefined) {
      const offers = await this.connection.database
        .select({ id: depositOffers.id })
        .from(depositOffers)
        .where(
          and(
            eq(depositOffers.publicId, input.offerPublicId),
            eq(depositOffers.status, "active"),
            isNull(depositOffers.archivedAt),
            isNotNull(depositOffers.currentPublishedVersionId)
          )
        )
        .limit(1);
      if (offers[0] === undefined) {
        throw new NotFoundException("The selected deposit offer is not available.");
      }
      depositOfferId = offers[0].id;
    }

    const retentionUntil = new Date(
      Date.now() + this.environment.CONSULTATION_RETENTION_DAYS * 24 * 60 * 60 * 1_000
    );

    try {
      return await this.connection.database.transaction(async (transaction) => {
        const rows = await transaction
          .insert(consultationRequests)
          .values({
            comment: input.comment,
            currencyCode: input.currencyCode,
            depositOfferId,
            desiredAmount: input.desiredAmount,
            desiredTermDays: input.desiredTermDays,
            email: input.email,
            idempotencyKeyHash,
            name: input.name,
            phone: input.phone,
            phoneSearchHash,
            preferredContactMethod: input.preferredContactMethod,
            preferredContactTime: input.preferredContactTime,
            regionCode: input.regionCode,
            requestKind: input.kind,
            retentionUntil,
            submissionHash,
            utmCampaign: input.utm?.campaign,
            utmContent: input.utm?.content,
            utmMedium: input.utm?.medium,
            utmSource: input.utm?.source,
            utmTerm: input.utm?.term
          })
          .returning({ id: consultationRequests.id, publicId: consultationRequests.publicId });
        const created = rows[0];
        if (created === undefined) {
          throw new Error("Consultation request insert did not return a record.");
        }

        await transaction
          .insert(consultationRequestTopics)
          .values(
            input.topics.map((topicCode) => ({ consultationRequestId: created.id, topicCode }))
          );

        const consentTypes = ["personal_data_processing", "consultation_contact"];
        if (input.consents.marketing) {
          consentTypes.push("marketing");
        }
        await transaction.insert(consentRecords).values(
          consentTypes.map((consentType) => {
            const canonical = [
              `operator=${this.environment.PERSONAL_DATA_OPERATOR_NAME.trim()}`,
              `type=${consentType}`,
              `version=${this.environment.CONSULTATION_CONSENT_VERSION}`,
              `scope=${input.kind}-consultation-request`
            ].join("\n");
            return {
              consultationRequestId: created.id,
              consentType,
              documentHash: sha256(canonical),
              documentUrl: `urn:bank-scanner:consent:${this.environment.CONSULTATION_CONSENT_VERSION}:${consentType}`,
              documentVersion: this.environment.CONSULTATION_CONSENT_VERSION,
              ipAddress: metadata.ipAddress,
              userAgent: metadata.userAgent
            };
          })
        );

        await transaction.insert(auditLogs).values({
          action: "consultation.request.created",
          afterState: {
            consentTypes,
            hasOffer: depositOfferId !== null,
            kind: input.kind,
            status: "new",
            topics: input.topics
          },
          entityId: created.id,
          entityPublicId: created.publicId,
          entityType: "consultation.request",
          ipAddress: metadata.ipAddress,
          requestId: metadata.requestId,
          userAgent: metadata.userAgent
        });

        return { publicId: created.publicId, requestNumber: String(created.id).padStart(4, "0"), status: "accepted" as const };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.findIdempotent(idempotencyKeyHash);
        if (existing !== undefined) {
          return this.resolveRepeated(existing, submissionHash);
        }
      }
      throw error;
    }
  }

  private assertIntakeConfigured(): void {
    if (!this.isIntakeConfigured()) {
      throw new ServiceUnavailableException(
        "Consultation intake is not enabled until the personal-data operator is configured."
      );
    }
  }

  private isIntakeConfigured(): boolean {
    return (
      this.environment.CONSULTATION_INTAKE_ENABLED &&
      this.environment.PERSONAL_DATA_OPERATOR_NAME.trim().length > 0 &&
      this.environment.CONSULTATION_PHONE_HMAC_KEY.length >= 32
    );
  }

  private async findIdempotent(
    idempotencyKeyHash: string
  ): Promise<{ id: bigint | number; publicId: string; submissionHash: string } | undefined> {
    const rows = await this.connection.database
      .select({
        id: consultationRequests.id,
        publicId: consultationRequests.publicId,
        submissionHash: consultationRequests.submissionHash
      })
      .from(consultationRequests)
      .where(eq(consultationRequests.idempotencyKeyHash, idempotencyKeyHash))
      .limit(1);
    return rows[0];
  }

  private resolveRepeated(
    row: { id: bigint | number; publicId: string; submissionHash: string },
    submissionHash: string
  ): ConsultationAcceptedResponse {
    if (row.submissionHash !== submissionHash) {
      throw new ConflictException("The idempotency key was already used for a different request.");
    }
    return { publicId: row.publicId, requestNumber: String(row.id).padStart(4, "0"), status: "accepted" };
  }
}
