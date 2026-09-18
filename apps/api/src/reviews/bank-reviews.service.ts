import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type {
  BankReviewsResponse,
  CreateBankReviewRequest,
  CustomerBankReview
} from "@bank-scanner/contracts/reviews";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { bankReviews, banks, customerAccounts } from "@bank-scanner/database/schema";

import { AuditService } from "../audit/audit.service.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import type { CustomerAuthContext } from "../customer-auth/customer-auth.types.js";

interface RequestMetadata {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
}

@Injectable()
export class BankReviewsService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection,
    @Inject(AuditService)
    private readonly auditService: AuditService
  ) {}

  async list(bankSlug: string): Promise<BankReviewsResponse> {
    const bank = await this.findBank(bankSlug);
    const [summaryRows, reviewRows] = await Promise.all([
      this.connection.database
        .select({
          averageRating: sql<string | null>`round(avg(${bankReviews.rating}), 2)::text`,
          one: sql<number>`count(*) filter (where ${bankReviews.rating} < 1.5)::int`,
          two: sql<number>`count(*) filter (where ${bankReviews.rating} >= 1.5 and ${bankReviews.rating} < 2.5)::int`,
          three: sql<number>`count(*) filter (where ${bankReviews.rating} >= 2.5 and ${bankReviews.rating} < 3.5)::int`,
          four: sql<number>`count(*) filter (where ${bankReviews.rating} >= 3.5 and ${bankReviews.rating} < 4.5)::int`,
          five: sql<number>`count(*) filter (where ${bankReviews.rating} >= 4.5)::int`,
          totalCount: sql<number>`count(*)::int`
        })
        .from(bankReviews)
        .innerJoin(customerAccounts, eq(customerAccounts.id, bankReviews.customerId))
        .where(
          and(
            eq(bankReviews.bankId, bank.id),
            eq(bankReviews.status, "published"),
            isNull(bankReviews.archivedAt),
            eq(customerAccounts.status, "active"),
            isNull(customerAccounts.archivedAt)
          )
        ),
      this.connection.database
        .select({
          authorDisplayName: customerAccounts.displayName,
          body: bankReviews.body,
          cons: bankReviews.cons,
          createdAt: bankReviews.createdAt,
          digitalRating: bankReviews.digitalRating,
          openingRating: bankReviews.openingRating,
          publicId: bankReviews.publicId,
          productRating: bankReviews.productRating,
          pros: bankReviews.pros,
          rating: bankReviews.rating,
          serviceRating: bankReviews.serviceRating,
          title: bankReviews.title,
          transparencyRating: bankReviews.transparencyRating
        })
        .from(bankReviews)
        .innerJoin(customerAccounts, eq(customerAccounts.id, bankReviews.customerId))
        .where(
          and(
            eq(bankReviews.bankId, bank.id),
            eq(bankReviews.status, "published"),
            isNull(bankReviews.archivedAt),
            eq(customerAccounts.status, "active"),
            isNull(customerAccounts.archivedAt)
          )
        )
        .orderBy(desc(bankReviews.publishedAt), desc(bankReviews.publicId))
        .limit(30)
    ]);
    const summary = summaryRows[0];

    return {
      items: reviewRows.map((review) => ({
        author: { displayName: review.authorDisplayName },
        body: review.body,
        cons: review.cons,
        createdAt: review.createdAt.toISOString(),
        digitalRating: review.digitalRating,
        openingRating: review.openingRating,
        publicId: review.publicId,
        productRating: review.productRating,
        pros: review.pros,
        rating: Number(review.rating),
        serviceRating: review.serviceRating,
        title: review.title,
        transparencyRating: review.transparencyRating,
        likes: 0,
        dislikes: 0,
        userReaction: null,
        comments: []
      })),
      summary: {
        averageRating: summary?.averageRating ?? null,
        distribution: {
          "1": summary?.one ?? 0,
          "2": summary?.two ?? 0,
          "3": summary?.three ?? 0,
          "4": summary?.four ?? 0,
          "5": summary?.five ?? 0
        },
        totalCount: summary?.totalCount ?? 0
      }
    };
  }

  async mine(bankSlug: string, auth: CustomerAuthContext): Promise<CustomerBankReview | null> {
    const bank = await this.findBank(bankSlug);
    const rows = await this.connection.database
      .select({
        body: bankReviews.body,
        cons: bankReviews.cons,
        createdAt: bankReviews.createdAt,
        digitalRating: bankReviews.digitalRating,
        moderationNote: bankReviews.moderationNote,
        openingRating: bankReviews.openingRating,
        publicId: bankReviews.publicId,
        productRating: bankReviews.productRating,
        pros: bankReviews.pros,
        rating: bankReviews.rating,
        serviceRating: bankReviews.serviceRating,
        status: bankReviews.status,
        title: bankReviews.title,
        transparencyRating: bankReviews.transparencyRating
      })
      .from(bankReviews)
      .where(
        and(
          eq(bankReviews.bankId, bank.id),
          eq(bankReviews.customerId, auth.user.id),
          isNull(bankReviews.archivedAt)
        )
      )
      .limit(1);
    const review = rows[0];

    return review === undefined
      ? null
      : {
          body: review.body,
          cons: review.cons,
          createdAt: review.createdAt.toISOString(),
          digitalRating: review.digitalRating,
          moderationNote: review.moderationNote,
          openingRating: review.openingRating,
          publicId: review.publicId,
          productRating: review.productRating,
          pros: review.pros,
          rating: Number(review.rating),
          serviceRating: review.serviceRating,
          status: review.status as CustomerBankReview["status"],
          title: review.title,
          transparencyRating: review.transparencyRating
        };
  }

  async create(
    bankSlug: string,
    input: CreateBankReviewRequest,
    auth: CustomerAuthContext,
    metadata: RequestMetadata
  ): Promise<CustomerBankReview> {
    const bank = await this.findBank(bankSlug);
    const inserted = await this.connection.database
      .insert(bankReviews)
      .values({
        bankId: bank.id,
        body: input.body,
        ...(input.cons === undefined ? {} : { cons: input.cons }),
        customerId: auth.user.id,
        digitalRating: input.digitalRating,
        openingRating: input.openingRating,
        productRating: input.productRating,
        ...(input.pros === undefined ? {} : { pros: input.pros }),
        rating: (
          (input.productRating +
            input.openingRating +
            input.serviceRating +
            input.digitalRating +
            input.transparencyRating) /
          5
        ).toFixed(2),
        serviceRating: input.serviceRating,
        title: input.title,
        transparencyRating: input.transparencyRating
      })
      .onConflictDoNothing()
      .returning({
        body: bankReviews.body,
        cons: bankReviews.cons,
        createdAt: bankReviews.createdAt,
        digitalRating: bankReviews.digitalRating,
        moderationNote: bankReviews.moderationNote,
        openingRating: bankReviews.openingRating,
        publicId: bankReviews.publicId,
        productRating: bankReviews.productRating,
        pros: bankReviews.pros,
        rating: bankReviews.rating,
        serviceRating: bankReviews.serviceRating,
        status: bankReviews.status,
        title: bankReviews.title,
        transparencyRating: bankReviews.transparencyRating
      });
    const review = inserted[0];

    if (review === undefined) {
      throw new ConflictException("You have already reviewed this bank.");
    }

    await this.auditService.append({
      action: "bank_review.submitted",
      afterState: {
        bankPublicId: bank.publicId,
        rating: Number(review.rating),
        status: review.status
      },
      entityPublicId: review.publicId,
      entityType: "catalog.bank_review",
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId,
      ...(metadata.userAgent === undefined ? {} : { userAgent: metadata.userAgent })
    });

    return {
      body: review.body,
      cons: review.cons,
      createdAt: review.createdAt.toISOString(),
      digitalRating: review.digitalRating,
      moderationNote: review.moderationNote,
      openingRating: review.openingRating,
      publicId: review.publicId,
      productRating: review.productRating,
      pros: review.pros,
      rating: Number(review.rating),
      serviceRating: review.serviceRating,
      status: review.status as CustomerBankReview["status"],
      title: review.title,
      transparencyRating: review.transparencyRating
    };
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
}
