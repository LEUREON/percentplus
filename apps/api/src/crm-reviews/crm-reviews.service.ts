import type { CrmBankReviewPage, CrmReviewBank, UpdateCrmReviewRequest, UpdatedCrmReview } from "@bank-scanner/contracts/crm-reviews";
import { BadRequestException, ConflictException, Injectable, NotFoundException, Inject } from "@nestjs/common";
import { and, asc, desc, eq, lt, sql, isNull } from "drizzle-orm";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { auditLogs, bankReviews, bankReviewReads, bankReviewReactions, banks, customerAccounts } from "@bank-scanner/database/schema";
import type { CrmAuthContext } from "../auth/auth.types.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";

export function reviewCursorId(cursor?: string): bigint | undefined {
  if (cursor === undefined) return undefined;
  if (cursor.length > 26 || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw new BadRequestException("Invalid review cursor.");
  const value = Buffer.from(cursor, "base64url").toString("utf8");
  if (!/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) {
    throw new BadRequestException("Invalid review cursor.");
  }
  return BigInt(value);
}

@Injectable()
export class CrmReviewsService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection) {}

  async unreadCount(userId: bigint): Promise<{ count: number }> {
    const [row] = await this.connection.database
      .select({ count: sql<number>`count(*)::int` }).from(bankReviews)
      .leftJoin(bankReviewReads, and(eq(bankReviewReads.reviewId, bankReviews.id), eq(bankReviewReads.crmUserId, userId)))
      .where(and(isNull(bankReviews.archivedAt), eq(bankReviews.status, "published"), isNull(bankReviewReads.reviewId)));
    return { count: row?.count ?? 0 };
  }

  async reviewBanks(): Promise<CrmReviewBank[]> {
    return this.connection.database.selectDistinct({ publicId: banks.publicId, name: banks.name })
      .from(banks).innerJoin(bankReviews, eq(bankReviews.bankId, banks.id))
      .where(isNull(bankReviews.archivedAt)).orderBy(asc(banks.name), asc(banks.publicId));
  }

  async listReviews(userId: bigint, cursor?: string, filter = "all", bankPublicId?: string): Promise<CrmBankReviewPage> {
    if (filter !== "all" && filter !== "new") throw new BadRequestException("Invalid review filter.");
    if (bankPublicId !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bankPublicId)) throw new BadRequestException("Invalid bank ID.");
    const cursorId = reviewCursorId(cursor);
    const rows = await this.connection.database.select({
      id: bankReviews.id, publicId: bankReviews.publicId, bankName: banks.name, bankPublicId: banks.publicId,
      customerDisplayName: customerAccounts.displayName, customerEmail: customerAccounts.email,
      rating: bankReviews.rating, title: bankReviews.title, body: bankReviews.body,
      pros: bankReviews.pros, cons: bankReviews.cons, openingRating: bankReviews.openingRating,
      productRating: bankReviews.productRating, serviceRating: bankReviews.serviceRating,
      digitalRating: bankReviews.digitalRating, transparencyRating: bankReviews.transparencyRating,
      status: bankReviews.status, createdAt: bankReviews.createdAt, updatedAt: bankReviews.updatedAt,
      isNew: sql<boolean>`${bankReviewReads.reviewId} is null and ${bankReviews.status} = 'published'`,
      likes: sql<number>`(SELECT count(*)::int FROM ${bankReviewReactions} WHERE ${bankReviewReactions.reviewId} = ${bankReviews.id} AND ${bankReviewReactions.type} = 'like')`,
      dislikes: sql<number>`(SELECT count(*)::int FROM ${bankReviewReactions} WHERE ${bankReviewReactions.reviewId} = ${bankReviews.id} AND ${bankReviewReactions.type} = 'dislike')`
    }).from(bankReviews)
      .innerJoin(banks, eq(banks.id, bankReviews.bankId))
      .innerJoin(customerAccounts, eq(customerAccounts.id, bankReviews.customerId))
      .leftJoin(bankReviewReads, and(eq(bankReviewReads.reviewId, bankReviews.id), eq(bankReviewReads.crmUserId, userId)))
      .where(and(isNull(bankReviews.archivedAt), cursorId ? lt(bankReviews.id, cursorId) : undefined,
        bankPublicId ? eq(banks.publicId, bankPublicId) : undefined,
        filter === "new" ? and(isNull(bankReviewReads.reviewId), eq(bankReviews.status, "published")) : undefined))
      .orderBy(desc(bankReviews.id)).limit(21);
    const items = rows.slice(0, 20);
    return {
      items: items.map(r => ({
        publicId: r.publicId, bankName: r.bankName, bankPublicId: r.bankPublicId, title: r.title, body: r.body,
        pros: r.pros, cons: r.cons, openingRating: r.openingRating,
        productRating: r.productRating, serviceRating: r.serviceRating,
        digitalRating: r.digitalRating, transparencyRating: r.transparencyRating,
        isNew: r.isNew, likes: r.likes, dislikes: r.dislikes,
        customer: { displayName: r.customerDisplayName, email: r.customerEmail },
        createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(), rating: Number(r.rating),
        status: r.status as CrmBankReviewPage["items"][number]["status"]
      })),
      nextCursor: rows.length > 20 ? Buffer.from(items[items.length - 1]!.id.toString()).toString("base64url") : null
    };
  }

  async update(publicId: string, input: UpdateCrmReviewRequest, auth: CrmAuthContext, requestId: string): Promise<UpdatedCrmReview> {
    return this.connection.database.transaction(async tx => {
      const [before] = await tx.select().from(bankReviews)
        .where(and(eq(bankReviews.publicId, publicId), isNull(bankReviews.archivedAt))).limit(1).for("update");
      if (!before) throw new NotFoundException("Отзыв не найден или удалён.");
      if (before.updatedAt.toISOString() !== input.updatedAt) throw new ConflictException("Отзыв уже изменён другим сотрудником. Обновите список и повторите редактирование.");
      const fields = {
        title: input.title, body: input.body, pros: input.pros ?? null, cons: input.cons ?? null,
        openingRating: input.openingRating, productRating: input.productRating, serviceRating: input.serviceRating,
        digitalRating: input.digitalRating, transparencyRating: input.transparencyRating,
        rating: ((input.openingRating + input.productRating + input.serviceRating + input.digitalRating + input.transparencyRating) / 5).toFixed(2)
      };
      const [after] = await tx.update(bankReviews).set({
        ...fields, updatedAt: sql`greatest(clock_timestamp(), ${bankReviews.updatedAt} + interval '1 millisecond')`
      }).where(eq(bankReviews.id, before.id)).returning();
      const snapshot = (row: typeof before) => ({
        title: row.title, body: row.body, pros: row.pros, cons: row.cons, rating: row.rating,
        openingRating: row.openingRating, productRating: row.productRating, serviceRating: row.serviceRating,
        digitalRating: row.digitalRating, transparencyRating: row.transparencyRating, updatedAt: row.updatedAt.toISOString()
      });
      await tx.insert(auditLogs).values({
        action: "bank_review.updated", actorUserId: auth.user.id, entityType: "catalog.bank_review",
        entityId: before.id, entityPublicId: publicId, requestId,
        beforeState: snapshot(before), afterState: snapshot(after!)
      });
      return { ...fields, rating: Number(fields.rating), updatedAt: after!.updatedAt.toISOString() };
    });
  }

  async markRead(publicId: string, userId: bigint): Promise<void> {
    const [review] = await this.connection.database.select({ id: bankReviews.id }).from(bankReviews)
      .where(and(eq(bankReviews.publicId, publicId), isNull(bankReviews.archivedAt))).limit(1);
    if (!review) throw new NotFoundException("Review not found.");
    await this.connection.database.insert(bankReviewReads)
      .values({ reviewId: review.id, crmUserId: userId }).onConflictDoNothing();
  }

  async archive(publicId: string, auth: CrmAuthContext, requestId: string): Promise<void> {
    await this.connection.database.transaction(async tx => {
      const [review] = await tx.update(bankReviews)
        .set({ archivedAt: sql`now()`, updatedAt: sql`now()` })
        .where(and(eq(bankReviews.publicId, publicId), isNull(bankReviews.archivedAt)))
        .returning({ id: bankReviews.id, publicId: bankReviews.publicId });
      if (!review) throw new NotFoundException("Review not found.");
      await tx.insert(auditLogs).values({
        action: "bank_review.archived", actorUserId: auth.user.id,
        entityType: "catalog.bank_review", entityId: review.id, entityPublicId: review.publicId,
        requestId, afterState: { archived: true }
      });
    });
  }
}
