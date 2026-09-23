import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type {
  BankReviewsResponse,
  BankReviewSort,
  CreateBankReviewRequest,
  CustomerBankReview,
  UpdateCustomerBankReviewRequest
} from "@bank-scanner/contracts/reviews";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  bankReviews,
  banks,
  customerAccounts,
  customerAvatarFiles,
  bankReviewComments,
  bankReviewReactions,
  bankReviewCommentReactions
} from "@bank-scanner/database/schema";
import type { BankReviewActivity, PublicBankReviewComment } from "@bank-scanner/contracts/reviews";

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

  async list(
    bankSlug: string,
    options: { sort?: BankReviewSort; page?: number } = {}
  ): Promise<BankReviewsResponse> {
    const bank = await this.findBank(bankSlug);
    const newest = [desc(bankReviews.publishedAt), desc(bankReviews.publicId)];
    const reactionCount = sql<number>`(select count(*) from ${bankReviewReactions} where ${bankReviewReactions.reviewId} = ${bankReviews.id})`;
    const order =
      options.sort === "positive"
        ? [desc(bankReviews.rating), ...newest]
        : options.sort === "negative"
          ? [asc(bankReviews.rating), ...newest]
          : options.sort === "most_rated"
            ? [desc(reactionCount), ...newest]
            : newest;
    const [summaryRows, reviewRows] = await Promise.all([
      this.connection.database
        .select({
          averageRating: sql<string | null>`round(avg(${bankReviews.rating}), 2)::text`,
          productRating: sql<string | null>`avg(${bankReviews.productRating})::text`,
          openingRating: sql<string | null>`avg(${bankReviews.openingRating})::text`,
          serviceRating: sql<string | null>`avg(${bankReviews.serviceRating})::text`,
          digitalRating: sql<string | null>`avg(${bankReviews.digitalRating})::text`,
          transparencyRating: sql<string | null>`avg(${bankReviews.transparencyRating})::text`,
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
          id: bankReviews.id,
          authorDisplayName: customerAccounts.displayName,
          avatarPublicId: customerAvatarFiles.publicId,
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
        .leftJoin(customerAvatarFiles, eq(customerAvatarFiles.customerId, customerAccounts.id))
        .where(
          and(
            eq(bankReviews.bankId, bank.id),
            eq(bankReviews.status, "published"),
            isNull(bankReviews.archivedAt),
            eq(customerAccounts.status, "active"),
            isNull(customerAccounts.archivedAt)
          )
        )
        .orderBy(...order)
        .limit(options.page === undefined ? 30 : 10)
        .offset(options.page === undefined ? 0 : (options.page - 1) * 10)
    ]);
    const summary = summaryRows[0];

    const reviewIds = reviewRows.map((r) => r.id);

    // Загрузим реакции на отзывы
    const reactions =
      reviewIds.length > 0
        ? await this.connection.database
            .select({
              reviewId: bankReviewReactions.reviewId,
              type: bankReviewReactions.type,
              customerId: bankReviewReactions.customerId
            })
            .from(bankReviewReactions)
            .where(sql`${bankReviewReactions.reviewId} IN (${sql.join(reviewIds, sql`, `)})`)
        : [];

    const reviewLikes = new Map<string, number>();
    const reviewDislikes = new Map<string, number>();

    for (const r of reactions) {
      const key = r.reviewId.toString();
      if (r.type === "like") reviewLikes.set(key, (reviewLikes.get(key) || 0) + 1);
      if (r.type === "dislike") reviewDislikes.set(key, (reviewDislikes.get(key) || 0) + 1);
    }

    // Загрузим комментарии
    const comments =
      reviewIds.length > 0
        ? await this.connection.database
            .select({
              id: bankReviewComments.id,
              publicId: bankReviewComments.publicId,
              reviewId: bankReviewComments.reviewId,
              parentId: bankReviewComments.parentId,
              body: bankReviewComments.body,
              createdAt: bankReviewComments.createdAt,
              authorName: customerAccounts.displayName,
              avatarPublicId: customerAvatarFiles.publicId
            })
            .from(bankReviewComments)
            .innerJoin(customerAccounts, eq(customerAccounts.id, bankReviewComments.customerId))
            .leftJoin(customerAvatarFiles, eq(customerAvatarFiles.customerId, customerAccounts.id))
            .where(
              and(
                sql`${bankReviewComments.reviewId} IN (${sql.join(reviewIds, sql`, `)})`,
                eq(bankReviewComments.status, "published"),
                isNull(bankReviewComments.archivedAt),
                eq(customerAccounts.status, "active"),
                isNull(customerAccounts.archivedAt)
              )
            )
            .orderBy(bankReviewComments.createdAt)
        : [];

    const commentIds = comments.map((c) => c.id);

    // Загрузим реакции на комментарии
    const commentReactions =
      commentIds.length > 0
        ? await this.connection.database
            .select({
              commentId: bankReviewCommentReactions.commentId,
              type: bankReviewCommentReactions.type,
              customerId: bankReviewCommentReactions.customerId
            })
            .from(bankReviewCommentReactions)
            .where(
              sql`${bankReviewCommentReactions.commentId} IN (${sql.join(commentIds, sql`, `)})`
            )
        : [];

    const commentLikes = new Map<string, number>();
    const commentDislikes = new Map<string, number>();

    for (const r of commentReactions) {
      const key = r.commentId.toString();
      if (r.type === "like") commentLikes.set(key, (commentLikes.get(key) || 0) + 1);
      if (r.type === "dislike") commentDislikes.set(key, (commentDislikes.get(key) || 0) + 1);
    }

    // Сборка древа комментариев
    const buildCommentNodes = (reviewId: bigint) => {
      const reviewComments = comments.filter((c) => c.reviewId === reviewId);
      const byId = new Map(reviewComments.map((c) => [c.id, c]));

      const buildNode = (c: (typeof comments)[number]): PublicBankReviewComment => ({
        publicId: c.publicId,
        replyTo:
          c.parentId === null
            ? null
            : {
                publicId: byId.get(c.parentId)?.publicId ?? null,
                displayName: byId.get(c.parentId)?.authorName ?? "Удалённый комментарий"
              },
        author: {
          displayName: c.authorName,
          avatarUrl: c.avatarPublicId ? `/media/customer-avatars/${c.avatarPublicId}` : null
        },
        body: c.body,
        createdAt: c.createdAt.toISOString(),
        likes: commentLikes.get(c.id.toString()) || 0,
        dislikes: commentDislikes.get(c.id.toString()) || 0,
        userReaction: null,
        replies: reviewComments.filter((child) => child.parentId === c.id).map(buildNode)
      });

      // Deleting an answer must not hide other people's replies to it.
      return reviewComments
        .filter((c) => c.parentId === null || !byId.has(c.parentId))
        .map(buildNode);
    };

    return {
      items: reviewRows.map((review) => ({
        author: {
          displayName: review.authorDisplayName,
          avatarUrl: review.avatarPublicId
            ? `/media/customer-avatars/${review.avatarPublicId}`
            : null
        },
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
        likes: reviewLikes.get(review.id.toString()) || 0,
        dislikes: reviewDislikes.get(review.id.toString()) || 0,
        userReaction: null,
        comments: buildCommentNodes(review.id)
      })),
      summary: {
        criteria: {
          productRating: summary?.productRating == null ? null : Number(summary.productRating),
          openingRating: summary?.openingRating == null ? null : Number(summary.openingRating),
          serviceRating: summary?.serviceRating == null ? null : Number(summary.serviceRating),
          digitalRating: summary?.digitalRating == null ? null : Number(summary.digitalRating),
          transparencyRating:
            summary?.transparencyRating == null ? null : Number(summary.transparencyRating)
        },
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
        updatedAt: bankReviews.updatedAt,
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
          updatedAt: review.updatedAt.toISOString(),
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
        status: "published",
        publishedAt: sql`now()`,
        title: input.title,
        transparencyRating: input.transparencyRating
      })
      .onConflictDoNothing()
      .returning({
        body: bankReviews.body,
        updatedAt: bankReviews.updatedAt,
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
      updatedAt: review.updatedAt.toISOString(),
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

  async updateOwn(
    bankSlug: string,
    publicId: string,
    input: UpdateCustomerBankReviewRequest,
    auth: CustomerAuthContext,
    metadata: RequestMetadata
  ): Promise<CustomerBankReview> {
    const bank = await this.findBank(bankSlug);
    return this.connection.database.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(bankReviews)
        .where(
          and(
            eq(bankReviews.publicId, publicId),
            eq(bankReviews.bankId, bank.id),
            eq(bankReviews.customerId, auth.user.id),
            isNull(bankReviews.archivedAt)
          )
        )
        .limit(1)
        .for("update");
      if (!before) throw new NotFoundException("Отзыв не найден или удалён.");
      if (before.updatedAt.toISOString() !== input.updatedAt)
        throw new ConflictException("Отзыв уже изменён. Обновите страницу перед редактированием.");
      const fields = {
        title: input.title,
        body: input.body,
        pros: input.pros ?? null,
        cons: input.cons ?? null,
        productRating: input.productRating,
        openingRating: input.openingRating,
        serviceRating: input.serviceRating,
        digitalRating: input.digitalRating,
        transparencyRating: input.transparencyRating,
        rating: (
          (input.productRating +
            input.openingRating +
            input.serviceRating +
            input.digitalRating +
            input.transparencyRating) /
          5
        ).toFixed(2)
      };
      const [after] = await tx
        .update(bankReviews)
        .set({
          ...fields,
          updatedAt: sql`greatest(clock_timestamp(), ${bankReviews.updatedAt} + interval '1 millisecond')`
        })
        .where(eq(bankReviews.id, before.id))
        .returning();
      await tx.insert(auditLogs).values({
        action: "bank_review.customer_updated",
        entityType: "catalog.bank_review",
        entityId: before.id,
        entityPublicId: publicId,
        requestId: metadata.requestId,
        ipAddress: metadata.ipAddress,
        beforeState: { title: before.title, body: before.body, rating: before.rating },
        afterState: { ...fields, customerPublicId: auth.user.publicId }
      });
      return {
        ...fields,
        publicId,
        rating: Number(fields.rating),
        createdAt: after!.createdAt.toISOString(),
        updatedAt: after!.updatedAt.toISOString(),
        status: after!.status as CustomerBankReview["status"],
        moderationNote: after!.moderationNote
      };
    });
  }

  async deleteOwn(
    bankSlug: string,
    publicId: string,
    auth: CustomerAuthContext,
    metadata: RequestMetadata
  ): Promise<void> {
    const bank = await this.findBank(bankSlug);
    await this.connection.database.transaction(async (tx) => {
      const [removed] = await tx
        .update(bankReviews)
        .set({ archivedAt: sql`now()`, updatedAt: sql`now()` })
        .where(
          and(
            eq(bankReviews.publicId, publicId),
            eq(bankReviews.bankId, bank.id),
            eq(bankReviews.customerId, auth.user.id),
            isNull(bankReviews.archivedAt)
          )
        )
        .returning({ id: bankReviews.id });
      if (!removed) throw new NotFoundException("Отзыв не найден или удалён.");
      await tx.insert(auditLogs).values({
        action: "bank_review.customer_archived",
        entityType: "catalog.bank_review",
        entityId: removed.id,
        entityPublicId: publicId,
        requestId: metadata.requestId,
        ipAddress: metadata.ipAddress,
        afterState: { archived: true, customerPublicId: auth.user.publicId }
      });
    });
  }

  async setReviewReaction(
    publicId: string,
    type: "like" | "dislike" | "none",
    auth: CustomerAuthContext,
    bankSlug?: string
  ): Promise<void> {
    const review = await this.findReviewByPublicId(publicId, bankSlug);
    if (type === "none") {
      await this.connection.database
        .delete(bankReviewReactions)
        .where(
          and(
            eq(bankReviewReactions.reviewId, review.id),
            eq(bankReviewReactions.customerId, auth.user.id)
          )
        );
    } else {
      await this.connection.database
        .insert(bankReviewReactions)
        .values({ reviewId: review.id, customerId: auth.user.id, type })
        .onConflictDoUpdate({
          target: [bankReviewReactions.reviewId, bankReviewReactions.customerId],
          set: { type }
        });
    }
  }

  async addComment(
    publicId: string,
    input: { body: string; parentId?: string },
    auth: CustomerAuthContext,
    bankSlug?: string
  ): Promise<void> {
    const review = await this.findReviewByPublicId(publicId, bankSlug);
    let parentId = null;
    if (input.parentId) {
      const parentRows = await this.connection.database
        .select({ id: bankReviewComments.id })
        .from(bankReviewComments)
        .where(
          and(
            eq(bankReviewComments.publicId, input.parentId),
            eq(bankReviewComments.reviewId, review.id),
            isNull(bankReviewComments.archivedAt),
            eq(bankReviewComments.status, "published")
          )
        )
        .limit(1);

      parentId = parentRows[0]?.id;
      if (!parentId) throw new NotFoundException("Parent comment not found.");
    }

    await this.connection.database.insert(bankReviewComments).values({
      reviewId: review.id,
      customerId: auth.user.id,
      body: input.body,
      ...(parentId ? { parentId } : {}),
      status: "published"
    });
  }

  async setCommentReaction(
    publicId: string,
    type: "like" | "dislike" | "none",
    auth: CustomerAuthContext,
    bankSlug?: string
  ): Promise<void> {
    const commentRows = await this.connection.database
      .select({ id: bankReviewComments.id })
      .from(bankReviewComments)
      .innerJoin(bankReviews, eq(bankReviews.id, bankReviewComments.reviewId))
      .innerJoin(banks, eq(banks.id, bankReviews.bankId))
      .where(
        and(
          eq(bankReviewComments.publicId, publicId),
          isNull(bankReviewComments.archivedAt),
          eq(bankReviewComments.status, "published"),
          isNull(bankReviews.archivedAt),
          eq(bankReviews.status, "published"),
          eq(banks.status, "active"),
          isNull(banks.archivedAt),
          bankSlug ? eq(banks.slug, bankSlug) : undefined
        )
      )
      .limit(1);
    const comment = commentRows[0];
    if (!comment) throw new NotFoundException("Comment not found.");

    if (type === "none") {
      await this.connection.database
        .delete(bankReviewCommentReactions)
        .where(
          and(
            eq(bankReviewCommentReactions.commentId, comment.id),
            eq(bankReviewCommentReactions.customerId, auth.user.id)
          )
        );
    } else {
      await this.connection.database
        .insert(bankReviewCommentReactions)
        .values({ commentId: comment.id, customerId: auth.user.id, type })
        .onConflictDoUpdate({
          target: [bankReviewCommentReactions.commentId, bankReviewCommentReactions.customerId],
          set: { type }
        });
    }
  }

  async deleteComment(
    bankSlug: string,
    publicId: string,
    auth: CustomerAuthContext
  ): Promise<void> {
    const bank = await this.findBank(bankSlug);
    const visibleReviews = this.connection.database
      .select({ id: bankReviews.id })
      .from(bankReviews)
      .where(
        and(
          eq(bankReviews.bankId, bank.id),
          eq(bankReviews.status, "published"),
          isNull(bankReviews.archivedAt)
        )
      );
    const deleted = await this.connection.database
      .update(bankReviewComments)
      .set({ archivedAt: new Date() })
      .where(
        and(
          eq(bankReviewComments.publicId, publicId),
          eq(bankReviewComments.customerId, auth.user.id),
          isNull(bankReviewComments.archivedAt),
          sql`${bankReviewComments.reviewId} in (${visibleReviews})`
        )
      )
      .returning({ id: bankReviewComments.id });
    if (!deleted.length)
      throw new NotFoundException("Ответ не найден или недоступен для удаления.");
  }

  async activity(bankSlug: string, auth: CustomerAuthContext): Promise<BankReviewActivity> {
    const bank = await this.findBank(bankSlug);
    const [reviews, comments, ownedComments] = await Promise.all([
      this.connection.database
        .select({ publicId: bankReviews.publicId, type: bankReviewReactions.type })
        .from(bankReviewReactions)
        .innerJoin(bankReviews, eq(bankReviews.id, bankReviewReactions.reviewId))
        .where(
          and(
            eq(bankReviews.bankId, bank.id),
            eq(bankReviewReactions.customerId, auth.user.id),
            isNull(bankReviews.archivedAt)
          )
        ),
      this.connection.database
        .select({ publicId: bankReviewComments.publicId, type: bankReviewCommentReactions.type })
        .from(bankReviewCommentReactions)
        .innerJoin(
          bankReviewComments,
          eq(bankReviewComments.id, bankReviewCommentReactions.commentId)
        )
        .innerJoin(bankReviews, eq(bankReviews.id, bankReviewComments.reviewId))
        .where(
          and(
            eq(bankReviews.bankId, bank.id),
            eq(bankReviewCommentReactions.customerId, auth.user.id),
            isNull(bankReviews.archivedAt),
            isNull(bankReviewComments.archivedAt)
          )
        ),
      this.connection.database
        .select({ publicId: bankReviewComments.publicId })
        .from(bankReviewComments)
        .innerJoin(bankReviews, eq(bankReviews.id, bankReviewComments.reviewId))
        .where(
          and(
            eq(bankReviews.bankId, bank.id),
            eq(bankReviewComments.customerId, auth.user.id),
            isNull(bankReviewComments.archivedAt),
            isNull(bankReviews.archivedAt),
            eq(bankReviews.status, "published")
          )
        )
    ]);
    return {
      ownedCommentIds: ownedComments.map((c) => c.publicId),
      reviews: Object.fromEntries(reviews.map((r) => [r.publicId, r.type as "like" | "dislike"])),
      comments: Object.fromEntries(comments.map((r) => [r.publicId, r.type as "like" | "dislike"]))
    };
  }

  private async findReviewByPublicId(publicId: string, bankSlug?: string): Promise<{ id: bigint }> {
    const rows = await this.connection.database
      .select({ id: bankReviews.id })
      .from(bankReviews)
      .innerJoin(banks, eq(banks.id, bankReviews.bankId))
      .where(
        and(
          eq(bankReviews.publicId, publicId),
          isNull(bankReviews.archivedAt),
          eq(bankReviews.status, "published"),
          eq(banks.status, "active"),
          isNull(banks.archivedAt),
          bankSlug ? eq(banks.slug, bankSlug) : undefined
        )
      )
      .limit(1);
    const review = rows[0];
    if (!review) throw new NotFoundException("Review not found.");
    return review;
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
