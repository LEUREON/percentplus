import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { createDatabaseConnection, type DatabaseConnection } from "@bank-scanner/database/connection";
import { banks, crmUsers, depositProducts, depositOffers } from "@bank-scanner/database/schema";
import type { CrmAuthContext } from "../auth/auth.types.js";
import { CatalogService } from "../catalog/catalog.service.js";
import { CrmOffersService } from "./crm-offers.service.js";
import { CrmOfferVersionsService } from "./crm-offer-versions.service.js";
import { CrmCatalogService } from "../crm-catalog/crm-catalog.service.js";
import { parseVersionCreate, parseVersionPatch } from "./crm-offers.input.js";

// Explicit opt-in; fixtures, publication and all failure scenarios roll back together.
it.skipIf(!process.env.CATALOG_TEST_DATABASE_URL)("saves a complete draft atomically, isolates publication, paginates and exposes consistent public data", async () => {
  const connection = createDatabaseConnection({ connectionString: process.env.CATALOG_TEST_DATABASE_URL!, applicationName: "catalog-editor-rollback-test", connectionTimeoutMillis: 5000, idleTimeoutMillis: 5000, maxConnections: 1 });
  const rollback = new Error("ROLLBACK_CATALOG_EDITOR_TEST");
  try {
    await expect(connection.database.transaction(async tx => {
      const scoped = { ...connection, database: tx as unknown as DatabaseConnection["database"] };
      const versions = new CrmOfferVersionsService(scoped);
      const offers = new CrmOffersService(scoped);
      const catalog = new CatalogService(scoped);
      const crm = new CrmCatalogService(scoped);
      const [bank] = await tx.insert(banks).values({ name: "Editor rollback bank", slug: `test-${randomUUID()}`, status: "active" }).returning();
      const [user] = await tx.insert(crmUsers).values({ email: `${randomUUID()}@example.invalid`, displayName: "Test", passwordHash: "not-a-login-hash" }).returning();
      const auth: CrmAuthContext = { csrfTokenHash: "", expiresAt: new Date(), sessionId: 1n, sessionPublicId: randomUUID(), user: user!, roles: ["administrator"], permissions: ["catalog.product.write"] };
      const meta = { ipAddress: "127.0.0.1", requestId: randomUUID() };
      const [product] = await tx.insert(depositProducts).values({ bankId: bank!.id, slug: `test-${randomUUID()}`, name: "Before publication", productType: "deposit" }).returning();
      const offer = await offers.create({ depositProductPublicId: product!.publicId, slug: "main" }, auth, meta);
      const rate = { amountFrom: "1000", amountTo: null, termFromDays: 30, termToDays: 365, nominalRate: "12", effectiveRate: "56.3944" };
      const raw = { currencyCode: "RUB", minAmount: "1000", minTermDays: 30, maxTermDays: 365, interestPaymentFrequency: "at_maturity", openingChannel: "online", earlyTerminationRule: "demand_rate", residentOnly: true, sourceUrl: "https://example.org/tariff", sourceCheckedAt: new Date().toISOString(), showEffectiveRate: false, earlyTerminationText: "Special early closure", productLinks: [{ label: "Tariff", url: "https://example.org/tariff", isPrimary: true }], conditions: [{ title: "Info", description: "Not a rate condition", required: false, affectsRate: false }], rateBands: [rate], extraConditions: { marker: "preserve", productDraft: { revision: "1", name: "Published title", slug: product!.slug, productType: "deposit" } } };
      await expect(versions.create(offer.publicId, parseVersionCreate(raw), { ...auth, permissions: [] }, meta)).rejects.toThrow("catalog.product.write");
      let version = await versions.create(offer.publicId, parseVersionCreate(raw), auth, meta);
      expect(version.rateBands).toHaveLength(1);
      expect(version.conditions[0]).toMatchObject({ required: false, affectsRate: false });
      expect((await crm.getProduct(product!.publicId)).name).toBe("Before publication");
      version = await versions.update(offer.publicId, version.versionNumber, parseVersionPatch({ revision: version.revision, showEffectiveRate: false }), auth, meta);
      expect(version.extraConditions).toMatchObject({ marker: "preserve", productDraft: { name: "Published title" } });
      version = await versions.update(offer.publicId, version.versionNumber, parseVersionPatch({ revision: version.revision, currencyCode: "CNY", rateBands: [{ ...rate, nominalRate: "4" }] }), auth, meta);
      expect(version.rateBands[0]).toMatchObject({ currencyCode: "CNY", nominalRate: "4.0000" });
      await expect(versions.update(offer.publicId, version.versionNumber, { revision: BigInt(version.revision), currencyCode: "USD", rateBands: [{ ...rate, nominalRate: "101" }] }, auth, meta)).rejects.toThrow();
      const unchanged = await versions.get(offer.publicId, version.versionNumber);
      expect(unchanged.revision).toBe(version.revision);
      expect(unchanged.currencyCode).toBe("CNY");
      expect(unchanged.rateBands[0]?.currencyCode).toBe("CNY");
      await expect(versions.update(offer.publicId, version.versionNumber, { revision: 1n, showEffectiveRate: true }, auth, meta)).rejects.toThrow();
      const publish = async (v: typeof version, id = offer.publicId) => {
        v = await versions.submit(id, v.versionNumber, BigInt(v.revision), auth, meta);
        v = await versions.approve(id, v.versionNumber, BigInt(v.revision), auth, meta);
        return versions.publish(id, v.versionNumber, BigInt(v.revision), auth, meta);
      };
      version = await publish(version);
      expect((await crm.getProduct(product!.publicId)).name).toBe("Published title");
      const page = await catalog.listDepositOffers({ bankSlugs: [bank!.slug], currency: "CNY", termDays: [30], limit: 100, sort: "rate_desc" });
      expect(page.items).toHaveLength(1);
      expect(page.items[0]!.offer).toMatchObject({ showEffectiveRate: false, earlyTerminationText: "Special early closure", productLinks: raw.productLinks, matchedTermDays: 30 });
      expect(Number(page.items[0]!.offer.effectiveRate)).toBeCloseTo(4 * 30 / 365, 4);
      expect((await catalog.listDepositOffers({ bankSlugs: [bank!.slug], nonResident: true, limit: 100, sort: "rate_desc" })).items).toEqual([]);
      const pending = await versions.create(offer.publicId, parseVersionCreate({ ...raw, extraConditions: { productDraft: { ...raw.extraConditions.productDraft, revision: "2", name: "Not published yet" } } }), auth, meta);
      expect((await crm.getProduct(product!.publicId)).name).toBe("Published title");
      await tx.update(depositProducts).set({ revision: sql`${depositProducts.revision} + 1`, name: "Concurrent edit" }).where(eq(depositProducts.id, product!.id));
      await expect(publish(pending)).rejects.toThrow("Product details changed");
      expect((await offers.get(offer.publicId)).currentPublishedVersionNumber).toBe(version.versionNumber);
      const shortOffer = await offers.create({ depositProductPublicId: product!.publicId, slug: "short" }, auth, meta);
      const longOffer = await offers.create({ depositProductPublicId: product!.publicId, slug: "long" }, auth, meta);
      for (const [item, days, rateValue] of [[shortOffer, 30, "20"], [longOffer, 365, "12"]] as const) {
        const v = await versions.create(item.publicId, parseVersionCreate({ ...raw, minTermDays: days, maxTermDays: days, extraConditions: {}, rateBands: [{ ...rate, termFromDays: days, termToDays: days, nominalRate: rateValue }] }), auth, meta);
        await publish(v, item.publicId);
      }
      const income = await catalog.listDepositOffers({ bankSlugs: [bank!.slug], currency: "RUB", amount: "100000", limit: 100, sort: "income_desc" });
      expect(income.items.map(item => item.publicId)).toEqual([longOffer.publicId, shortOffer.publicId]);
      const stepped = await offers.create({ depositProductPublicId: product!.publicId, slug: "stepped" }, auth, meta);
      const indexed = await offers.create({ depositProductPublicId: product!.publicId, slug: "indexed" }, auth, meta);
      for (const [item, terms] of [
        [stepped, { rateModel: "stepped", periods: [{ fromDay: 1, toDay: 90, rate: 20 }], followingRate: "8" }],
        [indexed, { rateModel: "indexed", indexFormula: "Ключевая ставка + 1%", indexReview: "На следующий день" }]
      ] as const) {
        const v = await versions.create(item.publicId, parseVersionCreate({ ...raw, minTermDays: 365, maxTermDays: 365, extraConditions: { terms }, rateBands: [{ ...rate, termFromDays: 365, termToDays: 365, nominalRate: "20" }] }), auth, meta);
        await publish(v, item.publicId);
      }
      const advancedIncome = await catalog.listDepositOffers({ bankSlugs: [bank!.slug], currency: "RUB", amount: "100000", limit: 100, sort: "income_desc" });
      expect(advancedIncome.items.map(item => item.publicId)).toEqual([longOffer.publicId, stepped.publicId, shortOffer.publicId, indexed.publicId]);
      expect(advancedIncome.items[1]!.offer.effectiveRate).toBe(((90 * 20 + 275 * 8) / 365).toFixed(4));
      expect(advancedIncome.items[3]!.offer.effectiveRate).toBeNull();
      const fixtures = await tx.insert(depositProducts).values(Array.from({ length: 105 }, () => ({ bankId: bank!.id, name: "Pagination fixture", slug: `test-${randomUUID()}` }))).returning();
      await tx.insert(depositOffers).values(fixtures.map(item => ({ depositProductId: item.id, slug: "main" })));
      const ids: string[] = []; let cursor: string | null | undefined;
      do { const page = await crm.listProducts(cursor ?? undefined); ids.push(...page.items.map(item => item.publicId)); cursor = page.nextCursor; } while (cursor);
      expect(new Set(ids).size).toBe(ids.length);
      expect(fixtures.every(item => ids.includes(item.publicId))).toBe(true);
      const offerIds: string[] = []; cursor = null;
      do { const page = await offers.list(cursor ?? undefined); offerIds.push(...page.items.map(item => item.product.publicId)); cursor = page.nextCursor; } while (cursor);
      expect(fixtures.every(item => offerIds.includes(item.publicId))).toBe(true);
      throw rollback;
    })).rejects.toBe(rollback);
  } finally { await connection.close(); }
}, 30000);
