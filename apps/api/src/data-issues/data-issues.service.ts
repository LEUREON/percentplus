import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { depositOfferDataIssues, depositOffers } from "@bank-scanner/database/schema";

import { AuditService } from "../audit/audit.service.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type { DepositOfferDataIssueInput } from "./data-issues.input.js";

export type PublicRequestMetadata = {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
};

@Injectable()
export class DataIssuesService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection,
    @Inject(AuditService) private readonly auditService: AuditService
  ) {}

  async submit(
    offerPublicId: string,
    input: DepositOfferDataIssueInput,
    metadata: PublicRequestMetadata
  ): Promise<{ publicId: string }> {
    const offers = await this.connection.database
      .select({ id: depositOffers.id })
      .from(depositOffers)
      .where(
        and(
          eq(depositOffers.publicId, offerPublicId),
          eq(depositOffers.status, "active"),
          isNull(depositOffers.archivedAt),
          isNotNull(depositOffers.currentPublishedVersionId)
        )
      )
      .limit(1);
    const offer = offers[0];
    if (offer === undefined) throw new NotFoundException("Deposit offer was not found.");

    const rows = await this.connection.database
      .insert(depositOfferDataIssues)
      .values({
        depositOfferId: offer.id,
        kind: input.kind,
        message: input.message,
        ...(input.pageUrl === undefined ? {} : { pageUrl: input.pageUrl })
      })
      .returning({ id: depositOfferDataIssues.id, publicId: depositOfferDataIssues.publicId });
    const issue = rows[0];
    if (issue === undefined) throw new Error("Data issue insert did not return a record.");

    await this.auditService.append({
      action: "deposit_offer_data_issue.submitted",
      afterState: { kind: input.kind },
      entityId: issue.id,
      entityPublicId: issue.publicId,
      entityType: "catalog.deposit_offer_data_issue",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });

    return { publicId: issue.publicId };
  }
}
