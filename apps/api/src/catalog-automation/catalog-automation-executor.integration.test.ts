import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createDatabaseConnection } from "@bank-scanner/database/connection";
import {
  banks,
  crmUsers,
  depositProducts,
  depositOffers,
  depositOfferVersions,
  depositOfferVersionVerifications,
  productEditorDrafts
} from "@bank-scanner/database/schema";
import {
  DEFAULT_AUTOMATION_SETTINGS,
  type AutomationEvent
} from "@bank-scanner/contracts/catalog-automation";
import type {
  AiProductDraftResponse,
  ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import { parseDepositListQuery } from "../catalog/catalog-query.js";
import { CatalogService } from "../catalog/catalog.service.js";
import { AuditRequestError } from "../ai-rate-auditor/audit-request-error.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import {
  AiRateAuditorService,
  DEFAULT_SETTINGS
} from "../ai-rate-auditor/ai-rate-auditor.service.js";
import {
  DocumentParserService,
  type ParsedDocumentResult
} from "../ai-rate-auditor/document-parser.service.js";
import { GeminiClientService } from "../ai-rate-auditor/gemini-client.service.js";
import { ProductDraftAiService } from "../ai-rate-auditor/product-draft-ai.service.js";
import { transferValues } from "../crm-offers/fixtures/transfer-values.js";
import {
  CatalogAutomationExecutor,
  type AutomationExecutionInput
} from "./catalog-automation-executor.service.js";
import * as sitemap from "./catalog-automation-sitemap.js";
import { creditEuropeNames } from "./credit-europe-tariffs.js";
import { creditDocuments, creditOrigin, creditProduct } from "./fixtures/credit-europe.js";

