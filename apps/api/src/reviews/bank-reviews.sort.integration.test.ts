import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  createDatabaseConnection,
  type DatabaseConnection
} from "@bank-scanner/database/connection";
import {
  banks,
  bankReviews,
  bankReviewReactions,
  customerAccounts
} from "@bank-scanner/database/schema";
import { expect, it } from "vitest";
import { AuditService } from "../audit/audit.service.js";
import { BankReviewsService } from "./bank-reviews.service.js";

it.skipIf(!process.env.REVIEW_TEST_DATABASE_URL)(
  "sorts all reviews before pagination and keeps aggregate ratings stable",
  async () => {
    const connection = createDatabaseConnection({
      connectionString: process.env.REVIEW_TEST_DATABASE_URL!,
      applicationName: "review-sort-rollback-test",
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 5000,
      maxConnections: 1
    });
    const rollback = new Error("ROLLBACK_SORT_TEST");
    try {
      await expect(
        connection.database.transaction(async (tx) => {
          const scoped = {
            ...connection,
            database: tx as unknown as DatabaseConnection["database"]
          };
          const service = new BankReviewsService(scoped, new AuditService(scoped));
          const [bank] = await tx
            .insert(banks)
            .values({ slug: `sort-${randomUUID()}`, name: "Sorting test", status: "active" })
            .returning();
          const customers = await tx
            .insert(customerAccounts)
            .values(
              Array.from({ length: 35 }, () => ({
                email: randomUUID() + "@example.invalid",
                displayName: "Sorting test",
                passwordHash: "not-a-login-hash"
              }))
            )
            .returning();
          const rows = await tx
            .insert(bankReviews)
            .values(
              customers.map((customer, index) => {
                const rating = (index % 5) + 1;
                const date = new Date(Date.UTC(2026, 0, 1, 0, index));
                return {
                  bankId: bank!.id,
                  customerId: customer.id,
                  title: `Review ${index}`,
                  body: "Test",
                  status: "published",
                  publishedAt: date,
                  createdAt: date,
                  rating: String(rating),
                  productRating: rating,
                  openingRating: rating,
                  serviceRating: rating,
                  digitalRating: rating,
                  transparencyRating: rating
                };
              })
            )
            .returning();
          await tx.insert(bankReviewReactions).values([
            { reviewId: rows[0]!.id, customerId: customers[1]!.id, type: "like" },
            { reviewId: rows[0]!.id, customerId: customers[2]!.id, type: "dislike" },
            { reviewId: rows[1]!.id, customerId: customers[3]!.id, type: "like" }
          ]);
          const newest = await service.list(bank!.slug, { sort: "newest", page: 1 });
          expect(newest.items.map((item) => item.title)).toEqual(
            Array.from({ length: 10 }, (_, i) => `Review ${34 - i}`)
          );
          expect(newest.summary).toMatchObject({
            totalCount: 35,
            averageRating: "3.00",
            criteria: { productRating: 3, serviceRating: 3 }
          });
          for (const sort of ["positive", "negative", "most_rated"] as const) {
            const pages = [];
            for (let page = 1; page <= 4; page++)
              pages.push(await service.list(bank!.slug, { sort, page }));
            const items = pages.flatMap((page) => page.items);
            expect(items).toHaveLength(35);
            expect(new Set(items.map((item) => item.publicId)).size).toBe(35);
            for (const page of pages) expect(page.summary).toEqual(newest.summary);
            const values = items.map((item) =>
              sort === "most_rated" ? item.likes + item.dislikes : item.rating
            );
            expect(values).toEqual(
              [...values].sort((a, b) => (sort === "negative" ? a - b : b - a))
            );
            if (sort === "most_rated")
              expect(items[0]).toMatchObject({ title: "Review 0", likes: 1, dislikes: 1 });
            expect((await service.list(bank!.slug, { sort, page: 1 })).items).toEqual(
              pages[0]!.items
            );
          }
          expect((await service.list(bank!.slug, { page: 5 })).items).toEqual([]);
          throw rollback;
        })
      ).rejects.toBe(rollback);
    } finally {
      await connection.close();
    }
  },
  30000
);
