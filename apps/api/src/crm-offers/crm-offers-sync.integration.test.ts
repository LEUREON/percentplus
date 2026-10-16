import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { createDatabaseConnection } from "@bank-scanner/database/connection";
import {
  banks,
  crmUsers,
  depositOffers,
  depositProducts,
  depositOfferVersions,
  interestRateBands,
  productEditorDrafts
} from "@bank-scanner/database/schema";
import type { CrmAuthContext } from "../auth/auth.types.js";
import { CrmOffersSyncService } from "./crm-offers-sync.service.js";
import { transferValues } from "./fixtures/transfer-values.js";
import { CatalogService } from "../catalog/catalog.service.js";
const url = process.env.OFFERS_SYNC_TEST_DATABASE_URL;
const enabled = !!url && new URL(url).pathname.startsWith("/offers_sync_test_");
describe.skipIf(!enabled)("published offers import/export in an isolated database", () => {
  const connection = createDatabaseConnection({
    connectionString: url ?? "postgres://unused",
    applicationName: "offers-sync-test",
    connectionTimeoutMillis: 2000,
    idleTimeoutMillis: 1000,
    maxConnections: 2
  });
  const service = new CrmOffersSyncService(connection);
  const catalog = new CatalogService(connection);
  let auth: CrmAuthContext, bankPublicId: string;
  const file = (deposit = false) => ({
    formatVersion: 2,
    items: [
      {
        offerId: randomUUID(),
        productPublicId: randomUUID(),
        bankPublicId,
        bankName: "Transfer bank",
        productName: deposit ? "Тестовый вклад" : "Тестовый счёт",
        extraConditions: { editorValues: transferValues(bankPublicId, deposit) }
      }
    ]
  });
  const serializedExport = async () => JSON.parse(JSON.stringify(await service.exportRates()));
  beforeAll(async () => {
    const [actor] = await connection.database
      .insert(crmUsers)
      .values({
        email: `${randomUUID()}@example.test`,
        displayName: "Transfer test",
        passwordHash: "unused"
      })
      .returning();
    auth = {
      user: actor!,
      csrfTokenHash: "unused",
      expiresAt: new Date(Date.now() + 60000),
      permissions: ["catalog.offer.write"],
      roles: [],
      sessionId: 1n,
      sessionPublicId: randomUUID()
    };
  });
  beforeEach(async () => {
    await connection.database.execute(
      sql`TRUNCATE catalog.product_editor_draft, catalog.bank, catalog.deposit_product, catalog.deposit_offer, catalog.deposit_offer_version, catalog.interest_rate_band CASCADE`
    );
    const [bank] = await connection.database
      .insert(banks)
      .values({ slug: "transfer-bank", name: "Transfer bank", status: "active" })
      .returning();
    bankPublicId = bank!.publicId;
  });
  afterAll(async () => {
    await connection.close();
  });
  it("round-trips all account variants and the deposit preset without losing product type or CRM values", async () => {
    const account = file(),
      deposit = file(true);
    const input = { formatVersion: 2, items: [...account.items, ...deposit.items] };
    expect(await service.importRates(input, auth)).toMatchObject({
      createdCount: 2,
      updatedCount: 0
    });
    const exported = await serializedExport();
    expect(exported.items).toHaveLength(2);
    for (const item of input.items) {
      const output = exported.items.find(
        (row: { offerId: string }) => row.offerId === item.offerId
      );
      expect(output.extraConditions.editorValues).toEqual(item.extraConditions.editorValues);
      expect(output.productType).toBe(item.extraConditions.editorValues.productType);
      expect(output.productPublicId).toBe(item.productPublicId);
      const [draft] = await connection.database
        .select()
        .from(productEditorDrafts)
        .where(eq(productEditorDrafts.offerPublicId, item.offerId));
      expect(draft!.values).toEqual(item.extraConditions.editorValues);
      expect(draft!.publishedRevision).toBe(draft!.revision);
    }
    await service.importRates(exported, auth);
    expect((await serializedExport()).items).toEqual(exported.items);
    expect(await connection.database.select().from(depositOffers)).toHaveLength(2);
  });
  it("rebuilds stale bands and updates the existing CRM draft on reimport", async () => {
    const input = file();
    await service.importRates(input, auth);
    const exported = await serializedExport();
    const item = exported.items[0];
    item.extraConditions.editorValues.rates[0].ratePercent = 10;
    item.extraConditions.editorValues.rates[1].interestPayment.frequencyDescription =
      "Изменённый текст выплаты";
    const [before] = await connection.database.select().from(productEditorDrafts);
    expect(await service.importRates(exported, auth)).toMatchObject({
      updatedCount: 1,
      createdCount: 0
    });
    const [draft] = await connection.database.select().from(productEditorDrafts);
    expect(draft!.publicId).toBe(before!.publicId);
    expect(draft!.revision).toBe(before!.revision + 1n);
    expect(draft!.values).toEqual(item.extraConditions.editorValues);
    const [offer] = await connection.database.select().from(depositOffers);
    const bands = await connection.database
      .select()
      .from(interestRateBands)
      .where(eq(interestRateBands.offerVersionId, offer!.currentPublishedVersionId!));
    expect(Number(bands.find((b) => b.conditionGroup === "daily")!.nominalRate)).toBe(10);
    expect(bands).toHaveLength(4);
    const versions = await connection.database.select().from(depositOfferVersions);
    expect(versions.filter((v) => v.publicationStatus === "published")).toHaveLength(1);
    expect(versions.filter((v) => v.publicationStatus === "archived")).toHaveLength(1);
  });
  it("supports the old unversioned export and infers account type from editor values", async () => {
    const input = file();
    await service.importRates({ items: input.items }, auth);
    const [product] = await connection.database.select().from(depositProducts);
    expect(product!.productType).toBe("savings_account");
    const exported = await serializedExport();
    delete exported.formatVersion;
    delete exported.items[0].productType;
    expect(await service.importRates(exported, auth)).toMatchObject({
      updatedCount: 1,
      createdCount: 0
    });
  });
  it("remaps bank by name when importing a file from another environment", async () => {
    const input = file();
    input.items[0]!.bankPublicId = randomUUID();
    input.items[0]!.extraConditions.editorValues.bankPublicId = input.items[0]!.bankPublicId;
    await service.importRates(input, auth);
    const [draft] = await connection.database.select().from(productEditorDrafts);
    expect(draft!.values).toMatchObject({ bankPublicId });
  });
  it("imports legacy flat offers and preserves effective rates through reexport", async () => {
    const input = [
      {
        bankPublicId,
        productName: "Старый вклад",
        sourceUrl: "https://bank.example/legacy",
        openingChannel: "all",
        interestPaymentFrequency: "end_of_term",
        rateBands: [{ rate: "12.5", effectiveRate: "13.1", termFromDays: 180 }]
      }
    ];
    await service.importRates(input, auth);
    const exported = await serializedExport();
    expect(exported.items[0]).toMatchObject({
      productType: "deposit",
      openingChannel: "any",
      interestPaymentFrequency: "at_maturity"
    });
    expect(Number(exported.items[0].rateBands[0].effectiveRate)).toBe(13.1);
    await service.importRates(exported, auth);
    expect((await serializedExport()).items).toEqual(exported.items);
  });
  it("rolls back the entire file when one product is invalid", async () => {
    const input = file();
    input.items.push({
      ...file().items[0]!,
      productName: "Ошибка",
      bankPublicId: randomUUID(),
      bankName: "Банк отсутствует"
    });
    await expect(service.importRates(input, auth)).rejects.toThrow("Продукт 2");
    expect(await connection.database.select().from(depositOffers)).toHaveLength(0);
    expect(await connection.database.select().from(productEditorDrafts)).toHaveLength(0);
  });
  it("rejects incomplete legacy overwrites of modern rules", async () => {
    await service.importRates(file(), auth);
    const exported = await serializedExport();
    delete exported.items[0].extraConditions;
    await expect(service.importRates(exported, auth)).rejects.toThrow(
      "отсутствуют параметры редактора"
    );
    expect((await serializedExport()).items[0].extraConditions.editorValues.rates).toHaveLength(4);
  });
  it("reuses the product offer when an old file omits offerId", async () => {
    await service.importRates(file(), auth);
    const exported = await serializedExport();
    delete exported.items[0].offerId;
    expect(await service.importRates(exported, auth)).toMatchObject({
      createdCount: 0,
      updatedCount: 1
    });
    expect(await connection.database.select().from(depositOffers)).toHaveLength(1);
  });
  it("exposes imported row rules to the public API and filters", async () => {
    const input = file();
    await service.importRates(input, auth);
    const details = await catalog.getDepositOffer(input.items[0]!.offerId);
    expect(details!.offer.editorValues!.rates).toEqual(
      input.items[0]!.extraConditions.editorValues.rates
    );
    expect(details!.offer.rateBands.map((b) => b.accrualRules!.balance).sort()).toEqual([
      "daily",
      "daily",
      "daily",
      "minimum_monthly"
    ]);
    expect(
      details!.offer.rateBands.every((b) => b.interestPayment!.frequency === "calendar_monthly")
    ).toBe(true);
    const minimum = await catalog.listDepositOffers({
      limit: 20,
      sort: "rate_desc",
      accrualBalance: "minimum_monthly",
      interestPaymentFrequency: "calendar_monthly"
    });
    expect(minimum.items).toHaveLength(1);
    expect(minimum.items[0]!.offer.matchedRateId).toBe("minimum");
    const daily = await catalog.listDepositOffers({
      limit: 20,
      sort: "rate_desc",
      accrualBalance: "daily"
    });
    expect(daily.items).toHaveLength(1);
    expect(daily.items[0]!.offer.rates.every((b) => b.accrualRules!.balance === "daily")).toBe(
      true
    );
  });
  it("imports a catalog of hundreds of products and reexports all their variants", async () => {
    const items = Array.from({ length: 250 }, (_, index) => {
      const item = file().items[0]!;
      item.productName = `Счёт ${index + 1}`;
      item.extraConditions.editorValues.name = item.productName;
      return item;
    });
    const input = JSON.parse(JSON.stringify({ formatVersion: 2, items }));
    expect(Buffer.byteLength(JSON.stringify(input))).toBeGreaterThan(1024 * 1024);
    expect(await service.importRates(input, auth)).toMatchObject({
      createdCount: 250,
      updatedCount: 0
    });
    const exported = await serializedExport();
    expect(exported.items).toHaveLength(250);
    expect(
      exported.items.every((item: { rateBands: unknown[] }) => item.rateBands.length === 4)
    ).toBe(true);
  }, 30000);
});