const url = process.env.CATALOG_AUTOMATION_TEST_DATABASE_URL;
const enabled = !!url && new URL(url).pathname.startsWith("/catalog_automation_test_");
describe.skipIf(!enabled)("autonomous catalog transactions", () => {
  const connection = createDatabaseConnection({
    connectionString: url ?? "postgres://unused",
    applicationName: "catalog-automation-test",
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 1000,
    maxConnections: 5
  });
  const parser = new DocumentParserService();
  const model = new GeminiClientService();
  const auditor = new AiRateAuditorService(connection, parser, model);
  const drafts = new ProductDraftAiService(connection, auditor, parser, model);
  const executor = new CatalogAutomationExecutor(connection, parser, model, drafts, auditor);
  let values: ProductEditorValues, input: AutomationExecutionInput, result: AiProductDraftResponse;
  let verified: AiAuditVerdict;
  let events: AutomationEvent[];
  const sourceUrl = "https://bank.example/deposits/income";
  const sourceText =
    "Вклад Тестовый вклад. Действующий вклад для физических лиц. Ставка 11,75% годовых, срок 180 дней, сумма от 10 000 рублей.";
  const doc: ParsedDocumentResult = {
    text: sourceText,
    format: "html",
    rawBytesSize: 1000,
    extractedLength: sourceText.length,
    tablesFound: 0,
    sourceUrl,
    catalogLinks: [{ url: sourceUrl, title: "Тестовый вклад" }],
    links: []
  };
  beforeAll(async () => {
    await connection.check();
  }, 15000);
  beforeEach(async () => {
    vi.restoreAllMocks();
    const [bank] = await connection.database
      .insert(banks)
      .values({
        slug: `test-${randomUUID()}`,
        name: "Autonomy test bank",
        status: "active",
        websiteUrl: "https://bank.example"
      })
      .returning();
    const [actor] = await connection.database
      .insert(crmUsers)
      .values({
        email: `${randomUUID()}@example.test`,
        displayName: "Automation tester",
        passwordHash: "test-unused"
      })
      .returning();
    values = transferValues(bank!.publicId, true);
    values.actionLinks[0]!.url = sourceUrl;
    result = {
      values,
      warnings: [],
      evidence: ["basics", "payment", "operations", "closure", "rates:principal"].map(
        (section) => ({ section, sourceId: "S1", quote: sourceText })
      ),
      sources: [{ id: "S1", title: "Тариф", url: sourceUrl, kind: "url" }],
      styleExamples: []
    };
    events = [];
    input = {
      taskId: randomUUID(),
      bankPublicId: bank!.publicId,
      kind: "discover",
      settings: { ...DEFAULT_AUTOMATION_SETTINGS, mode: "automatic" },
      request: {
        id: randomUUID(),
        ip: "127.0.0.1",
        crmAuth: { user: actor }
      } as unknown as CrmAuthenticatedRequest,
      attempt: 1,
      signal: new AbortController().signal,
      assertActive: async () => undefined,
      reserveModelCall: async () => undefined,
      onProgress: async (event) => {
        events.push(event);
      }
    };
    vi.spyOn(parser, "parseFromUrl").mockResolvedValue(doc);
    vi.spyOn(parser, "parseSources").mockResolvedValue(doc);
    vi.spyOn(auditor, "productDraftConnectionConfig").mockResolvedValue({
      ...DEFAULT_SETTINGS,
      apiKey: "test",
      maxInputChars: 120000
    });
    vi.spyOn(model, "generateAutomationResponse").mockImplementation(
      async (_config, system, prompt) => ({
        usage: undefined,
        text: JSON.stringify(
          system.startsWith("Проверь все фактические")
            ? {
                checks: ["basics", "payment", "operations", "closure", "conditions"].map(
                  (section) => ({
                    section,
                    matched:
                      JSON.parse(prompt).card.rates[0].ratePercent ===
                      result.values.rates[0]!.ratePercent,
                    sourceId: "S1",
                    quote: sourceText,
                    reason: ""
                  })
                )
              }
            : {
                products: [
                  { name: values.name, productType: "deposit", url: sourceUrl, quote: sourceText }
                ]
              }
        )
      })
    );
    vi.spyOn(drafts, "generateForAutomation").mockImplementation(async () => ({
      result: {
        ...structuredClone(result),
        sources: result.sources.map((source) => ({ ...source, kind: "url" as const }))
      },
      doc,
      config: { ...DEFAULT_SETTINGS, apiKey: "test" },
      bankName: "Autonomy test bank"
    }));
    verified = {
      durationMs: 1,
      scope: "rates_only",
      status: "matched",
      currentRate: 11.75,
      detectedRate: 11.75,
      difference: 0,
      confidence: "high",
      summary: "Подтверждено",
      sourceQuote: sourceText,
      conditionsFound: "",
      recommendation: "",
      checkedAt: new Date().toISOString(),
      sourceName: sourceUrl,
      sourceType: "url",
      comparisons: [
        {
          id: "rate:principal",
          label: "Базовая",
          kind: "base_rate",
          before: 11.75,
          after: 11.75,
          unit: "percent",
          context: "{}",
          status: "matched",
          confidence: "high",
          comparable: true,
          evidenceVerified: true,
          sourceId: "S1",
          sourceQuote: sourceText,
          explanation: ""
        }
      ]
    };
    vi.spyOn(model, "auditDepositRate").mockResolvedValue(verified);
    vi.spyOn(auditor, "verifyForAutomation").mockResolvedValue({
      runId: randomUUID(),
      verdict: verified
    });
  });
  afterAll(async () => {
    await connection.close();
  });
  it("explains an empty refresh without looking up bank documents", async () => {
    const result = await executor.execute({ ...input, kind: "refresh" });
    expect(result).toEqual({
      summary: "У банка пока нет опубликованных карточек для актуализации.",
      needsAttention: false
    });
    expect(parser.parseFromUrl).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    "keeps the reserve model's unreadable PDF excerpts in review (large PDF: %s)",
    async (large) => {
      vi.mocked(drafts.generateForAutomation).mockRestore();
      const pdf = { mimeType: "application/pdf", data: "scan-fixture" };
      const image = { mimeType: "image/png", data: "page-fixture" };
      const render = vi.spyOn(parser, "renderPdfEvidence").mockResolvedValue([image]);
      vi.mocked(parser.parseSources).mockResolvedValue({
        ...doc,
        incomplete: true,
        documents: [
          { id: "S1", document: doc },
          {
            id: "S2",
            document: {
              ...doc,
              format: "pdf",
              text: "",
              incomplete: true,
              rawBytesSize: large ? 11_000_000 : 1000,
              inlineData: pdf,
              pages: [{ number: 1, text: "", hasText: false }]
            }
          }
        ]
      });
      const generate = vi.mocked(model.generateAutomationResponse);
      const discover = generate.getMockImplementation()!;
      generate.mockImplementation(async (...args) =>
        args[0].model === "gemini-3.1-pro"
          ? {
              usage: undefined,
              text: JSON.stringify({ excerpts: [{ page: 1, quote: sourceText }] })
            }
          : discover(...args)
      );
      const reserve = vi.fn<(model?: string) => Promise<void>>(async () => {});
      await executor.execute({
        ...input,
        settings: { ...input.settings, documentFallbackEnabled: true, maxAttempts: 1 },
        reserveModelCall: reserve
      });
      expect(reserve.mock.calls).toEqual([[], ["gemini-3.1-pro"]]);
      expect(generate.mock.calls[1]?.[5]).toEqual([large ? image : pdf]);
      if (large) expect(render).toHaveBeenCalledWith(pdf.data, [1], expect.any(AbortSignal));
      expect(events.map((event) => event.action)).toContain("document_scan_review");
      expect(model.auditDepositRate).not.toHaveBeenCalled();
      expect(await published()).toHaveLength(0);
    }
  );
  async function published() {
    const rows = await connection.database
      .select({
        product: depositProducts,
        draft: productEditorDrafts,
        version: depositOfferVersions
      })
      .from(depositProducts)
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .innerJoin(
        productEditorDrafts,
        eq(productEditorDrafts.productPublicId, depositProducts.publicId)
      )
      .innerJoin(depositOffers, eq(depositOffers.depositProductId, depositProducts.id))
      .innerJoin(
        depositOfferVersions,
        eq(depositOfferVersions.id, depositOffers.currentPublishedVersionId)
      )
      .where(eq(banks.publicId, input.bankPublicId));
    return rows;
  }
  it("creates an actual published card once and survives repeated discovery", async () => {
    await executor.execute(input);
    const first = await published();
    expect(first).toHaveLength(1);
    expect(first[0]!.version.publicationStatus).toBe("published");
    expect(events.some((event) => event.action === "product_created")).toBe(true);
    await executor.execute(input);
    expect(await published()).toHaveLength(1);
  });
  it.each([true, false])("repairs only malformed operations before deciding publication (valid repair: %s)", async (valid) => {
    vi.mocked(drafts.generateForAutomation).mockRestore();
    const malformed = structuredClone(result);
    Object.assign(malformed.values.operations.withdrawal, { text: null });
    const draftRequest = vi.spyOn(model, "generateProductDraft").mockResolvedValue({
      text: JSON.stringify(malformed), usage: undefined
    });
    const generate = vi.mocked(model.generateAutomationResponse);
    const normal = generate.getMockImplementation()!;
    generate.mockImplementation(async (...args) => {
      if (!args[1].startsWith("Исправь только формат раздела operations")) return normal(...args);
      expect(JSON.parse(args[2])).toEqual({
        operations: malformed.values.operations,
        evidence: [{ sourceId: "S1", quote: sourceText }]
      });
      const operations = structuredClone(result.values.operations);
      if (!valid) operations.withdrawal.enabled = !operations.withdrawal.enabled;
      return { text: JSON.stringify({ operations }), usage: undefined };
    });
    await executor.execute({
      ...input,
      settings: { ...input.settings, documentFallbackEnabled: true, maxAttempts: 1 }
    });
    expect(draftRequest).toHaveBeenCalledOnce();
    expect(events.map(({ action }) => action)).not.toContain("document_fallback");
    expect(events.map(({ action }) => action).filter((action) =>
      action.startsWith("operations_repair") || ["product_rates", "product_facts", "product_created"].includes(action)
    )).toEqual(valid
      ? ["operations_repair_started", "operations_repair_completed", "product_rates", "product_facts", "product_created"]
      : ["operations_repair_started", "operations_repair_failed"]);
    expect(await published()).toHaveLength(valid ? 1 : 0);
  });
  it("publishes an ATM variant and keeps it separate in the public catalog", async () => {
    const branch = values.rates[0]!;
    values.rates = [
      { ...branch, openingChannel: "branch", channelEnabled: true },
      { ...branch, id: "atm", openingChannel: "atm", channelEnabled: true, amountFrom: 10000, ratePercent: 10 }
    ];
    await executor.execute(input);
    const [record] = await published();
    expect(record?.version.extraConditions).toMatchObject({
      opening: { atmMinAmount: "10000", channels: ["online", "branch", "atm"] }
    });
    const [bank] = await connection.database.select().from(banks).where(eq(banks.publicId, input.bankPublicId));
    const catalog = new CatalogService(connection);
    const list = (openingChannel: string, amount: string) =>
      catalog.listDepositOffers(parseDepositListQuery({ openingChannel, amount, bank: bank!.slug }));
    expect((await list("atm", "10000")).items[0]?.offer).toMatchObject({
      atmMinAmount: "10000", editorChannel: "atm", editorRateIds: ["atm"]
    });
    expect((await list("branch", "10000")).items).toEqual([]);
    expect((await list("atm", "9999")).items).toEqual([]);
    expect((await list("branch", "50000")).items[0]?.offer.editorRateIds).toEqual([branch.id]);
  });

  it("retries a missing matrix cell even when the listed rates could all pass the model audit", async () => {
    const source = {
      ...doc,
      text: `${sourceText}
# Вклад «Тестовый вклад»
Сумма вклада, ₽
#### от 10 000
180 дней
11,75%
365 дней
11,75%`
    };
    values.rates[0]!.amountTo = null;
    vi.mocked(parser.parseSources).mockResolvedValue(source);
    const generate = vi.mocked(drafts.generateForAutomation);
    const previous = generate.getMockImplementation()!;
    generate.mockImplementation(async (...args) => ({ ...(await previous(...args)), doc: source }));

    await expect(executor.execute(input)).rejects.toThrow("повторная обработка");
    expect(model.auditDepositRate).not.toHaveBeenCalled();
    expect(await published()).toHaveLength(0);
    expect(events.find((event) => event.action === "proposal_needs_review")?.message)
      .toContain("365 дн. / от 10000 RUB / 11.75%");

    const previousEvents = [...events];
    values.rates.push({ ...values.rates[0]!, id: "365", termFromDays: 365, termToDays: 365 });
    await executor.execute({ ...input, attempt: 2, previousEvents });
    expect(generate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        instructions: expect.stringContaining("365 дн. / от 10000 RUB / 11.75%")
      }),
      expect.anything()
    );
    expect(await published()).toHaveLength(1);
  });

  it("publishes scoped RUB independently and retries USD when its bank documents agree", async () => {
    await connection.database.update(banks).set({ websiteUrl: creditOrigin }).where(eq(banks.publicId, input.bankPublicId));
    let sources = creditDocuments(sourceText);
    vi.mocked(parser.parseFromUrl).mockImplementation(async (address) => {
      const document = sources.get(address);
      if (!document) throw new Error("Нет источника");
      return document;
    });
    const generate = vi.mocked(drafts.generateForAutomation);
    generate.mockImplementation(async (raw, options) => {
      const scoped = options.document!;
      const draft = structuredClone(result);
      const request = raw as { values: ProductEditorValues };
      draft.values = {
        ...request.values,
        minAmountOnline: scoped.tariffScope!.rates[0]!.minimum,
        minAmountBranch: scoped.tariffScope!.rates[0]!.minimum,
        actionLinks: [{ id: "open", label: "На сайт банка", url: creditProduct, showOnCard: true }],
        rates: scoped.tariffScope!.rates.map(({ termDays, minimum, ratePercent, earlyClosure }) => ({
          ...result.values.rates[0]!,
          id: String(termDays),
          termMode: "exact",
          termFromDays: termDays,
          termToDays: termDays,
          amountFrom: minimum,
          amountTo: null,
          ratePercent,
          conditions: earlyClosure ? [{
            id: "closure", title: "Досрочное закрытие",
            description: "До 368 дней включительно — 0,01%; 369–730 дней — 4%; после 730 дней — 4,75%."
          }] : []
        })),
        interestPayment: result.values.interestPayment,
        earlyClosure: {
          kind: "custom", rate: null, rateInput: "",
          descriptions: { custom: "Условия досрочного закрытия указаны в каждой строке." }
        }
      };
      draft.evidence.push(...scoped.tariffScope!.rates.flatMap((rate) =>
        [rate.sourceId, rate.termsSourceId].map((sourceId) => ({
          sourceId, section: `rates:${rate.termDays}`, quote: scoped.documents!.find(({ id }) => id === sourceId)!.document.text
        }))));
      // The common fixture's independent model checks the expected first rate.
      result.values.rates[0]!.ratePercent = draft.values.rates[0]!.ratePercent;
      vi.mocked(model.auditDepositRate).mockResolvedValue(verified);
      return {
        result: {
          ...draft,
          sources: scoped.sources!.map(({ id, title, url }) => ({ id, title, url, kind: "url" as const }))
        },
        doc: scoped,
        config: { ...DEFAULT_SETTINGS, apiKey: "test" },
        bankName: "Credit Europe"
      };
    });
    const prior: AutomationEvent[] = [{
      at: new Date().toISOString(), level: "info", action: "discovered", message: "Официальный продукт найден",
      details: { candidates: [{ name: "Оптимальный", productType: "deposit", url: creditProduct }] }
    }];
    const scopedInput = { ...input, settings: { ...input.settings, maxProductsPerBank: 2 }, previousEvents: prior };
    await expect(executor.execute(scopedInput)).rejects.toThrow("повторная обработка");
    expect((await published()).map(({ version }) => version.currencyCode),
      events.filter(({ level }) => level === "warning").map(({ message }) => message).join("\n")
    ).toEqual(["RUB"]);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(events).toContainEqual(expect.objectContaining({
      action: "product_failed",
      productName: creditEuropeNames.USD,
      message: expect.stringContaining("USD, 550 дн.: минимум 3000 USD в тарифе и 1000 USD")
    }));

    sources = creditDocuments(sourceText, 1000);
    await executor.execute({ ...scopedInput, attempt: 2, previousEvents: [...prior, ...events] });
    const records = await published();
    expect(records.map(({ version }) => version.currencyCode).sort()).toEqual(["RUB", "USD"]);
    expect(records.map(({ product }) => product.name).sort()).toEqual(Object.values(creditEuropeNames).sort());
    expect(generate).toHaveBeenCalledTimes(2);
    await executor.execute(scopedInput);
    expect(await published()).toHaveLength(2);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("does not publish proposals in review mode", async () => {
    await executor.execute({ ...input, settings: { ...input.settings, mode: "review" } });
    expect(await published()).toHaveLength(0);
    expect(events.some((event) => event.action === "proposal")).toBe(true);
  });
  it("blocks publication when the independent verifier cannot ground common terms", async () => {
    vi.mocked(model.generateAutomationResponse).mockImplementation(async (_config, system) => ({
      usage: undefined,
      text: JSON.stringify(
        system.startsWith("Проверь все фактические")
          ? {
              checks: ["basics", "payment", "operations", "closure", "conditions"].map(
                (section) => ({
                  section,
                  matched: true,
                  sourceId: "S1",
                  quote: "Выдуманные условия выплаты процентов",
                  reason: ""
                })
              )
            }
          : {
              products: [
                { name: values.name, productType: "deposit", url: sourceUrl, quote: sourceText }
              ]
            }
      )
    }));
    await expect(executor.execute(input)).rejects.toThrow("повторная обработка");
    expect(await published()).toHaveLength(0);
    expect(events.some((event) => event.action === "proposal_needs_review")).toBe(true);
  });
  it.each(["malformed", "facts timeout", "rates timeout"])("publishes after reserve verification (%s)", async (failure) => {
    const generate = vi.mocked(model.generateAutomationResponse);
    const original = generate.getMockImplementation()!;
    if (failure === "rates timeout") {
      vi.mocked(model.auditDepositRate).mockResolvedValueOnce({
        ...verified, status: "error", comparisons: [], diagnostics: { stage: "model", code: "REQUEST_TIMEOUT" }
      });
    } else {
      generate.mockImplementation(async (...args) => {
        if (!args[1].startsWith("Проверь все фактические") || args[0].model === "gemini-3.1-pro")
          return original(...args);
        if (failure === "facts timeout")
          throw new AuditRequestError("Истекло время ожидания", { code: "REQUEST_TIMEOUT" });
        return { text: '{"checks":[]}\nПояснение', usage: undefined };
      });
    }
    const reserve = vi.fn(async (_model?: string) => undefined);
    await executor.execute({
      ...input,
      reserveModelCall: reserve,
      settings: { ...input.settings, documentFallbackEnabled: true }
    });
    expect(reserve.mock.calls.filter(([model]) => model === "gemini-3.1-pro"))
      .toHaveLength(failure === "rates timeout" ? 2 : 1);
    expect(events.filter((event) => event.action === "document_fallback")).toHaveLength(1);
    expect(events.filter(({ action }) => ["product_rates", "product_facts", "product_created"].includes(action))
      .map(({ action }) => action)).toEqual(["product_rates", "product_facts", "product_created"]);
    expect(await published()).toHaveLength(1);
  });
  it("blocks a missing bonus even when every rate matches and passes the omitted rule into the retry", async () => {
    const quote = "При пополнениях в три разных дня месяца начисляется надбавка 0,25 п. п.";
    const source = { ...doc, text: `${sourceText} ${quote}` };
    vi.mocked(parser.parseSources).mockResolvedValue(source);
    const generateDraft = vi.mocked(drafts.generateForAutomation);
    generateDraft.mockImplementation(async () => ({
      result: {
        ...structuredClone(result),
        sources: result.sources.map((item) => ({ ...item, kind: "url" as const }))
      },
      doc: source,
      config: { ...DEFAULT_SETTINGS, apiKey: "test" },
      bankName: "Autonomy test bank"
    }));
    const generate = vi.mocked(model.generateAutomationResponse);
    const original = generate.getMockImplementation()!;
    generate.mockImplementation(async (...args) => {
      const response = await original(...args);
      if (!args[1].startsWith("Проверь все фактические")) return response;
      const answer = JSON.parse(response.text);
      const conditions = JSON.parse(args[2]).card.rates[0].conditions;
      if (!conditions?.some((item: { id: string }) => item.id === "bonus"))
        Object.assign(answer.checks.at(-1), {
          matched: false,
          quote,
          reason: "Пропущена надбавка за пополнения в три разных дня."
        });
      return { ...response, text: JSON.stringify(answer) };
    });
    await expect(executor.execute(input)).rejects.toThrow("повторная обработка");
    expect(await published()).toHaveLength(0);
    expect(events.find((event) => event.action === "proposal_needs_review")?.message).toContain(
      quote
    );
    result.values.rates[0]!.conditions = [
      { id: "bonus", title: "Надбавка за пополнение", description: quote }
    ];
    await executor.execute({ ...input, previousEvents: [...events] });
    expect(generateDraft.mock.lastCall?.[0]).toMatchObject({
      instructions: expect.stringContaining("Пропущена надбавка")
    });
    expect(await published()).toHaveLength(1);
  });
  it.each([
    ["grounded correction", "conditions", true],
    ["attempt to alter a numeric rate", "ratePercent", false],
    ["unconfirmed quote", "conditions", false],
    ["unsupported warning dismissal", "conditions", false]
  ])(
    "handles a %s in the same cycle without regenerating the card",
    async (scenario, field, allowed) => {
      const quote = "Надбавка начисляется при пополнениях в три разных дня месяца.";
      const source = { ...doc, text: `${sourceText} ${quote}` };
      result.warnings = ["Порядок получения надбавки ещё не перенесён в карточку."];
      vi.mocked(drafts.generateForAutomation).mockResolvedValueOnce({
        result: {
          ...structuredClone(result),
          sources: result.sources.map((item) => ({ ...item, kind: "url" as const }))
        },
        doc: source,
        config: { ...DEFAULT_SETTINGS, apiKey: "test" },
        bankName: "Autonomy test bank"
      });
      const generate = vi.mocked(model.generateAutomationResponse);
      const original = generate.getMockImplementation()!;
      generate.mockImplementation(async (...args) => {
        if (args[1].startsWith("Исправь черновик"))
          return {
            usage: undefined,
            text: JSON.stringify({
              changes: [
                {
                  section: "conditions",
                  rowId: "principal",
                  field,
                  sourceId: "S1",
                  quote: scenario === "unconfirmed quote" ? "Выдуманное условие" : quote,
                  valueJson: JSON.stringify(
                    field === "ratePercent"
                      ? 99
                      : [{ id: "bonus", title: "Условия надбавки", description: quote }]
                  )
                }
              ]
            })
          };
        const response = await original(...args);
        if (!args[1].startsWith("Проверь все фактические")) return response;
        const answer = JSON.parse(response.text);
        const conditions = JSON.parse(args[2]).card.rates[0].conditions;
        if (conditions?.some((item: { id: string }) => item.id === "bonus"))
          answer.warningChecks = [
            {
              index: 0,
              matched: true,
              sourceId: "S1",
              quote:
                scenario === "unsupported warning dismissal"
                  ? "Выдуманная цитата для снятия замечания"
                  : quote
            }
          ];
        else
          Object.assign(answer.checks.at(-1), {
            matched: false,
            quote,
            reason: "Пропущено условие надбавки."
          });
        return { ...response, text: JSON.stringify(answer) };
      });
      if (allowed) {
        await executor.execute(input);
        const [row] = await published();
        expect(row?.draft.values).toMatchObject({
          rates: [{ ratePercent: 11.75, conditions: [{ id: "bonus", description: quote }] }]
        });
        expect(model.auditDepositRate).toHaveBeenCalledTimes(2);
        expect(events.map(({ action }) => action)).toEqual(
          expect.arrayContaining([
            "card_repair_started",
            "card_repair_checked",
            "card_warnings_verified",
            "product_created"
          ])
        );
      } else {
        await expect(executor.execute({ ...input, settings: { ...input.settings, maxAttempts: 1 } }))
          .resolves.toMatchObject({ needsAttention: true });
        expect(await published()).toHaveLength(0);
        const unsupportedWarning = scenario === "unsupported warning dismissal";
        expect(model.auditDepositRate).toHaveBeenCalledTimes(unsupportedWarning ? 2 : 1);
        expect(events.map(({ action }) => action)).toContain(
          unsupportedWarning ? "proposal_needs_review" : "card_repair_rejected"
        );
        expect(events.map(({ action }) => action)).not.toContain("card_warnings_verified");
      }
      expect(drafts.generateForAutomation).toHaveBeenCalledOnce();
    }
  );
  it.each([false, true])(
    "repairs an unverified condition without changing a verified neighbor (%s)",
    async (alterNeighbor) => {
      const quote = "Надбавка начисляется за покупки у партнёров от 5000 рублей.";
      const unverified = {
        id: "partner",
        title: "Партнёры",
        description: quote + " За предыдущий календарный месяц."
      };
      const neighbor = { id: "limit", title: "Лимит", description: "Сумма от 10 000 рублей." };
      result.values.rates[0]!.conditions = [unverified, neighbor];
      vi.mocked(drafts.generateForAutomation).mockResolvedValueOnce({
        result: {
          ...structuredClone(result),
          sources: result.sources.map((source) => ({ ...source, kind: "url" as const }))
        },
        doc: { ...doc, text: `${sourceText}\n${quote}` },
        config: { ...DEFAULT_SETTINGS, apiKey: "test" },
        bankName: "Autonomy test bank"
      });
      const audit = vi.mocked(model.auditDepositRate);
      audit.mockResolvedValueOnce({
        ...verified,
        conditionReview: {
          total: 1,
          matched: 0,
          changed: 0,
          unverified: 1,
          skipped: 0,
          checks: [
            {
              id: "C1",
              label: unverified.title,
              before: `${unverified.title}\n${unverified.description}`,
              rateIds: ["rate:principal"],
              status: "unverified",
              sourceId: "S1",
              sourceQuote: quote,
              explanation: "Источник не подтверждает период покупок у партнёров."
            }
          ]
        }
      });
      const generate = vi.mocked(model.generateAutomationResponse);
      const original = generate.getMockImplementation()!;
      generate.mockImplementation(async (...args) =>
        args[1].startsWith("Исправь черновик")
          ? {
              usage: undefined,
              text: JSON.stringify({
                changes: [
                  {
                    findingId: "F1",
                    description: quote,
                    sourceId: "",
                    quote: ""
                  },
                  ...(alterNeighbor
                    ? [{ findingId: "F2", description: "Другая сумма.", sourceId: "S1", quote }]
                    : [])
                ]
              })
            }
          : original(...args)
      );
      if (alterNeighbor) {
        await expect(executor.execute({ ...input, settings: { ...input.settings, maxAttempts: 1 } }))
          .resolves.toMatchObject({ needsAttention: true });
        expect(await published()).toHaveLength(0);
        expect(audit).toHaveBeenCalledOnce();
      } else {
        await executor.execute(input);
        const [card] = await published();
        expect(card?.draft.values).toMatchObject({
          rates: [{ conditions: [{ ...unverified, description: quote }, neighbor] }]
        });
        expect(audit).toHaveBeenCalledTimes(2);
      }
    }
  );

  it("publishes an updated version with the previous version retained", async () => {
    await executor.execute(input);
    const [before] = await published();
    result.values.rates[0]!.ratePercent = 12;
    await executor.execute({
      ...input,
      kind: "refresh",
      settings: { ...input.settings, archiveProducts: false }
    });
    expect(vi.mocked(drafts.generateForAutomation).mock.lastCall?.[1].document).toBe(doc);
    const [after] = await published();
    expect(after!.version.id).not.toBe(before!.version.id);
    expect(after!.product.publicId).toBe(before!.product.publicId);
    const [old] = await connection.database
      .select()
      .from(depositOfferVersions)
      .where(eq(depositOfferVersions.id, before!.version.id));
    expect(old!.publicationStatus).toBe("archived");
  });
  it("keeps confirmed product identity changes consistent with the published editor values", async () => {
    await executor.execute(input);
    const [before] = await published();
    result.values.name = "Подтверждённый накопительный счёт";
    result.values.productType = "savings_account";
    result.values.rates[0]!.ratePercent = 12;
    result.values.rates[0]!.termEnabled = false;
    result.values.rates[0]!.termFromDays = null;
    result.values.rates[0]!.termToDays = null;
    await executor.execute({
      ...input,
      kind: "refresh",
      settings: { ...input.settings, archiveProducts: false }
    });
    const [after] = await published();
    expect(after!.product.publicId).toBe(before!.product.publicId);
    expect(after!.product.name).toBe(result.values.name);
    expect(after!.product.productType).toBe("savings_account");
    expect(after!.product.revision).toBe(before!.product.revision + 1n);
    expect(after!.draft.values).toMatchObject({
      name: result.values.name,
      productType: "savings_account"
    });
    expect(after!.version.extraConditions).toMatchObject({
      editorValues: { name: result.values.name, productType: "savings_account" }
    });
  });
  it("finds, publishes, updates a parameter, rechecks after an outage and archives the same offer", async () => {
    await executor.execute(input);
    const [created] = await published();
    expect(created?.version.versionNumber).toBe(1);
    expect(events).toContainEqual(expect.objectContaining({ action: "product_created" }));

    const parameter = {
      id: "eligible-cashless",
      name: "Внесение средств",
      value: "Минимум 10 000 рублей при безналичном внесении.",
      affectsReturn: false
    };
    const changedDoc = { ...doc, text: `${sourceText} ${parameter.value}` };
    result.values.rates[0]!.ratePercent = 12;
    result.values.rates[0]!.parameters = [parameter];
    result.evidence.push({ section: "rates:principal", sourceId: "S1", quote: parameter.value });
    vi.mocked(parser.parseSources).mockResolvedValue(changedDoc);
    const generation = vi.mocked(drafts.generateForAutomation);
    const originalGenerate = generation.getMockImplementation()!;
    generation.mockImplementation(async (...args) => ({ ...(await originalGenerate(...args)), doc: changedDoc }));

    const refresh = { ...input, kind: "refresh" as const };
    await executor.execute(refresh);
    const [updated] = await published();
    expect(updated?.product.publicId).toBe(created?.product.publicId);
    expect(updated?.version.versionNumber).toBe(2);
    expect(updated?.version.extraConditions).toMatchObject({
      editorValues: { rates: [expect.objectContaining({ ratePercent: 12, parameters: [parameter] })] }
    });
    const verification = () => connection.database.select()
      .from(depositOfferVersionVerifications)
      .where(eq(depositOfferVersionVerifications.offerVersionId, updated!.version.id));
    vi.mocked(parser.parseSources).mockRejectedValueOnce(new Error("Источник временно недоступен"));
    await expect(executor.execute(refresh)).rejects.toThrow("повторная обработка");
    expect(await verification()).toEqual([]);

    await executor.execute(refresh);
    const [rechecked] = await published();
    expect(rechecked?.version.id).toBe(updated?.version.id);
    expect(rechecked?.version.sourceCheckedAt).toEqual(updated?.version.sourceCheckedAt);
    const [checked] = await verification();
    expect(checked?.verifiedAt.getTime()).toBeGreaterThan(updated!.version.sourceCheckedAt!.getTime());
    const [bank] = await connection.database.select().from(banks).where(eq(banks.publicId, input.bankPublicId));
    const catalog = new CatalogService(connection);
    const query = parseDepositListQuery({ bank: bank!.slug });
    expect((await catalog.listDepositOffers(query)).items[0]?.offer.checkedAt).toBe(checked?.verifiedAt.toISOString());

    const closure = "Вклад «Тестовый вклад» недоступен для открытия с 01.01.2020.";
    vi.mocked(parser.parseFromUrl).mockResolvedValue({ ...doc, text: closure });
    vi.mocked(model.generateAutomationResponse).mockResolvedValue({
      usage: undefined, text: JSON.stringify({ closed: true, effectiveDate: "2020-01-01", quote: closure })
    });
    await executor.execute(refresh);
    expect((await published())[0]?.product.status).toBe("archived");
    expect((await catalog.listDepositOffers(query)).items).toEqual([]);
  });

  it.each([false, true])("accepts grounded proof selections for matched sections (repair: %s)", async (repair) => {
    vi.mocked(model.generateAutomationResponse).mockImplementation(async (_config, system, prompt) => {
      const payload = JSON.parse(prompt);
      const retry = system.includes("Повторная сверка цитат.");
      return {
        usage: undefined,
        text: JSON.stringify(system.startsWith("Проверь все фактические")
          ? {
              checks: (retry ? ["basics"] : ["basics", "payment", "operations", "closure", "conditions"]).map((section) => {
                if (repair && section === "basics" && !retry)
                  return { section, matched: true, sourceId: "S1", quote: "Пересказ условий" };
                const proof = payload.proofOptions?.find((option: { section: string }) => option.section === section);
                return proof
                  ? { section, matched: true, sourceId: "", quote: "", proofId: proof.id }
                  : { section, matched: true, sourceId: "S1", quote: sourceText };
              })
            }
          : { products: [{ name: values.name, productType: "deposit", url: sourceUrl, quote: sourceText }] })
      };
    });
    await executor.execute(input);
    expect(await published()).toHaveLength(1);
    expect(events.some((event) => event.action === "card_fact_evidence_rechecked")).toBe(repair);
  });

  it("uses OCR originals when independently verifying common product facts", async () => {
    const scanned = {
      ...doc,
      format: "pdf" as const,
      ocr: { pages: [1], confidence: 0.99 },
      inlineData: { mimeType: "application/pdf", data: "original-ocr-document" }
    };
    vi.mocked(drafts.generateForAutomation).mockResolvedValue({
      result: {
        ...structuredClone(result),
        sources: result.sources.map((source) => ({ ...source, kind: "url" as const }))
      },
      doc: scanned,
      config: { ...DEFAULT_SETTINGS, apiKey: "test" },
      bankName: "Autonomy test bank"
    });
    await executor.execute(input);
    const factCall = vi
      .mocked(model.generateAutomationResponse)
      .mock.calls.find(([, system]) => system.startsWith("Проверь все фактические"));
    expect(factCall?.[5]).toEqual([scanned.inlineData]);
    expect(JSON.parse(factCall![2]).documents[0]).toMatchObject({
      ocrPages: [1],
      attachedOriginal: true
    });
  });
  it("refuses to overwrite unpublished human edits", async () => {
    await executor.execute(input);
    const [before] = await published();
    await connection.database
      .update(productEditorDrafts)
      .set({ revision: before!.draft.revision + 1n })
      .where(eq(productEditorDrafts.publicId, before!.draft.publicId));
    result.values.rates[0]!.ratePercent = 12;
    await expect(
      executor.execute({
        ...input,
        kind: "refresh",
        settings: { ...input.settings, archiveProducts: false }
      })
    ).rejects.toThrow("повторная обработка");
    const [after] = await published();
    expect(after!.version.id).toBe(before!.version.id);
    expect(events.some((event) => event.message.includes("ручные правки"))).toBe(true);
  });
  it("archives only a grounded explicit closure while preserving published history", async () => {
    await executor.execute(input);
    const [before] = await published();
    const quote = "Вклад Тестовый вклад недоступен для открытия с 01.01.2020.";
    vi.mocked(parser.parseFromUrl).mockResolvedValue({ ...doc, text: quote });
    vi.mocked(model.generateAutomationResponse).mockResolvedValue({
      usage: undefined,
      text: JSON.stringify({ closed: true, effectiveDate: "2020-01-01", quote })
    });
    await executor.execute({ ...input, kind: "refresh" });
    const [after] = await published();
    expect(after!.product.status).toBe("archived");
    expect(after!.draft.status).toBe("archived");
    expect(after!.version.id).toBe(before!.version.id);
    expect(events.some((event) => event.action === "archived")).toBe(true);
  });
  it("uses the same product read for closure and refresh, and skips archive on a partial page", async () => {
    await executor.execute(input);
    const [before] = await published();
    const incomplete = {
      ...doc,
      incomplete: true,
      text: "Вклад Тестовый вклад недоступен для открытия с 01.01.2020."
    };
    vi.mocked(parser.parseFromUrl).mockClear().mockResolvedValueOnce(incomplete);
    vi.mocked(parser.parseSources).mockClear();
    await executor.execute({ ...input, kind: "refresh" });
    expect(parser.parseFromUrl).toHaveBeenCalledOnce();
    expect(parser.parseSources).toHaveBeenCalledWith(
      sourceUrl,
      "",
      values.name,
      expect.any(AbortSignal),
      true,
      incomplete
    );
    expect(auditor.verifyForAutomation).toHaveBeenLastCalledWith(
      before!.draft.offerPublicId,
      sourceUrl,
      expect.any(AbortSignal),
      undefined,
      doc
    );
    const [after] = await published();
    expect(after!.product.status).toBe("active");
  });
  it("resumes from completed product checkpoints and does not consume a model call", async () => {
    await executor.execute(input);
    const [card] = await published();
    const reserve = vi.fn(async () => undefined);
    await executor.execute({
      ...input,
      kind: "refresh",
      reserveModelCall: reserve,
      previousEvents: [
        {
          at: new Date().toISOString(),
          action: "product_completed",
          level: "info",
          message: "done",
          details: { key: card!.product.publicId }
        }
      ]
    });
    expect(reserve).not.toHaveBeenCalled();
  });
  it("continues discovery from the persisted frontier beyond the first page batch", async () => {
    vi.mocked(model.generateAutomationResponse).mockResolvedValue({
      usage: undefined,
      text: JSON.stringify({ products: [] })
    });
    vi.mocked(parser.parseFromUrl).mockImplementation(async (url) => {
      const index = Number(/deposits\/(\d+)/.exec(url)?.[1] ?? 0);
      return {
        ...doc,
        sourceUrl: url,
        catalogLinks:
          index < 7 ? [{ url: `https://bank.example/deposits/${index + 1}`, title: "Вклады" }] : []
      };
    });
    const first = await executor.execute(input);
    expect(first.hasMore).toBe(true);
    const second = await executor.execute({ ...input, previousEvents: [...events] });
    expect(second.hasMore).toBe(false);
    const urls = vi.mocked(parser.parseFromUrl).mock.calls.map(([url]) => url);
    expect(urls).toHaveLength(8);
    expect(new Set(urls).size).toBe(8);
  });
  it("resumes inventory extraction after a budget stop without repeating completed chunks", async () => {
    vi.mocked(parser.parseFromUrl).mockResolvedValue({ ...doc, text: sourceText.repeat(30) });
    vi.mocked(auditor.productDraftConnectionConfig).mockResolvedValue({
      ...DEFAULT_SETTINGS,
      apiKey: "test",
      maxInputChars: 1500
    });
    let available = 1;
    const reserveModelCall = async () => {
      if (available-- <= 0) throw new Error("Достигнут дневной лимит запросов");
    };
    await expect(executor.execute({ ...input, reserveModelCall })).rejects.toThrow(
      "Достигнут дневной лимит"
    );
    expect(vi.mocked(model.generateAutomationResponse)).toHaveBeenCalledTimes(1);
    const first = JSON.parse(vi.mocked(model.generateAutomationResponse).mock.calls[0]![2]).pages;
    available = 1;
    await expect(
      executor.execute({ ...input, reserveModelCall, previousEvents: [...events] })
    ).rejects.toThrow("Достигнут дневной лимит");
    expect(vi.mocked(model.generateAutomationResponse)).toHaveBeenCalledTimes(2);
    const second = JSON.parse(vi.mocked(model.generateAutomationResponse).mock.calls[1]![2]).pages;
    expect(second).not.toEqual(first);
  });
  it("processes later products with a one-card batch before exhausting retries of the first failed card", async () => {
    const candidates = ["broken", "second", "third"].map((key) => ({
      name: `Вклад ${key}`,
      url: `https://bank.example/deposits/${key}`,
      productType: "deposit"
    }));
    events.push({
      at: new Date().toISOString(),
      action: "discovered",
      level: "info",
      message: "Найдены продукты",
      details: { candidates, pendingUrls: [], loadedUrls: ["https://bank.example"] }
    });
    vi.mocked(drafts.generateForAutomation).mockImplementation(async (raw) => {
      const request = raw as { values: ProductEditorValues; sourceUrl: string };
      if (request.sourceUrl.endsWith("/broken"))
        throw new Error("Тариф первого продукта недоступен");
      const proposal = structuredClone(result);
      proposal.values.name = request.values.name;
      proposal.values.actionLinks[0]!.url = request.sourceUrl;
      return {
        result: {
          ...proposal,
          sources: proposal.sources.map((source) => ({ ...source, kind: "url" as const }))
        },
        doc,
        config: { ...DEFAULT_SETTINGS, apiKey: "test" },
        bankName: "Autonomy test bank"
      };
    });
    const executeBatch = (attempt = 1) =>
      executor.execute({
        ...input,
        attempt,
        settings: { ...input.settings, maxProductsPerBank: 1, maxAttempts: 3 },
        previousEvents: [...events]
      });
    expect((await executeBatch()).hasMore).toBe(true);
    expect((await executeBatch()).hasMore).toBe(true);
    expect((await executeBatch()).hasMore).toBe(true);
    expect((await published()).map((card) => card.product.name).sort()).toEqual([
      "Вклад second",
      "Вклад third"
    ]);
    expect(parser.parseFromUrl).not.toHaveBeenCalled();
    await expect(executeBatch()).rejects.toThrow("повторная обработка");
    expect(parser.parseFromUrl).toHaveBeenCalledWith(
      "https://bank.example/deposits/broken",
      undefined,
      expect.any(AbortSignal)
    );
    const finished = await executeBatch(2);
    expect(finished.hasMore).toBe(false);
    expect(finished.needsAttention).toBe(true);
    expect(
      vi
        .mocked(drafts.generateForAutomation)
        .mock.calls.filter(([raw]) => (raw as { sourceUrl: string }).sourceUrl.endsWith("/broken"))
    ).toHaveLength(3);
    expect(events.filter((event) => event.action === "product_completed")).toHaveLength(2);
    const settled = await executeBatch(3);
    expect(settled.needsAttention).toBe(true);
    expect(settled.hasMore).toBe(false);
    expect(vi.mocked(drafts.generateForAutomation)).toHaveBeenCalledTimes(5);
    expect(
      vi.mocked(parser.parseFromUrl).mock.calls.filter(([url]) => url.endsWith("/broken"))
    ).toHaveLength(2);
  });
  it("reports rejected inventory shapes and retries them instead of caching a false empty catalog", async () => {
    vi.mocked(model.generateAutomationResponse).mockResolvedValueOnce({
      usage: undefined,
      text: JSON.stringify({
        products: [{ name: values.name, url: sourceUrl, quote: sourceText, productType: "вклад" }]
      })
    });
    await expect(executor.execute(input)).rejects.toThrow(
      'productType со значением "deposit" или "savings_account"'
    );
    const failedPage = events.find((event) => event.action === "inventory_page");
    expect(failedPage?.details).toMatchObject({ returnedProducts: 1, rejectedProducts: 1 });
    expect(failedPage?.details?.fingerprint).toBeUndefined();
    expect(await published()).toHaveLength(0);
    await executor.execute({ ...input, previousEvents: [...events] });
    expect(await published()).toHaveLength(1);
  });

  it("publishes a verified product before yielding and resumes other products on the same page", async () => {
    const official = "https://bank.example";
    const names = ["Вклад «Доход»", "Вклад «Сезон»"];
    const text = names.map((name) => `## ${name}\nУсловия действующего продукта.`).join("\n");
    vi.mocked(parser.parseFromUrl).mockResolvedValue({
      ...doc,
      text,
      sourceUrl: official,
      catalogLinks: []
    });
    const generate = vi.mocked(model.generateAutomationResponse);
    const original = generate.getMockImplementation()!;
    generate.mockImplementation((...args) =>
      args[1].startsWith("Извлеки действующие")
        ? Promise.resolve({
            usage: undefined,
            text: JSON.stringify({
              products: names.map((name) => ({
                name,
                url: official,
                productType: "deposit",
                quote: name
              }))
            })
          })
        : original(...args)
    );
    vi.mocked(drafts.generateForAutomation).mockImplementation(async (raw) => {
      const request = raw as { values: ProductEditorValues; sourceUrl: string };
      const proposal = structuredClone(result);
      proposal.values.name = request.values.name;
      proposal.values.actionLinks[0]!.url = request.sourceUrl;
      return {
        result: {
          ...proposal,
          sources: proposal.sources.map((source) => ({ ...source, kind: "url" as const }))
        },
        doc,
        config: { ...DEFAULT_SETTINGS, apiKey: "test" },
        bankName: "Autonomy test bank"
      };
    });
    const clock = vi.spyOn(Date, "now");
    const firstBatch = {
      ...input,
      onProgress: async (event: AutomationEvent) => {
        events.push(event);
        if (event.action === "product_created") clock.mockReturnValue(Date.now() + 91_000);
      }
    };
    try {
      expect((await executor.execute(firstBatch)).hasMore).toBe(true);
      expect((await published()).map(({ product }) => product.name)).toEqual([names[0]]);
      const [bank] = await connection.database.select().from(banks).where(eq(banks.publicId, input.bankPublicId));
      const publicCatalog = await new CatalogService(connection).listDepositOffers(parseDepositListQuery({ bank: bank!.slug }));
      expect(publicCatalog.items).toHaveLength(1);
    } finally {
      clock.mockRestore();
    }
    await executor.execute({ ...input, previousEvents: [...events] });
    expect((await published()).map(({ product }) => product.name).sort()).toEqual(names);
    expect(
      new Set(
        events
          .filter(({ action }) => action === "product_completed")
          .map(({ details }) => details?.key)
      ).size
    ).toBe(2);
  });

  it("rechecks and publishes a blocked card before starting the next one", async () => {
    const first = { name: values.name, url: sourceUrl, productType: "deposit" };
    const next = { ...first, name: "Вклад Следующий", url: "https://bank.example/deposits/next" };
    const audit = vi.mocked(model.auditDepositRate);
    audit.mockResolvedValueOnce({ ...verified, status: "error", comparisons: [] });
    const generate = vi.mocked(drafts.generateForAutomation);
    const generateDraft = generate.getMockImplementation()!;
    generate.mockImplementation(async (...args) => {
      const request = args[0] as { values: ProductEditorValues; sourceUrl: string; instructions: string };
      if (request.sourceUrl === next.url)
        expect((await published()).map(({ product }) => product.name)).toEqual([first.name]);
      const draft = await generateDraft(...args);
      draft.result.values.name = request.values.name;
      draft.result.values.actionLinks[0]!.url = request.sourceUrl;
      return draft;
    });
    await executor.execute({ ...input, previousEvents: [{
      at: new Date().toISOString(), level: "info", action: "discovered", message: "Найдено два продукта",
      details: { candidates: [first, next], pendingUrls: [] }
    }] });
    expect(generate.mock.calls[1]?.[0]).toMatchObject({
      sourceUrl, instructions: expect.stringContaining("Независимая сверка ставок не завершена")
    });
    expect(events.filter(({ action }) => action === "product_checking" || action === "product_created")
      .map(({ action, productName }) => [action, productName])).toEqual([
      ["product_checking", first.name], ["product_checking", first.name],
      ["product_created", first.name], ["product_checking", next.name], ["product_created", next.name]
    ]);
  });

  it("recovers a named official card when the inventory model leaves it out", async () => {
    vi.mocked(parser.parseFromUrl).mockResolvedValue({
      ...doc,
      catalogLinks: [{ url: sourceUrl, title: values.name, productType: "deposit" }]
    });
    const generate = vi.mocked(model.generateAutomationResponse);
    const original = generate.getMockImplementation()!;
    generate.mockImplementation((...args) =>
      args[1].startsWith("Извлеки действующие")
        ? Promise.resolve({ usage: undefined, text: '{"products":[]}' })
        : original(...args)
    );
    await executor.execute(input);
    expect(await published()).toHaveLength(1);
    expect(events.some(({ action }) => action === "catalog_links_recovered")).toBe(true);
    expect(model.auditDepositRate).toHaveBeenCalledOnce();
  });

  it("preserves official links across a gateway outage and checks the connection before resuming them", async () => {
    const modelResponse = vi.mocked(model.generateAutomationResponse);
    modelResponse.mockRejectedValueOnce(new AuditRequestError("Истекло время ожидания", { code: "REQUEST_TIMEOUT" }));
    vi.mocked(parser.parseFromUrl).mockResolvedValue({
      ...doc, catalogLinks: [{ url: sourceUrl, title: values.name, productType: "deposit" }]
    });
    await expect(executor.execute(input)).rejects.toMatchObject({ details: { code: "REQUEST_TIMEOUT" } });
    expect(events.find(({ action }) => action === "catalog_candidates_confirmed")?.details?.candidates)
      .toEqual([expect.objectContaining({ name: values.name, url: sourceUrl })]);
    const previousEvents: AutomationEvent[] = [...events, {
      at: new Date().toISOString(), level: "error", action: "retry_scheduled", message: "Шлюз ждёт",
      details: { reason: "gateway_timeout" }
    }];
    const probe = vi.spyOn(model, "testConnection")
      .mockResolvedValueOnce({ success: false, message: "Нет ответа", latencyMs: 18000, errorCode: "REQUEST_TIMEOUT" })
      .mockResolvedValueOnce({ success: true, message: "Есть ответ", latencyMs: 1 });
    await expect(executor.execute({ ...input, previousEvents })).rejects.toMatchObject({ details: { code: "AUTOMATION_GATEWAY_TIMEOUT" } });
    expect(drafts.generateForAutomation).not.toHaveBeenCalled();
    expect(modelResponse).toHaveBeenCalledOnce();
    await expect(executor.execute({ ...input, previousEvents })).resolves.toMatchObject({ hasMore: true });
    expect(probe).toHaveBeenCalledTimes(2);
    expect(await published()).toHaveLength(1);
    expect(modelResponse.mock.calls.filter(([, system]) => system.startsWith("Извлеки действующие"))).toHaveLength(1);
  });

  it("publishes a product from an official link even when the catalog answer cannot be parsed", async () => {
    vi.mocked(parser.parseFromUrl).mockResolvedValue({
      ...doc, catalogLinks: [{ url: sourceUrl, title: values.name, productType: "deposit" }]
    });
    const generate = vi.mocked(model.generateAutomationResponse);
    const original = generate.getMockImplementation()!;
    generate.mockImplementation((...args) =>
      args[1].startsWith("Извлеки действующие")
        ? Promise.resolve({ text: "Thinking Process:\nNo complete JSON", usage: undefined })
        : original(...args)
    );
    await expect(executor.execute(input)).resolves.toMatchObject({ hasMore: true });
    expect(events.map(({ action }) => action)).toContain("catalog_inventory_deferred");
    expect(model.auditDepositRate).toHaveBeenCalledOnce();
    expect(await published()).toHaveLength(1);

    await expect(executor.execute({ ...input, previousEvents: [...events] }))
      .rejects.toMatchObject({ details: { code: "CATALOG_INVALID_JSON" } });
    expect(await published()).toHaveLength(1);
  });

  it("discovers and publishes through the independent gateway after the primary search times out", async () => {
    const primaryUrl = "https://primary.example/v1beta";
    const reserveUrl = "https://reserve.example/v1beta";
    vi.mocked(auditor.productDraftConnectionConfig).mockResolvedValue({
      ...DEFAULT_SETTINGS, provider: "gemini_proxy", baseUrl: primaryUrl, apiKey: "primary-key",
      reserveBaseUrl: reserveUrl, reserveApiKey: "reserve-key"
    });
    const generate = vi.mocked(model.generateAutomationResponse);
    generate.mockRejectedValueOnce(new AuditRequestError("Истекло время ожидания", { code: "REQUEST_TIMEOUT" }));
    const draft = vi.mocked(drafts.generateForAutomation);
    const originalDraft = draft.getMockImplementation()!;
    draft.mockImplementation(async (...args) => {
      expect(args[1].documentFallback?.active?.()).toMatchObject({ baseUrl: reserveUrl, apiKey: "reserve-key" });
      const prepared = await originalDraft(...args);
      const request = args[0] as { values: ProductEditorValues; sourceUrl: string };
      prepared.result.values.name = request.values.name;
      prepared.result.values.actionLinks[0]!.url = request.sourceUrl;
      return prepared;
    });
    const reserve = vi.fn(async (_model?: string) => undefined);
    const bankRun = { ...input, reserveModelCall: reserve, settings: { ...input.settings, documentFallbackEnabled: true } };
    await executor.execute(bankRun);
    expect(generate.mock.calls[0]?.[0]).toMatchObject({ baseUrl: primaryUrl, apiKey: "primary-key" });
    for (const [config] of generate.mock.calls.slice(1))
      expect(config).toMatchObject({ baseUrl: reserveUrl, apiKey: "reserve-key" });
    expect(model.auditDepositRate).toHaveBeenCalledWith(expect.objectContaining({ baseUrl: reserveUrl, apiKey: "reserve-key" }),
      expect.anything(), expect.anything(), sourceUrl, "url", expect.any(AbortSignal));
    expect(reserve.mock.calls).toEqual([[], ["gemini-3.1-pro"], ["gemini-3.1-pro"], ["gemini-3.1-pro"]]);
    expect(await published()).toHaveLength(1);
    await executor.execute({ ...bankRun, previousEvents: [...events, {
      at: new Date().toISOString(), level: "info", action: "discovered", message: "Найден следующий вклад",
      details: { pendingUrls: [], candidates: [{ name: "Вклад Резерв", url: "https://bank.example/deposits/reserve", productType: "deposit" }] }
    }] });
    expect((await published()).map(({ product }) => product.name)).toContain("Вклад Резерв");
    expect(generate.mock.calls.filter(([config]) => config.baseUrl === primaryUrl)).toHaveLength(1);
  });

  it("resumes an inaccessible homepage from routes on the official sitemap", async () => {
    const readMap = vi.spyOn(sitemap, "officialSitemapRoutes").mockResolvedValue([sourceUrl]);
    vi.mocked(parser.parseFromUrl).mockImplementation(async (url) => {
      if (url === "https://bank.example") throw new Error("Источник временно недоступен");
      return doc;
    });
    expect((await executor.execute(input)).hasMore).toBe(true);
    expect(model.generateAutomationResponse).not.toHaveBeenCalled();
    const frontier = events.find(({ action }) => action === "discovery_frontier");
    expect(frontier?.details?.pendingUrls).toEqual([sourceUrl, "https://bank.example"]);
    await executor.execute({ ...input, previousEvents: [...events] });
    expect(readMap).toHaveBeenCalledOnce();
    expect(await published()).toHaveLength(1);
  });

  it("discovers a product described by a PDF linked from the bank catalog", async () => {
    const file = "https://cdn.example/tariffs/income.pdf";
    vi.mocked(parser.parseFromUrl).mockResolvedValue({
      ...doc,
      sourceUrl: "https://bank.example",
      catalogLinks: [{ url: file, title: "Вклад «Тестовый»", productType: "deposit" }]
    });
    const generate = vi.mocked(model.generateAutomationResponse);
    const original = generate.getMockImplementation()!;
    generate.mockImplementation((...args) =>
      args[1].startsWith("Извлеки действующие")
        ? Promise.resolve({ usage: undefined, text: '{"products":[]}' })
        : original(...args)
    );
    await executor.execute(input);
    expect(drafts.generateForAutomation).toHaveBeenCalledWith(
      expect.objectContaining({ sourceUrl: "https://bank.example" }),
      expect.anything()
    );
    expect(vi.mocked(parser.parseFromUrl).mock.calls.map(([url]) => url)).toEqual([
      "https://bank.example"
    ]);
    expect(await published()).toHaveLength(1);
  });
});
