import type { CrmBankReviewPage, CrmBankReviewListItem } from "@bank-scanner/contracts/crm-reviews";
import { Injectable, NotFoundException, Inject } from "@nestjs/common";
import { and, desc, eq, lt, sql, isNull } from "drizzle-orm";

import type { CrmAuthContext } from "../auth/auth.types.js";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { bankReviews, bankReviewReactions, banks, customerAccounts } from "@bank-scanner/database/schema";
import { AuditService } from "../audit/audit.service.js";

@Injectable()
export class CrmReviewsService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection,
    private readonly auditService: AuditService
  ) {}

  async listReviews(cursor?: string, filterStatus?: string): Promise<CrmBankReviewPage> {
    const limit = 20;
    
    const likesCount = sql`(SELECT count(*)::int FROM ${bankReviewReactions} WHERE ${bankReviewReactions.reviewId} = ${bankReviews.id} AND ${bankReviewReactions.type} = 'like')`;
    const dislikesCount = sql`(SELECT count(*)::int FROM ${bankReviewReactions} WHERE ${bankReviewReactions.reviewId} = ${bankReviews.id} AND ${bankReviewReactions.type} = 'dislike')`;

    const whereClause = and(
      isNull(bankReviews.archivedAt),
      filterStatus ? eq(bankReviews.status, filterStatus) : undefined,
      cursor ? lt(bankReviews.publicId, cursor) : undefined
    );

    const rows = await this.connection.database
      .select({
        publicId: bankReviews.publicId,
        bankName: banks.name,
        customerDisplayName: customerAccounts.displayName,
        customerEmail: customerAccounts.email,
        rating: bankReviews.rating,
        title: bankReviews.title,
        body: bankReviews.body,
        status: bankReviews.status,
        createdAt: bankReviews.createdAt,
        likes: likesCount,
        dislikes: dislikesCount
      })
      .from(bankReviews)
      .innerJoin(banks, eq(banks.id, bankReviews.bankId))
      .innerJoin(customerAccounts, eq(customerAccounts.id, bankReviews.customerId))
      .where(whereClause)
      .orderBy(desc(bankReviews.createdAt), desc(bankReviews.publicId))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;

    return {
      items: items.map((r: any) => ({
        publicId: r.publicId,
        bankName: r.bankName,
        customer: {
          displayName: r.customerDisplayName,
          email: r.customerEmail
        },
        rating: Number(r.rating),
        title: r.title,
        body: r.body,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        likes: Number(r.likes),
        dislikes: Number(r.dislikes)
      })),
      nextCursor: hasMore ? items[items.length - 1]?.publicId ?? null : null
    };
  }

  async updateReview(
    publicId: string,
    input: { status?: "pending" | "published" | "rejected"; moderationNote?: string },
    auth: CrmAuthContext
  ): Promise<void> {
    const rows = await this.connection.database
      .update(bankReviews)
      .set({
        ...(input.status ? { status: input.status } : {}),
        ...(input.moderationNote !== undefined ? { moderationNote: input.moderationNote } : {}),
        moderatedBy: auth.user.id,
        moderatedAt: sql`now()`,
        ...(input.status === "published" ? { publishedAt: sql`now()` } : {})
      })
      .where(eq(bankReviews.publicId, publicId))
      .returning({ id: bankReviews.id });

    if (rows.length === 0) {
      throw new NotFoundException("Review not found");
    }

    // TODO: add audit log
  }
}
