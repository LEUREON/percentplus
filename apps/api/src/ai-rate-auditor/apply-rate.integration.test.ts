import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createDatabaseConnection } from "@bank-scanner/database/connection";
import {
  aiAuditorState,
  auditLogs,
  banks,
  depositOffers,
  depositProducts,
  interestRateBands,
  depositOfferVersions,
  productEditorDrafts,
  crmUsers,
  crmUserRoles,
  roles,
  rolePermissions,
  permissions
} from "@bank-scanner/database/schema";
import type { ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import type {
  AiAuditComparison,
  AiAuditRunRecord,
  AiAuditVerdict,
  ApplyAiRateRequest
} from "@bank-scanner/contracts/ai-rate-auditor";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { publishEditorDraft } from "../crm-catalog/publish-editor-draft.js";
import { AiRateAuditorService, DEFAULT_SETTINGS } from "./ai-rate-auditor.service.js";
import { DocumentParserService } from "./document-parser.service.js";
import { GeminiClientService } from "./gemini-client.service.js";
import { buildAuditTargets } from "./audit-targets.js";

const url = process.env.AI_APPLY_TEST_DATABASE_URL;
const enabled = !!url && new URL(url).pathname.startsWith("/ai_auditor_test_apply_");
describe.skipIf(!enabled)("atomic application and publication of AI rates", () => {
  const connection = createDatabaseConnection({
    connectionString: url ?? "postgres://unused",
    applicationName: "ai-apply-test",
    connectionTimeoutMillis: 2000,
    idleTimeoutMillis: 1000,
    maxConnections: 5
  });
  const service = new AiRateAuditorService(
    connection,
    new DocumentParserService(),
    new GeminiClientService()
  );
  let template: ProductEditorValues, request: CrmAuthenticatedRequest, input: ApplyAiRateRequest;
  let draftId: string, comparison: AiAuditComparison, run: AiAuditRunRecord;
  beforeAll(async () => {
    const [bank] = await connection.database
      .insert(banks)
      .values({ slug: `test-${randomUUID()}`, name: "AI application test bank", status: "active" })
      .returning();
    const [actor] = await connection.database
      .insert(crmUsers)
      .values({
        email: `${randomUUID()}@example.test`,
        displayName: "Rate reviewer",
        passwordHash: "test-unused"
      })
      .returning();
    const operation = { enabled: false, text: "", hasConditions: false, conditions: "" };
    template = {
      schemaVersion: 1,
      bankPublicId: bank!.publicId,
      name: "Test",
      productType: "deposit",
      openingChannel: "any",
      minAmountOnline: 10000,
      minAmountBranch: 10000,
      currencyCode: "RUB",
      interestPayment: {
        frequency: "at_maturity",
        destination: "separate_account",
        frequencyDescription: "",
        destinationDescription: ""
      },
      rates: [
        {
          id: "base",
          tableVersion: 1,
          variantName: "Базовая",
          rateKind: "base",
          termMode: "exact",
          termFromDays: 180,
          termToDays: null,
          amountFrom: 10000,
          amountTo: null,
          ratePercent: 10,
          openingChannel: "any",
          includeCapitalization: false,
          capitalizationFrequency: "monthly",
          calculationDays: null,
          manualReturn: null,
          titles: {},
          descriptions: {},
          customTitle: ""
        }
      ],
      operations: {
        replenishment: { ...operation },
        withdrawal: { ...operation },
        renewal: { ...operation }
      },
      earlyClosure: { kind: "recalculate", rate: 0.01, rateInput: "0,01", descriptions: {} },
      conditions: { enabled: false, items: [] },
      actionLinks: [
        { id: "open", label: "Открыть", url: "https://example.test/deposit", showOnCard: true }
      ]
    };
    request = {
      id: randomUUID(),
      ip: "127.0.0.1",
      crmAuth: { user: actor }
    } as unknown as CrmAuthenticatedRequest;
  });
  async function draft() {
    const [row] = await connection.database
      .select()
      .from(productEditorDrafts)
      .where(eq(productEditorDrafts.publicId, draftId));
    return row!;
  }
  async function offer() {
    const [row] = await connection.database
      .select()
      .from(depositOffers)
      .where(eq(depositOffers.publicId, input.offerPublicId));
    return row!;
  }
  beforeEach(async () => {
    await connection.database
      .insert(aiAuditorState)
      .values({ key: "primary", data: {} })
      .onConflictDoNothing();
    draftId = randomUUID();
    await connection.database.insert(productEditorDrafts).values({
      publicId: draftId,
      values: { ...template, name: "AI apply test " + draftId },
      lastMutationId: randomUUID(),
      createdBy: request.crmAuth!.user.id
    });
    const published = await connection.database.transaction((tx) =>
      publishEditorDraft(tx, draftId, 1n, request)
    );
    input = { offerPublicId: published.offerPublicId!, runId: randomUUID(), targetId: "" };
    const o = await offer();
    const [version] = await connection.database
      .select()
      .from(depositOfferVersions)
      .where(eq(depositOfferVersions.id, o.currentPublishedVersionId!));
    const target = buildAuditTargets([], version!.extraConditions).find(
      (t) => t.kind === "base_rate" && t.unit === "percent"
    )!;
    comparison = {
      ...target,
      after: Number(target.before) + 0.25,
      status: "mismatch",
      confidence: "high",
      comparable: true,
      evidenceVerified: true,
      sourceId: "S1",
      sourceQuote: "Test tariff",
      explanation: "Test comparison"
    };
    input.targetId = target.id;
    const verdict: AiAuditVerdict = {
      scope: "rates_only",
      status: "mismatch",
      detectedRate: null,
      currentRate: 14,
      difference: null,
      confidence: "high",
      summary: "Test",
      sourceQuote: "Test tariff",
      conditionsFound: "",
      recommendation: "",
      sourceName: "Test",
      sourceType: "text",
      checkedAt: new Date().toISOString(),
      durationMs: 1,
      comparisons: [comparison]
    };
    run = {
      id: input.runId,
      startedAt: verdict.checkedAt,
      finishedAt: verdict.checkedAt,
      status: "completed",
      triggeredBy: "manual_single",
      total: 1,
      completed: 1,
      matchedCount: 0,
      mismatchCount: 1,
      errorCount: 0,
      logs: [],
      items: [
        { offerPublicId: input.offerPublicId, bankName: "Test", productName: "Test", verdict }
      ]
    };
    await connection.database
      .update(aiAuditorState)
      .set({
        data: { history: [run], depositConfigs: { [input.offerPublicId]: { lastResult: verdict } } }
      })
      .where(eq(aiAuditorState.key, "primary"));
  });
  afterAll(async () => connection.close());
  it("derives the audit source from the current published button and keeps explicit overrides", async () => {
    const config = () =>
      service
        .getStatus()
        .then((status) => status.deposits.find((d) => d.offerPublicId === input.offerPublicId)!);
    expect(await config()).toMatchObject({
      sourceUrl: "https://example.test/deposit",
      sourceUrlOrigin: "button",
      sourceUrlOverride: ""
    });
    await service.updateDepositConfig(input.offerPublicId, {
      offerPublicId: input.offerPublicId,
      sourceUrl: "https://example.test/rates.pdf"
    });
    expect(await config()).toMatchObject({
      sourceUrl: "https://example.test/rates.pdf",
      sourceUrlOrigin: "manual"
    });
    await service.updateDepositConfig(input.offerPublicId, {
      offerPublicId: input.offerPublicId,
      sourceUrl: ""
    });
    const current = await draft();
    const values = structuredClone(current.values) as ProductEditorValues;
    values.actionLinks[0]!.url = "https://example.test/new-deposit-page";
    await connection.database
      .update(productEditorDrafts)
      .set({ values, revision: current.revision + 1n })
      .where(eq(productEditorDrafts.publicId, draftId));
    await connection.database.transaction((tx) =>
      publishEditorDraft(tx, draftId, current.revision + 1n, request)
    );
    expect(await config()).toMatchObject({
      sourceUrl: "https://example.test/new-deposit-page",
      sourceUrlOrigin: "button",
      sourceUrlOverride: ""
    });
    const [stored] = await connection.database
      .select()
      .from(aiAuditorState)
      .where(eq(aiAuditorState.key, "primary"));
    expect(
      (stored!.data as { depositConfigs: Record<string, { sourceUrl: string }> }).depositConfigs[
        input.offerPublicId
      ]!.sourceUrl
    ).toBe("");
  });
  it("publishes only the selected rate, retains history and records who applied it", async () => {
    const before = await draft(),
      oldOffer = await offer();
    const result = await service.applyRate({ ...input, after: 99 } as ApplyAiRateRequest, request);
    expect(result.alreadyApplied).toBe(false);
    const after = await draft(),
      newOffer = await offer();
    expect(newOffer.currentPublishedVersionId).not.toBe(oldOffer.currentPublishedVersionId);
    expect(after.revision).toBe(after.publishedRevision);
    const expected = structuredClone(before.values) as ProductEditorValues;
    expected.rates.find((r) => `rate:${r.id}` === comparison.id)!.ratePercent =
      comparison.after as number;
    expect(after.values).toEqual(expected);
    const bands = await connection.database
      .select()
      .from(interestRateBands)
      .where(eq(interestRateBands.offerVersionId, newOffer.currentPublishedVersionId!));
    expect(bands.some((b) => Number(b.nominalRate) === comparison.after)).toBe(true);
    const [version] = await connection.database
      .select()
      .from(depositOfferVersions)
      .where(eq(depositOfferVersions.id, newOffer.currentPublishedVersionId!));
    expect(
      (version!.extraConditions as { editorValues: ProductEditorValues }).editorValues
    ).toEqual(expected);
    const old = await connection.database
      .select()
      .from(depositOfferVersions)
      .where(eq(depositOfferVersions.id, oldOffer.currentPublishedVersionId!));
    expect(old[0]!.publicationStatus).toBe("archived");
    const logs = await connection.database
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityPublicId, draftId));
    expect(
      logs.some(
        (l) => l.action === "catalog.ai_rate.applied" && l.actorUserId === request.crmAuth!.user.id
      )
    ).toBe(true);
  });
  it("creates an editor draft from the published snapshot when none exists", async () => {
    await connection.database
      .delete(productEditorDrafts)
      .where(eq(productEditorDrafts.publicId, draftId));
    const result = await service.applyRate(input, request);
    expect(result.alreadyApplied).toBe(false);
    const [created] = await connection.database
      .select()
      .from(productEditorDrafts)
      .where(eq(productEditorDrafts.offerPublicId, input.offerPublicId));
    expect(created!.revision).toBe(created!.publishedRevision);
    expect((created!.values as ProductEditorValues).rates[0]!.ratePercent).toBe(comparison.after);
  });
  it("concurrent duplicate clicks publish exactly once", async () => {
    const before = await draft();
    const results = await Promise.all([
      service.applyRate(input, request),
      service.applyRate(input, request)
    ]);
    expect(results.map((r) => r.alreadyApplied).sort()).toEqual([false, true]);
    expect((await draft()).revision).toBe(before.revision + 2n);
  });
  it("refuses to publish unrelated pending draft edits", async () => {
    const before = await draft(),
      original = await offer();
    await connection.database
      .update(productEditorDrafts)
      .set({ revision: before.revision + 1n })
      .where(eq(productEditorDrafts.publicId, draftId));
    await expect(service.applyRate(input, request)).rejects.toThrow("неопубликованные");
    expect((await offer()).currentPublishedVersionId).toBe(original.currentPublishedVersionId);
  });
  it("rejects a stale report after the published rate changes", async () => {
    const before = await draft();
    const values = structuredClone(before.values) as ProductEditorValues;
    values.rates.find((r) => `rate:${r.id}` === comparison.id)!.ratePercent = 5;
    await connection.database
      .update(productEditorDrafts)
      .set({ values, revision: before.revision + 1n })
      .where(eq(productEditorDrafts.publicId, draftId));
    await connection.database.transaction((tx) =>
      publishEditorDraft(tx, draftId, before.revision + 1n, request)
    );
    const original = await offer();
    await expect(service.applyRate(input, request)).rejects.toThrow("изменились после анализа");
    expect((await offer()).currentPublishedVersionId).toBe(original.currentPublishedVersionId);
  });
  it("preserves legacy product type while changing only the published rate", async () => {
    const original = await offer();
    await connection.database
      .update(depositProducts)
      .set({ productType: "savings_account" })
      .where(eq(depositProducts.id, original.depositProductId));
    await service.applyRate(input, request);
    const [product] = await connection.database
      .select()
      .from(depositProducts)
      .where(eq(depositProducts.id, original.depositProductId));
    expect(product!.productType).toBe("savings_account");
    expect((await draft()).values).toMatchObject({ productType: "deposit" });
  });
  it("does not overwrite product metadata edited outside the published snapshot", async () => {
    const original = await offer();
    await connection.database
      .update(depositProducts)
      .set({ name: "Renamed after publication" })
      .where(eq(depositProducts.id, original.depositProductId));
    await expect(service.applyRate(input, request)).rejects.toThrow(
      "Основные данные продукта изменились"
    );
    expect((await offer()).currentPublishedVersionId).toBe(original.currentPublishedVersionId);
  });
  it("rejects all former whole-card and condition mutations", async () => {
    const before = await draft(),
      original = await offer();
    await expect(service.applyChanges(input, request)).rejects.toThrow("отключено");
    await expect(service.removeCondition(input, request)).rejects.toThrow("не может");
    expect(await draft()).toEqual(before);
    expect((await offer()).currentPublishedVersionId).toBe(original.currentPublishedVersionId);
  });
  it.each(["old_report", "uncertain", "text", "override"])(
    "rejects unsafe %s applications and retains the reason",
    async (kind) => {
      const verdict = run.items[0]!.verdict;
      if (kind === "old_report") delete verdict.scope;
      if (kind === "uncertain") verdict.comparisons![0]!.confidence = "medium";
      if (kind === "text") verdict.comparisons![0]!.unit = "text";
      await connection.database
        .update(aiAuditorState)
        .set({
          data: {
            history: [run],
            depositConfigs: { [input.offerPublicId]: { lastResult: verdict } }
          }
        })
        .where(eq(aiAuditorState.key, "primary"));
      const before = await draft(),
        original = await offer();
      await expect(
        service.applyRate(kind === "override" ? { ...input, value: 99 } : input, request)
      ).rejects.toThrow();
      expect(await draft()).toEqual(before);
      expect((await offer()).currentPublishedVersionId).toBe(original.currentPublishedVersionId);
      const result = (await service.getStatus()).history[0]!.items[0]!.verdict.comparisons![0]!;
      expect(result.application).toBeUndefined();
      expect(result.applicationError).toBeTruthy();
    }
  );
  it.each([true, false])(
    "automatic completion respects current publishing rights: %s",
    async (granted) => {
      if (granted) {
        const [role] = await connection.database
          .insert(roles)
          .values({ code: `ai_test_${randomUUID().replaceAll("-", "")}`, name: "AI test" })
          .returning();
        await connection.database
          .insert(crmUserRoles)
          .values({ userId: request.crmAuth!.user.id, roleId: role!.id });
        for (const code of ["catalog.product.write", "catalog.version.publish"]) {
          const [permission] = await connection.database
            .select()
            .from(permissions)
            .where(eq(permissions.code, code));
          await connection.database
            .insert(rolePermissions)
            .values({ roleId: role!.id, permissionId: permission!.id });
        }
      } else
        await connection.database
          .delete(crmUserRoles)
          .where(eq(crmUserRoles.userId, request.crmAuth!.user.id));
      const verdict = structuredClone(run.items[0]!.verdict);
      run.status = "running";
      run.completed = 0;
      run.items = [];
      const settings = { ...DEFAULT_SETTINGS, autoApplyChanges: true };
      await connection.database
        .update(aiAuditorState)
        .set({
          data: { settings, automationActorId: request.crmAuth!.user.publicId, history: [run] }
        })
        .where(eq(aiAuditorState.key, "primary"));
      const dep = (await service.getStatus()).deposits.find(
        (d) => d.offerPublicId === input.offerPublicId
      )!;
      const internals = service as unknown as {
        audit: () => Promise<AiAuditVerdict>;
        executeRun: (...args: unknown[]) => Promise<unknown>;
      };
      const mock = vi.spyOn(internals, "audit").mockResolvedValue(verdict);
      try {
        await internals.executeRun(run, [dep], settings, () => {});
      } finally {
        mock.mockRestore();
      }
      const result = (await service.getStatus()).history.find((r) => r.id === run.id)!.items[0]!
        .verdict.comparisons![0]!;
      if (granted) {
        expect(result.application).toBeDefined();
        expect((await draft()).values).toMatchObject({
          rates: [{ variantName: "Базовая", ratePercent: comparison.after }]
        });
      } else {
        expect(result.application).toBeUndefined();
        expect(result.applicationError).toContain("пользователя");
      }
    }
  );
  it("rolls back the rate edit and receipt if publication fails", async () => {
    const before = await draft(),
      original = await offer();
    await connection.database
      .update(banks)
      .set({ status: "draft" })
      .where(eq(banks.publicId, template.bankPublicId));
    await expect(service.applyRate(input, request)).rejects.toThrow();
    expect((await draft()).revision).toBe(before.revision);
    expect((await offer()).currentPublishedVersionId).toBe(original.currentPublishedVersionId);
    const [state] = await connection.database
      .select()
      .from(aiAuditorState)
      .where(eq(aiAuditorState.key, "primary"));
    expect(JSON.stringify(state!.data)).not.toContain('"application"');
  });
});
