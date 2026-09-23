import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { CustomerBankReview } from "@bank-scanner/contracts/reviews";
import { createDatabaseConnection, type DatabaseConnection } from "@bank-scanner/database/connection";
import { banks, crmUsers, customerAccounts, customerAvatarFiles, auditLogs } from "@bank-scanner/database/schema";
import { and, eq, isNull } from "drizzle-orm";
import { expect, it } from "vitest";
import { AuditService } from "../audit/audit.service.js";
import type { CrmAuthContext } from "../auth/auth.types.js";
import type { CustomerAuthContext } from "../customer-auth/customer-auth.types.js";
import { BankReviewsService } from "../reviews/bank-reviews.service.js";
import { CrmReviewsService } from "./crm-reviews.service.js";

// Opt-in only; all fixtures and actions roll back, including on assertion failure.
it.skipIf(!process.env.REVIEW_TEST_DATABASE_URL)("publishes, tracks per-user reads, paginates and archives with audit", async () => {
  const connection = createDatabaseConnection({
    connectionString: process.env.REVIEW_TEST_DATABASE_URL!, applicationName: "review-rollback-test",
    connectionTimeoutMillis: 5000, idleTimeoutMillis: 5000, maxConnections: 1
  });
  const rollback = new Error("ROLLBACK_REVIEW_TEST");
  try {
    await expect(connection.database.transaction(async tx => {
      const scoped = { ...connection, database: tx as unknown as DatabaseConnection["database"] };
      const publicService = new BankReviewsService(scoped, new AuditService(scoped));
      const crm = new CrmReviewsService(scoped);
      const [bank] = await tx.select({ slug: banks.slug, publicId: banks.publicId }).from(banks)
        .where(and(eq(banks.status, "active"), isNull(banks.archivedAt))).limit(1);
      expect(bank).toBeDefined();
      const users = await tx.insert(crmUsers).values([0, 1].map(() => ({
        email: randomUUID() + "@example.invalid", displayName: "Review test", passwordHash: "not-a-login-hash"
      }))).returning();
      const customers = await tx.insert(customerAccounts).values(Array.from({ length: 22 }, () => ({
        email: randomUUID() + "@example.invalid", displayName: "Review test", passwordHash: "not-a-login-hash"
      }))).returning();
      const session = { csrfTokenHash: "", expiresAt: new Date(), sessionId: 1n, sessionPublicId: randomUUID() };
      const customerAuth = (customer: typeof customers[number]): CustomerAuthContext => ({
        ...session, user: { ...customer, avatarUrl: null }
      });
      const crmAuth: CrmAuthContext = { ...session, user: users[0]!, roles: ["administrator"], permissions: ["catalog.bank.write"] };
      const before = await publicService.list(bank!.slug);
      const countBefore = (await crm.unreadCount(users[0]!.id)).count;
      const created: CustomerBankReview[] = [];
      for (const customer of customers) {
        created.push(await publicService.create(bank!.slug, {
          title: "Integration review", body: "Full review text with enough characters for validation.",
          pros: "Clear conditions", cons: "No drawbacks", openingRating: 5, productRating: 4,
          serviceRating: 5, digitalRating: 4, transparencyRating: 5
        }, customerAuth(customer), { ipAddress: "127.0.0.1", requestId: "review-test" }));
      }
      expect(created.every(review => review.status === "published")).toBe(true);
      expect((await publicService.list(bank!.slug)).summary.totalCount).toBe(before.summary.totalCount + 22);
      expect((await crm.unreadCount(users[0]!.id)).count).toBe(countBefore + 22);
      const page = await crm.listReviews(users[0]!.id, undefined, "new");
      expect(page.items).toHaveLength(20);
      expect(page.items[0]).toMatchObject({ body: created[0]!.body, pros: "Clear conditions", isNew: true });
      const second = await crm.listReviews(users[0]!.id, page.nextCursor!, "new");
      expect(second.items.some(item => page.items.some(first => first.publicId === item.publicId))).toBe(false);
      expect(second.items.some(item => item.publicId === created[0]!.publicId)).toBe(true);
      const target = created[21]!;
      const actor = customerAuth(customers[0]!);
      const [avatar] = await tx.insert(customerAvatarFiles).values({ customerId: customers[0]!.id,
        originalName: "test.png", mimeType: "image/png", byteSize: 1, width: 128, height: 128, content: Buffer.from([0]) }).returning();
      const readTarget = async () => (await publicService.list(bank!.slug)).items.find(item => item.publicId === target.publicId)!;
      await publicService.setReviewReaction(target.publicId, "like", actor, bank!.slug);
      await publicService.setReviewReaction(target.publicId, "like", actor, bank!.slug);
      expect(await readTarget()).toMatchObject({ likes: 1, dislikes: 0 });
      await publicService.setReviewReaction(target.publicId, "dislike", actor, bank!.slug);
      expect(await readTarget()).toMatchObject({ likes: 0, dislikes: 1 });
      expect((await publicService.activity(bank!.slug, actor)).reviews[target.publicId]).toBe("dislike");
      await publicService.setReviewReaction(target.publicId, "none", actor, bank!.slug);
      expect(await readTarget()).toMatchObject({ likes: 0, dislikes: 0 });
      await expect(publicService.setReviewReaction(target.publicId, "like", actor, "another-bank")).rejects.toThrow();
      await publicService.addComment(target.publicId, { body: "Да" }, actor, bank!.slug);
      const comment = (await readTarget()).comments[0]!;
      expect(comment.author.avatarUrl).toBe(`/media/customer-avatars/${avatar!.publicId}`);
      await publicService.addComment(target.publicId, { body: "Спасибо", parentId: comment.publicId }, actor, bank!.slug);
      expect((await readTarget()).comments[0]!.replies[0]!.body).toBe("Спасибо");
      await expect(publicService.addComment(created[0]!.publicId, { body: "Wrong thread", parentId: comment.publicId }, actor, bank!.slug)).rejects.toThrow();
      await publicService.setCommentReaction(comment.publicId, "like", actor, bank!.slug);
      expect((await readTarget()).comments[0]).toMatchObject({ likes: 1, dislikes: 0 });
      await publicService.setCommentReaction(comment.publicId, "dislike", actor, bank!.slug);
      expect((await readTarget()).comments[0]).toMatchObject({ likes: 0, dislikes: 1 });
      expect((await publicService.activity(bank!.slug, actor)).comments[comment.publicId]).toBe("dislike");
      await publicService.setCommentReaction(comment.publicId, "none", actor, bank!.slug);
      expect((await readTarget()).comments[0]).toMatchObject({ likes: 0, dislikes: 0 });
      await expect(publicService.setCommentReaction(comment.publicId, "like", actor, "another-bank")).rejects.toThrow();
      expect((await publicService.activity(bank!.slug, actor)).ownedCommentIds).toContain(comment.publicId);
      await expect(publicService.deleteComment(bank!.slug, comment.publicId, customerAuth(customers[1]!))).rejects.toThrow();
      await expect(publicService.deleteComment("another-bank", comment.publicId, actor)).rejects.toThrow();
      await publicService.addComment(target.publicId, { body: "Ответ другого участника", parentId: comment.publicId }, customerAuth(customers[1]!), bank!.slug);
      await publicService.deleteComment(bank!.slug, comment.publicId, actor);
      const remaining = (await readTarget()).comments;
      expect(remaining.some(c => c.publicId === comment.publicId)).toBe(false);
      expect(remaining.find(c => c.body === "Ответ другого участника")?.replyTo).toMatchObject({ publicId: null });
      expect(remaining.some(c => c.body === "Спасибо")).toBe(true);
      expect((await publicService.activity(bank!.slug, actor)).ownedCommentIds).not.toContain(comment.publicId);
      await expect(publicService.setCommentReaction(comment.publicId, "like", actor, bank!.slug)).rejects.toThrow();
      await expect(publicService.deleteComment(bank!.slug, comment.publicId, actor)).rejects.toThrow();
      const filtered = await crm.listReviews(users[0]!.id, undefined, "new", bank!.publicId);
      expect(filtered.items.every(item => item.bankPublicId === bank!.publicId)).toBe(true);
      expect(filtered.items.length).toBe(20);
      expect((await crm.listReviews(users[0]!.id, filtered.nextCursor!, "new", bank!.publicId)).items.some(item => item.publicId === created[0]!.publicId)).toBe(true);
      expect((await crm.listReviews(users[0]!.id, undefined, "all", randomUUID())).items).toEqual([]);
      await expect(crm.listReviews(users[0]!.id, undefined, "all", "invalid")).rejects.toThrow("Invalid bank ID.");
      expect((await crm.reviewBanks()).some(item => item.publicId === bank!.publicId)).toBe(true);
      const input = { title: "Edited review", body: "Updated full review text with more than thirty characters.",
        openingRating: 3, productRating: 3, serviceRating: 3, digitalRating: 3, transparencyRating: 3,
        updatedAt: filtered.items[0]!.updatedAt };
      const updated = await crm.update(target.publicId, input, crmAuth, "review-edit-test");
      expect(updated).toMatchObject({ rating: 3, title: input.title, pros: null, cons: null });
      expect((await publicService.list(bank!.slug)).items.find(item => item.publicId === target.publicId)).toMatchObject({ title: input.title, body: input.body, rating: 3, pros: null });
      await expect(crm.update(target.publicId, input, crmAuth, "review-conflict-test")).rejects.toThrow("Отзыв уже изменён");
      const editLogs = await tx.select().from(auditLogs).where(eq(auditLogs.requestId, "review-edit-test"));
      expect(editLogs).toHaveLength(1);
      expect(editLogs[0]!.beforeState).toMatchObject({ title: target.title });
      expect(editLogs[0]!.afterState).toMatchObject({ title: input.title });
      await crm.markRead(target.publicId, users[0]!.id);
      await crm.markRead(target.publicId, users[0]!.id);
      expect((await crm.unreadCount(users[0]!.id)).count).toBe(countBefore + 21);
      expect((await crm.listReviews(users[0]!.id)).items.find(item => item.publicId === target.publicId)?.isNew).toBe(false);
      expect((await crm.listReviews(users[1]!.id)).items.find(item => item.publicId === target.publicId)?.isNew).toBe(true);
      await crm.archive(target.publicId, crmAuth, "review-delete-test");
      await expect(crm.update(target.publicId, { ...input, updatedAt: updated.updatedAt }, crmAuth, "review-archived-test")).rejects.toThrow("Отзыв не найден");
      expect((await crm.listReviews(users[0]!.id)).items.some(item => item.publicId === target.publicId)).toBe(false);
      expect((await publicService.list(bank!.slug)).summary.totalCount).toBe(before.summary.totalCount + 21);
      expect((await publicService.list(bank!.slug)).items.some(item => item.publicId === target.publicId)).toBe(false);
      await expect(crm.markRead(target.publicId, users[0]!.id)).rejects.toThrow("Review not found.");
      await expect(publicService.setReviewReaction(target.publicId, "like", customerAuth(customers[0]!))).rejects.toThrow("Review not found.");
      const logs = await tx.select().from(auditLogs).where(eq(auditLogs.requestId, "review-delete-test"));
      expect(logs).toHaveLength(1);
      expect(logs[0]!.action).toBe("bank_review.archived");
      const owner = customerAuth(customers[21]!);
      const metadata = { ipAddress: "127.0.0.1", requestId: "review-own-test" };
      const own = await publicService.create(bank!.slug, { ...input, title: "Мой отзыв", body: "Удобно" }, owner, metadata);
      const ownInput = { ...input, title: "Обновлённый отзыв", body: "Хорошо", updatedAt: own.updatedAt };
      await expect(publicService.updateOwn(bank!.slug, own.publicId, ownInput, actor, metadata)).rejects.toThrow("Отзыв не найден");
      await expect(publicService.deleteOwn(bank!.slug, own.publicId, actor, metadata)).rejects.toThrow("Отзыв не найден");
      await expect(publicService.updateOwn("another-bank", own.publicId, ownInput, owner, metadata)).rejects.toThrow();
      const ownUpdated = await publicService.updateOwn(bank!.slug, own.publicId, ownInput, owner, metadata);
      expect(ownUpdated).toMatchObject({ title: ownInput.title, body: "Хорошо", status: "published", rating: 3 });
      expect(ownUpdated.updatedAt).not.toBe(own.updatedAt);
      expect((await publicService.list(bank!.slug)).items.find(r => r.publicId === own.publicId)?.body).toBe("Хорошо");
      await expect(publicService.updateOwn(bank!.slug, own.publicId, ownInput, owner, metadata)).rejects.toThrow("Отзыв уже изменён");
      await publicService.addComment(own.publicId, { body: "Сохраняемый ответ" }, actor, bank!.slug);
      await publicService.deleteOwn(bank!.slug, own.publicId, owner, metadata);
      expect(await publicService.mine(bank!.slug, owner)).toBeNull();
      expect((await publicService.list(bank!.slug)).items.some(r => r.publicId === own.publicId)).toBe(false);
      await expect(publicService.updateOwn(bank!.slug, own.publicId, { ...ownInput, updatedAt: ownUpdated.updatedAt }, owner, metadata)).rejects.toThrow("Отзыв не найден");
      await expect(publicService.deleteOwn(bank!.slug, own.publicId, owner, metadata)).rejects.toThrow();
      const ownLogs = await tx.select().from(auditLogs).where(eq(auditLogs.requestId, metadata.requestId));
      expect(ownLogs.map(log => log.action)).toEqual(expect.arrayContaining(["bank_review.customer_updated", "bank_review.customer_archived"]));
      expect((await publicService.create(bank!.slug, { ...input, title: "Новый отзыв", body: "Да" }, owner, metadata)).status).toBe("published");
      throw rollback;
    })).rejects.toBe(rollback);
  } finally { await connection.close(); }
});
