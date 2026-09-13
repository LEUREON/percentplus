import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type {
  BankComplaintAcceptedResponse,
  CreateBankComplaintRequest
} from "@bank-scanner/contracts/complaints";
import { parseApiEnvironment } from "@bank-scanner/config/runtime";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { bankComplaints, banks } from "@bank-scanner/database/schema";
import { and, eq, isNull } from "drizzle-orm";

import { AuditService } from "../audit/audit.service.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { phoneHmac, sha256 } from "../consultations/consultation-security.js";
import { BankComplaintRateLimiterService } from "./bank-complaints.rate-limiter.js";

interface RequestMetadata {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Injectable()
export class BankComplaintsService {
  private readonly environment = parseApiEnvironment(process.env);

  constructor(
    @Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(BankComplaintRateLimiterService)
    private readonly limiter: BankComplaintRateLimiterService
  ) {}

  async submit(
    bankSlug: string,
    input: CreateBankComplaintRequest,
    idempotencyKey: string,
    metadata: RequestMetadata
  ): Promise<BankComplaintAcceptedResponse> {
    const idempotencyKeyHash = sha256(idempotencyKey);
    const submissionHash = sha256(JSON.stringify(input));
    const repeated = await this.findIdempotent(idempotencyKeyHash);
    if (repeated !== undefined) return this.resolveRepeated(repeated, submissionHash);

    const bank = await this.findBank(bankSlug);
    const phoneSearchHash = phoneHmac(input.phone, this.environment.CONSULTATION_PHONE_HMAC_KEY);
    this.limiter.consume(metadata.ipAddress, phoneSearchHash);

    try {
      const rows = await this.connection.database
        .insert(bankComplaints)
        .values({
          bankId: bank.id,
          birthDate: input.birthDate,
          body: input.body,
          fullName: input.fullName,
          idempotencyKeyHash,
          phone: input.phone,
          phoneSearchHash,
          submissionHash
        })
        .returning({ id: bankComplaints.id, publicId: bankComplaints.publicId });
      const complaint = rows[0];
      if (complaint === undefined) throw new Error("Complaint insert did not return a record.");

      await this.auditService.append({
        action: "bank_complaint.submitted",
        afterState: { bankPublicId: bank.publicId, status: "new" },
        entityId: complaint.id,
        entityPublicId: complaint.publicId,
        entityType: "catalog.bank_complaint",
        ipAddress: metadata.ipAddress,
        requestId: metadata.requestId,
        ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
      });
      return { publicId: complaint.publicId, status: "accepted" };
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.findIdempotent(idempotencyKeyHash);
        if (existing !== undefined) return this.resolveRepeated(existing, submissionHash);
      }
      throw error;
    }
  }

  private async findBank(bankSlug: string): Promise<{ id: bigint; publicId: string }> {
    const rows = await this.connection.database
      .select({ id: banks.id, publicId: banks.publicId })
      .from(banks)
      .where(and(eq(banks.slug, bankSlug), eq(banks.status, "active"), isNull(banks.archivedAt)))
      .limit(1);
    const bank = rows[0];
    if (bank === undefined) throw new NotFoundException("Bank was not found.");
    return bank;
  }

  private async findIdempotent(
    idempotencyKeyHash: string
  ): Promise<{ publicId: string; submissionHash: string } | undefined> {
    const rows = await this.connection.database
      .select({ publicId: bankComplaints.publicId, submissionHash: bankComplaints.submissionHash })
      .from(bankComplaints)
      .where(eq(bankComplaints.idempotencyKeyHash, idempotencyKeyHash))
      .limit(1);
    return rows[0];
  }

  private resolveRepeated(
    row: { publicId: string; submissionHash: string },
    submissionHash: string
  ): BankComplaintAcceptedResponse {
    if (row.submissionHash !== submissionHash) {
      throw new ConflictException(
        "The idempotency key was already used for a different complaint."
      );
    }
    return { publicId: row.publicId, status: "accepted" };
  }
}
