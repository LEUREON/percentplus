import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import {
  auditLogs,
  banks,
  depositOffers,
  depositOfferVersions,
  depositProducts
} from "@bank-scanner/database/schema";
import {
  productActionUrl,
  type AiProductDraftJob,
  type AiProductDraftRequest,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";
import { parseEditorValues } from "../crm-catalog/product-editor.input.js";
import { boundedText, sourceHttpUrl, record } from "./ai-rate-auditor.input.js";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";
import {
  DocumentParserService,
  SourceCollectionError,
  type ParsedDocumentResult
} from "./document-parser.service.js";
import { GeminiClientService, type ClientConnectionConfig } from "./gemini-client.service.js";
import {
  DRAFT_FIELD_GUIDE,
  DRAFT_RATE_TEMPLATE,
  PRODUCT_DRAFT_SYSTEM_PROMPT,
  draftStyleExample
} from "./product-draft-prompt.js";
import { parseProductDraft } from "./product-draft-response.js";
import { normalizeDraftParameters } from "@bank-scanner/contracts/product-editor";
import {
  AI_AUDITOR_LIMITS,
  AI_DOCUMENT_BASE64_LIMIT
} from "@bank-scanner/contracts/ai-rate-auditor";
import {
  applyDraftConditionReview,
  prepareDraftConditionReview
} from "./product-draft-conditions.js";

type Job = AiProductDraftJob & {
  owner: string;
  fingerprint: string;
  createdAt: number;
  controller: AbortController;
};
export function parseProductDraftInput(raw: unknown): AiProductDraftRequest {
  const body = record(raw);
  let values: ProductEditorValues;
  try {
    values = parseEditorValues(body.values);
  } catch (error) {
    if (!(error instanceof BadRequestException)) throw error;
    throw new BadRequestException(
      "Текущая карточка содержит некорректные поля. Проверьте заполнение ставок и параметров. Загрузка источников и запрос к ИИ ещё не начинались."
    );
  }
  if (!values.bankPublicId || !values.name.trim())
    throw new BadRequestException("Выберите банк и укажите название продукта.");
  const sourceLink = boundedText(body.sourceUrl, "Ссылка на источник", 8000);
  const sourceUrl = sourceHttpUrl(sourceLink).href;
  if (
    !values.actionLinks.some((link) => productActionUrl(link.url)) &&
    values.actionLinks.every((link) => !link.url.trim())
  ) {
    values.actionLinks = [
      {
        id: values.actionLinks[0]?.id || "main",
        label: values.actionLinks[0]?.label || "На сайт банка",
        url: new URL(sourceLink).href,
        showOnCard: true
      },
      ...values.actionLinks.slice(1)
    ];
  }
  const instructions =
    body.instructions === undefined
      ? ""
      : boundedText(body.instructions, "Указания для заполнения", 4000);
  if (body.useExamples !== undefined && typeof body.useExamples !== "boolean")
    throw new BadRequestException("Некорректная настройка примеров.");
  const sourceText =
    body.sourceText === undefined
      ? ""
      : boundedText(body.sourceText, "Текст источника", AI_AUDITOR_LIMITS.maxInputChars);
  if (sourceText && sourceText.length < 40)
    throw new BadRequestException("Вставьте полный текст условий — не менее 40 символов.");
  if (sourceText && body.attachment !== undefined)
    throw new BadRequestException("Выберите один источник: вставленный текст или документ.");
  let attachment: AiProductDraftRequest["attachment"];
  if (body.attachment !== undefined) {
    const file = record(body.attachment);
    const name = boundedText(file.name, "Название документа", 180);
    const mimeType = boundedText(file.mimeType, "Тип документа", 150);
    if (
      ![
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "text/plain",
        "text/csv"
      ].includes(mimeType)
    )
      throw new BadRequestException("Поддерживаются PDF с текстом, DOCX, TXT и CSV.");
    const base64 = boundedText(file.base64, "Документ", AI_DOCUMENT_BASE64_LIMIT);
    if (
      !base64 ||
      base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(base64) ||
      Buffer.from(base64, "base64").length > AI_AUDITOR_LIMITS.maxDocumentBytes
    )
      throw new BadRequestException("Документ повреждён или превышает 25 МБ.");
    attachment = { name, mimeType, base64 };
  }
  return {
    values,
    sourceUrl,
    instructions,
    useExamples: body.useExamples !== false,
    ...(sourceText ? { sourceText } : {}),
    ...(attachment ? { attachment } : {})
  };
}
@Injectable()
export class ProductDraftAiService {
  private readonly jobs = new Map<string, Job>();
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly connection: DatabaseConnection,
    @Inject(AiRateAuditorService) private readonly auditor: AiRateAuditorService,
    @Inject(DocumentParserService) private readonly parser: DocumentParserService,
    @Inject(GeminiClientService) private readonly model: GeminiClientService
  ) {}
  async start(raw: unknown, request: CrmAuthenticatedRequest) {
    const input = parseProductDraftInput(raw);
    const owner = request.crmAuth!.user.publicId;
    const fingerprint = JSON.stringify(input);
    for (const [id, job] of this.jobs)
      if (Date.now() - job.createdAt > 60 * 60 * 1000) this.jobs.delete(id);
    const finished = [...this.jobs.values()].filter(
      (job) => job.status === "completed" || job.status === "failed" || job.status === "cancelled"
    );
    for (const job of finished.slice(0, Math.max(0, finished.length - 20)))
      this.jobs.delete(job.jobId);
    const active = [...this.jobs.values()].filter(
      (job) => job.status === "sources" || job.status === "model"
    );
    const previous = active.find((job) => job.owner === owner);
    if (previous) {
      if (previous.fingerprint === fingerprint) return { jobId: previous.jobId };
      throw new ConflictException("Уже идёт ИИ-заполнение другой карточки. Дождитесь завершения.");
    }
    if (active.length >= 3)
      throw new ConflictException("ИИ готовит другие карточки. Повторите немного позже.");
    // Reserve before awaiting settings to prevent double-clicks creating duplicate paid work.
    const job: Job = {
      jobId: randomUUID(),
      owner,
      fingerprint,
      createdAt: Date.now(),
      status: "sources",
      controller: new AbortController()
    };
    this.jobs.set(job.jobId, job);
    void this.run(job, input, request).catch(() => {
      if (job.controller.signal.aborted) return;
      job.status = "failed";
      job.error = "ИИ-заполнение прервано. Карточка не изменена.";
    });
    return { jobId: job.jobId };
  }
  get(id: string, owner: string): AiProductDraftJob {
    const job = this.jobs.get(id);
    if (!job || job.owner !== owner || Date.now() - job.createdAt > 60 * 60 * 1000)
      throw new NotFoundException(
        "Задание ИИ-заполнения недоступно или сервер был перезапущен. Карточка не изменена."
      );
    return {
      jobId: job.jobId,
      status: job.status,
      ...(job.result ? { result: job.result } : {}),
      ...(job.error ? { error: job.error } : {}),
      ...(job.errorCode ? { errorCode: job.errorCode } : {})
    };
  }
  cancel(id: string, owner: string): AiProductDraftJob {
    this.get(id, owner);
    const job = this.jobs.get(id)!;
    if (job.status === "sources" || job.status === "model") {
      job.status = "cancelled";
      job.fingerprint = "";
      job.controller.abort();
    }
    return this.get(id, owner);
  }
  private async run(job: Job, input: AiProductDraftRequest, request: CrmAuthenticatedRequest) {
    const signal = job.controller.signal;
    try {
      signal.throwIfAborted();
      const config = await this.auditor.productDraftConnectionConfig();
      signal.throwIfAborted();
      const [bank] = await this.connection.database
        .select({ name: banks.name })
        .from(banks)
        .where(and(eq(banks.publicId, input.values.bankPublicId), isNull(banks.archivedAt)))
        .limit(1);
      if (!bank) throw new BadRequestException("Выбранный банк недоступен.");
      signal.throwIfAborted();
      const doc = await this.sourceDocument(input, signal);
      signal.throwIfAborted();
      if (doc.text.trim().length < 40)
        throw new BadRequestException(
          "Источник не содержит достаточно текста. Для скана загрузите PDF с распознанным текстом."
        );
      const examples = input.useExamples ? await this.examples(input.values) : [];
      signal.throwIfAborted();
      const result = await this.generate(
        config,
        input,
        bank.name,
        doc,
        examples,
        () => {
          signal.throwIfAborted();
          job.status = "model";
        },
        signal
      );
      signal.throwIfAborted();
      await this.connection.database.insert(auditLogs).values({
        action: "catalog.editor.ai_draft.generated",
        actorUserId: request.crmAuth!.user.id,
        entityType: "catalog.product_editor_ai",
        entityPublicId: job.jobId,
        requestId: request.id,
        ipAddress: request.ip,
        afterState: {
          bankPublicId: input.values.bankPublicId,
          productName: input.values.name,
          rateCount: result.values.rates.length,
          warningsCount: result.warnings.length,
          usage: result.usage ?? null
        }
      });
      signal.throwIfAborted();
      job.result = result;
      job.status = "completed";
    } catch (error) {
      if (signal.aborted) {
        job.status = "cancelled";
        return;
      }
      job.status = "failed";
      if (error instanceof SourceCollectionError && error.diagnostics.code)
        job.errorCode = error.diagnostics.code;
      job.error =
        error instanceof BadRequestException || error instanceof SourceCollectionError
          ? error.message
          : "Не удалось подготовить черновик. Проверьте доступность источника или загрузите официальный документ. Карточка не изменена.";
    } finally {
      job.fingerprint = "";
      delete input.attachment;
    }
  }
  private async sourceDocument(
    input: AiProductDraftRequest,
    signal: AbortSignal
  ): Promise<ParsedDocumentResult> {
    if (input.sourceText) {
      const doc = await this.parser.parseFromBuffer(
        Buffer.from(input.sourceText, "utf8"),
        "text/plain",
        "source.txt"
      );
      return {
        ...doc,
        sourceUrl: input.sourceUrl,
        sources: [
          {
            id: "S1",
            url: input.sourceUrl,
            title: "Текст страницы (вставлен вручную)",
            status: "loaded"
          }
        ],
        warnings: [
          ...(doc.warnings ?? []),
          "Источник вставлен вручную. Проверьте полноту текста и актуальность условий на странице банка."
        ]
      };
    }
    if (input.attachment)
      return this.parser.parseFromBuffer(
        Buffer.from(input.attachment.base64, "base64"),
        input.attachment.mimeType,
        input.attachment.name
      );
    const doc = await this.parser.parseSources(
      input.sourceUrl,
      input.instructions,
      input.values.name,
      signal
    );
    const unreadable = new Set(
      (doc.documents ?? [])
        .filter(
          ({ document }) =>
            document.format === "pdf" &&
            !/[\p{L}\p{N}]/u.test(document.text.replace(/--\s*\d+\s+of\s+\d+\s*--/g, ""))
        )
        .map(({ id }) => id)
    );
    if (!unreadable.size) return doc;
    const documents = (doc.documents ?? []).filter(({ id }) => !unreadable.has(id));
    const text = documents
      .map(({ id, document }) => `ИСТОЧНИК ${id}\n${document.text}`)
      .join("\n\n");
    const message =
      "PDF не содержит извлекаемого текста. Нужен документ с распознанным текстом; ставки этого файла не проверены.";
    return {
      ...doc,
      text,
      extractedLength: text.length,
      documents,
      ...(doc.sources
        ? {
            sources: doc.sources.map((source) =>
              unreadable.has(source.id)
                ? { ...source, status: "failed" as const, error: message }
                : source
            )
          }
        : {}),
      incomplete: true,
      warnings: [
        ...(doc.warnings ?? []),
        ...[...unreadable].map((id) => `Источник ${id}: ${message}`)
      ]
    };
  }
  private async examples(values: ProductEditorValues) {
    const rows = await this.connection.database
      .select({
        bankName: banks.name,
        productName: depositProducts.name,
        extra: depositOfferVersions.extraConditions
      })
      .from(depositOffers)
      .innerJoin(depositProducts, eq(depositProducts.id, depositOffers.depositProductId))
      .innerJoin(banks, eq(banks.id, depositProducts.bankId))
      .innerJoin(
        depositOfferVersions,
        eq(depositOfferVersions.id, depositOffers.currentPublishedVersionId)
      )
      .where(
        and(
          isNull(depositOffers.archivedAt),
          isNull(depositProducts.archivedAt),
          isNull(banks.archivedAt),
          eq(depositProducts.productType, values.productType)
        )
      )
      .orderBy(
        desc(sql`${banks.publicId} = ${values.bankPublicId}::uuid`),
        desc(depositOfferVersions.publishedAt)
      )
      .limit(5);
    return rows
      .flatMap((row) => {
        try {
          const saved = (row.extra as Record<string, unknown> | null)?.editorValues;
          return saved
            ? [
                {
                  bankName: row.bankName,
                  productName: row.productName,
                  style: draftStyleExample(parseEditorValues(saved))
                }
              ]
            : [];
        } catch {
          return [];
        }
      })
      .slice(0, 3);
  }
  private async generate(
    config: ClientConnectionConfig,
    input: AiProductDraftRequest,
    bankName: string,
    doc: ParsedDocumentResult,
    examples: Array<{
      bankName: string;
      productName: string;
      style: ReturnType<typeof draftStyleExample>;
    }>,
    onModel: () => void,
    signal: AbortSignal
  ) {
    const documents = doc.documents ?? [{ id: "S1", document: doc }];
    const prompt = JSON.stringify({
      date: new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Moscow",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(new Date()),
      bankName,
      productName: input.values.name,
      editorInstructions: input.instructions,
      currentCard: input.values,
      rowTemplate: {
        ...DRAFT_RATE_TEMPLATE,
        rateFixed: input.values.productType === "deposit",
        termEnabled: input.values.productType === "deposit",
        calculationDays:
          input.values.productType === "deposit"
            ? null
            : (input.values.rates[0]?.calculationDays ?? 30),
        accrualRules: {
          ...DRAFT_RATE_TEMPLATE.accrualRules,
          balance: input.values.productType === "deposit" ? "principal" : "daily"
        }
      },
      fieldGuide: DRAFT_FIELD_GUIDE,
      styleExamples: examples.map((example) => example.style),
      documents: documents.map(({ id, document }) => ({ id, text: document.text })),
      sourceWarnings: doc.warnings ?? []
    });
    if (prompt.length > (config.maxInputChars ?? 120000))
      throw new BadRequestException(
        `Документы и контекст превышают лимит входа (${prompt.length} символов). Выберите более точный документ или увеличьте лимит в настройках ИИ. Текст не обрезался.`
      );
    onModel();
    const generated = await this.model.generateProductDraft(
      config,
      PRODUCT_DRAFT_SYSTEM_PROMPT,
      prompt,
      signal
    );
    signal.throwIfAborted();
    const parsed = parseProductDraft(generated.text, input.values, doc, {
      clearUnverifiedRates: true,
      restoreUnverifiedSections: true
    });
    normalizeDraftParameters(parsed.values);
    const review = prepareDraftConditionReview(parsed.values);
    let removedConditions = review.removed;
    let usage = generated.usage;
    if (review.groups.length) {
      const reviewPrompt = JSON.stringify({
        groups: review.groups.map(({ id, conditions }) => ({ groupId: id, conditions }))
      });
      try {
        if (reviewPrompt.length > (config.maxInputChars ?? 120000))
          throw new Error("review input limit");
        const checked = await this.model.reviewProductDraftConditions(config, reviewPrompt, signal);
        signal.throwIfAborted();
        if (checked.usage)
          usage = {
            inputTokens: (usage?.inputTokens ?? 0) + checked.usage.inputTokens,
            outputTokens: (usage?.outputTokens ?? 0) + checked.usage.outputTokens,
            weightedTokens: (usage?.weightedTokens ?? 0) + checked.usage.weightedTokens
          };
        const removed = applyDraftConditionReview(parsed.values, review.groups, checked.text);
        if (removed === null) throw new Error("invalid condition review");
        removedConditions += removed;
      } catch {
        signal.throwIfAborted();
        parsed.warnings.push(
          "Не удалось подтвердить отсутствие смысловых повторов условий. Условия сохранены без удаления; проверьте их вручную."
        );
      }
    }
    if (removedConditions)
      parsed.warnings.push(
        `Проверка условий: убрано повторяющихся пунктов — ${removedConditions}. Полные формулировки и отличающиеся условия сохранены.`
      );
    const sources = input.attachment
      ? [{ id: "S1", title: input.attachment.name, url: "", kind: "file" as const }]
      : (
          doc.sources ?? [
            { id: "S1", title: input.sourceUrl, url: input.sourceUrl, status: "loaded" }
          ]
        )
          .filter((source) => source.status === "loaded")
          .map(({ id, title, url }) => ({ id, title, url, kind: "url" as const }));
    return {
      ...parsed,
      sources,
      styleExamples: examples.map(({ bankName, productName }) => ({ bankName, productName })),
      ...(usage ? { usage } : {})
    };
  }
}
