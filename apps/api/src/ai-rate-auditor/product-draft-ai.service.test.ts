import { beforeEach, expect, it, vi } from "vitest";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { ProductDraftAiService, parseProductDraftInput } from "./product-draft-ai.service.js";
import { productDraftFixture } from "./fixtures/product-draft.js";
import { auditLogs } from "@bank-scanner/database/schema";
import { DocumentParserService, SourceCollectionError } from "./document-parser.service.js";
import { AI_AUDITOR_LIMITS } from "@bank-scanner/contracts/ai-rate-auditor";
const fixture = () => productDraftFixture();
const request = {
  crmAuth: { user: { publicId: "owner", id: 1n } },
  id: "request",
  ip: "127.0.0.1"
} as CrmAuthenticatedRequest;
function setup() {
  const { original, doc, answer } = fixture();
  const insertValues = vi.fn().mockResolvedValue(undefined);
  const query = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([{ name: "Bank" }])
  };
  const database = {
    select: vi.fn().mockReturnValue(query),
    insert: vi.fn().mockReturnValue({ values: insertValues }),
    update: vi.fn(),
    transaction: vi.fn()
  };
  const auditor = {
    productDraftConnectionConfig: vi
      .fn()
      .mockResolvedValue({ provider: "gemini", apiKey: "secret", maxInputChars: 120000 })
  };
  const parser = {
    parseSources: vi.fn().mockResolvedValue(doc),
    parseFromBuffer: vi.fn().mockResolvedValue(doc)
  };
  const model = {
    reviewProductDraftConditions: vi.fn().mockResolvedValue({ text: '{"groups":[]}' }),
    generateProductDraft: vi.fn().mockResolvedValue({
      text: JSON.stringify(answer),
      usage: { inputTokens: 10, outputTokens: 20, weightedTokens: 90 }
    })
  };
  const service = new ProductDraftAiService(
    { database } as never,
    auditor as never,
    parser as never,
    model as never
  );
  const input = {
    values: original,
    sourceUrl: "https://bank.example/product",
    instructions: "Единый стиль",
    useExamples: false
  };
  return { service, input, parser, model, database, auditor, answer, doc };
}
async function finish(service: ProductDraftAiService, jobId: string) {
  for (let count = 0; count < 30; count++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const job = service.get(jobId, "owner");
    if (["completed", "failed", "cancelled"].includes(job.status)) return job;
  }
  throw new Error("Job did not finish");
}
beforeEach(() => vi.clearAllMocks());
it("completes a paid draft once when an operations quote is unverifiable, preserving the original operations", async () => {
  const { service, input, answer, model, database } = setup();
  const before = structuredClone(input.values);
  answer.values.operations.withdrawal.enabled = true;
  answer.evidence.push({
    section: "operations",
    sourceId: "S1",
    quote: "Снятие разрешено в любой момент без ограничений."
  });
  model.generateProductDraft.mockResolvedValue({
    text: JSON.stringify(answer),
    usage: { inputTokens: 10, outputTokens: 20, weightedTokens: 90 }
  });
  const { jobId } = await service.start(input, request);
  const job = await finish(service, jobId);
  expect(job.status).toBe("completed");
  expect(job.result!.values.operations).toEqual(before.operations);
  expect(job.result!.values.rates.map(({ id, ratePercent }) => ({ id, ratePercent }))).toEqual(
    answer.values.rates.map(({ id, ratePercent }) => ({ id, ratePercent }))
  );
  expect(job.result!.evidence.some((proof) => proof.section === "operations")).toBe(false);
  expect(job.result!.warnings.join(" ")).toContain("изменения ИИ не приняты");
  expect(model.generateProductDraft).toHaveBeenCalledOnce();
  expect(model.reviewProductDraftConditions).not.toHaveBeenCalled();
  expect(database.update).not.toHaveBeenCalled();
  expect(database.transaction).not.toHaveBeenCalled();
  expect(input.values).toEqual(before);
});
it("completes a draft with malformed generated schema metadata without repeating the model request", async () => {
  const { service, input, answer, model } = setup();
  Object.assign(answer.values, { schemaVersion: "1" });
  model.generateProductDraft.mockResolvedValueOnce({ text: JSON.stringify(answer) });
  const { jobId } = await service.start(input, request);
  const job = await finish(service, jobId);
  expect(job.status).toBe("completed");
  expect(job.result!.values.schemaVersion).toBe(1);
  expect(job.result!.values.rates[0]!.ratePercent).toBe(answer.values.rates[0]!.ratePercent);
  expect(model.generateProductDraft).toHaveBeenCalledOnce();
});
it("loads an anchored bank URL without its fragment and preserves the original card link", async () => {
  const { service, input, parser } = setup();
  const sourceUrl =
    "https://www.gazprombank.ru/personal/increase/deposits/detail/6992387/?channel=online#how-to-open";
  const beforeLinks = structuredClone(input.values.actionLinks);
  const parsed = parseProductDraftInput({ ...input, sourceUrl });
  expect(parsed.sourceUrl).toBe(sourceUrl.split("#")[0]);
  expect(parsed.values.actionLinks).toEqual(beforeLinks);
  const { jobId } = await service.start({ ...input, sourceUrl }, request);
  expect((await finish(service, jobId)).status).toBe("completed");
  expect(parser.parseSources).toHaveBeenCalledWith(
    sourceUrl.split("#")[0],
    input.instructions,
    input.values.name,
    expect.any(AbortSignal)
  );
  const empty = structuredClone(input.values);
  empty.actionLinks = [{ id: "main", label: "На сайт банка", url: "", showOnCard: true }];
  expect(
    parseProductDraftInput({ ...input, values: empty, sourceUrl }).values.actionLinks[0]!.url
  ).toBe(sourceUrl);
});
it("excludes image-only PDF text placeholders from model evidence and reports incomplete sources", async () => {
  const { service, input, parser, model, doc } = setup();
  parser.parseSources.mockResolvedValue({
    ...doc,
    documents: [
      { id: "S1", document: doc },
      { id: "S2", document: { ...doc, format: "pdf", text: "•\n•\n-- 1 of 1 --\n" } }
    ],
    sources: [
      ...doc.sources!,
      { id: "S2", title: "Таблица ставок", url: "https://bank.example/rates.pdf", status: "loaded" }
    ]
  } as never);
  const { jobId } = await service.start(input, request);
  const job = await finish(service, jobId);
  expect(job.status).toBe("completed");
  const prompt = JSON.parse(model.generateProductDraft.mock.calls[0]![2]);
  expect(prompt.documents.map((d: { id: string }) => d.id)).toEqual(["S1"]);
  expect(job.result!.sources.map((s) => s.id)).toEqual(["S1"]);
  expect(job.result!.warnings.join(" ")).toContain(
    "Источник S2: PDF не содержит извлекаемого текста"
  );
  expect(job.result!.warnings.join(" ")).toContain("Загружены не все источники");
});
it("distinguishes invalid existing card values from a rejected model answer or a broken PDF", async () => {
  const { service, input, model, parser } = setup();
  const values = structuredClone(input.values);
  Object.assign(values.rates[0]!, { capitalizationFrequency: "" });
  await expect(service.start({ ...input, values }, request)).rejects.toThrow("Текущая карточка");
  expect(parser.parseSources).not.toHaveBeenCalled();
  expect(parser.parseFromBuffer).not.toHaveBeenCalled();
  expect(model.generateProductDraft).not.toHaveBeenCalled();
});
it("returns a proposal owned by the requesting user without saving or publishing a card", async () => {
  const { service, input, model, database } = setup();
  const { jobId } = await service.start(input, request);
  const result = await finish(service, jobId);
  expect(result.status).toBe("completed");
  expect(result.result!.values.name).toBe(input.values.name);
  expect(() => service.get(jobId, "another-owner")).toThrow("недоступно");
  expect(database.update).not.toHaveBeenCalled();
  expect(database.transaction).not.toHaveBeenCalled();
  expect(database.insert).toHaveBeenCalledWith(auditLogs);
  expect(model.generateProductDraft).toHaveBeenCalledTimes(1);
  expect(model.reviewProductDraftConditions).not.toHaveBeenCalled();
  expect(JSON.stringify(result)).not.toContain("secret");
});
it("reviews semantic duplicates after validation, keeps the complete condition and accounts for both calls", async () => {
  const { service, input, model, answer } = setup();
  answer.values.rates[0]!.conditions = [
    {
      id: "full",
      title: "Надбавка за новые деньги",
      description:
        "Надбавка 3% годовых для средств, которых не было в банке за 30 дней до открытия вклада. Средства с уже начисляемой надбавкой не учитываются."
    },
    { id: "short", title: "Новые деньги", description: "Новые деньги за 30 дней (+3% годовых)." }
  ];
  model.generateProductDraft.mockResolvedValue({
    text: JSON.stringify(answer),
    usage: { inputTokens: 10, outputTokens: 20, weightedTokens: 90 }
  });
  model.reviewProductDraftConditions.mockResolvedValue({
    text: '{"groups":[{"groupId":"G1","merges":[{"keepId":"C1","removeIds":["C2"]}]}]}',
    usage: { inputTokens: 2, outputTokens: 3, weightedTokens: 14 }
  } as never);
  const { jobId } = await service.start(input, request);
  const result = await finish(service, jobId);
  expect(result.status).toBe("completed");
  expect(result.result!.values.rates[0]!.conditions).toEqual([
    answer.values.rates[0]!.conditions![0]
  ]);
  expect(result.result!.warnings.some((text) => text.includes("повторяющихся пунктов — 1"))).toBe(
    true
  );
  expect(result.result!.usage).toEqual({ inputTokens: 12, outputTokens: 23, weightedTokens: 104 });
  expect(model.reviewProductDraftConditions).toHaveBeenCalledTimes(1);
});
it("preserves a valid proposal and every condition when semantic review fails, without a paid retry", async () => {
  const { service, input, model, answer } = setup();
  answer.values.rates[0]!.conditions = [
    { id: "a", title: "Покупки", description: "От 20 000 рублей." },
    { id: "b", title: "Подписка", description: "Тариф Премиум." }
  ];
  model.generateProductDraft.mockResolvedValue({
    text: JSON.stringify(answer),
    usage: { inputTokens: 10, outputTokens: 20, weightedTokens: 90 }
  });
  model.reviewProductDraftConditions.mockRejectedValue(new Error("private upstream error"));
  const { jobId } = await service.start(input, request);
  const result = await finish(service, jobId);
  expect(result.status).toBe("completed");
  expect(result.result!.values.rates[0]!.conditions).toEqual(answer.values.rates[0]!.conditions);
  expect(result.result!.warnings.some((text) => text.includes("смысловых повторов"))).toBe(true);
  expect(model.reviewProductDraftConditions).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(result)).not.toContain("private upstream");
});
it("deduplicates concurrent clicks before the first asynchronous operation and rejects other work", async () => {
  const { service, input, model } = setup();
  const first = await service.start(input, request);
  const second = await service.start(input, request);
  expect(second.jobId).toBe(first.jobId);
  await expect(service.start({ ...input, instructions: "Другое" }, request)).rejects.toThrow(
    "Уже идёт"
  );
  await finish(service, first.jobId);
  expect(model.generateProductDraft).toHaveBeenCalledTimes(1);
});
it("returns unsupported rates as empty review fields rather than accepting them or losing the whole draft", async () => {
  const { service, input, model, answer } = setup();
  answer.values.rates[0]!.ratePercent = 99;
  model.generateProductDraft.mockResolvedValue({
    text: JSON.stringify(answer),
    usage: { inputTokens: 10, outputTokens: 20, weightedTokens: 90 }
  });
  const { jobId } = await service.start(input, request);
  const result = await finish(service, jobId);
  expect(result.status).toBe("completed");
  expect(result.result!.values.rates[0]!.ratePercent).toBeNull();
  expect(result.result!.values.rates[1]!.ratePercent).toBe(answer.values.rates[1]!.ratePercent);
  expect(result.result!.warnings.some((text) => text.includes("99% удалён"))).toBe(true);
  expect(model.generateProductDraft).toHaveBeenCalledTimes(1);
});
it("does not send a paid request if sources fail or the full prompt exceeds the configured limit", async () => {
  const first = setup();
  first.parser.parseSources.mockRejectedValue(new Error("source403"));
  const started = await first.service.start(first.input, request);
  expect((await finish(first.service, started.jobId)).status).toBe("failed");
  expect(first.model.generateProductDraft).not.toHaveBeenCalled();
  const second = setup();
  second.auditor.productDraftConnectionConfig.mockResolvedValue({
    provider: "gemini",
    apiKey: "secret",
    maxInputChars: 50
  });
  const next = await second.service.start(second.input, request);
  expect((await finish(second.service, next.jobId)).error).toContain("превышают лимит");
  expect(second.model.generateProductDraft).not.toHaveBeenCalled();
});
it("accepts an explicitly uploaded text document in place of an inaccessible website", async () => {
  const { service, input, parser } = setup();
  const started = await service.start(
    {
      ...input,
      attachment: {
        name: "tariff.txt",
        mimeType: "text/plain",
        base64: Buffer.from("Официальный документ").toString("base64")
      }
    },
    request
  );
  const job = await finish(service, started.jobId);
  expect(job.status).toBe("completed");
  expect(parser.parseSources).not.toHaveBeenCalled();
  expect(job.result!.sources[0]!.kind).toBe("file");
});
it("uses manually pasted source text without fetching the blocked bank and still verifies rate evidence", async () => {
  const { service, input, parser, model, doc, answer, database } = setup();
  const sourceText = doc.text;
  parser.parseFromBuffer.mockImplementation(() =>
    new DocumentParserService().parseFromBuffer(Buffer.from(sourceText), "text/plain", "source.txt")
  );
  answer.values.rates[0]!.ratePercent = 99;
  model.generateProductDraft.mockResolvedValue({
    text: JSON.stringify(answer),
    usage: { inputTokens: 10, outputTokens: 20, weightedTokens: 90 }
  });
  const { jobId } = await service.start({ ...input, sourceText }, request);
  const job = await finish(service, jobId);
  expect(job.status).toBe("completed");
  expect(parser.parseSources).not.toHaveBeenCalled();
  expect(parser.parseFromBuffer).toHaveBeenCalledWith(
    Buffer.from(sourceText),
    "text/plain",
    "source.txt"
  );
  expect(job.result!.sources).toEqual([
    {
      id: "S1",
      url: input.sourceUrl,
      title: "Текст страницы (вставлен вручную)",
      kind: "url"
    }
  ]);
  expect(job.result!.warnings.join(" ")).toContain("Источник вставлен вручную");
  expect(job.result!.values.rates[0]!.ratePercent).toBeNull();
  expect(job.result!.values.rates[1]!.ratePercent).toBe(answer.values.rates[1]!.ratePercent);
  expect(model.generateProductDraft).toHaveBeenCalledTimes(1);
  expect(database.update).not.toHaveBeenCalled();
});
it("reports a structured 403 so the client can offer manual source entry without a paid retry", async () => {
  const { service, input, parser, model } = setup();
  parser.parseSources.mockRejectedValue(
    new SourceCollectionError("Загрузка источников: Источник вернул HTTP 403.", [], {
      stage: "sources",
      code: "HTTP_403"
    })
  );
  const { jobId } = await service.start(input, request);
  expect(await finish(service, jobId)).toMatchObject({ status: "failed", errorCode: "HTTP_403" });
  expect(model.generateProductDraft).not.toHaveBeenCalled();
});
it("collects explicitly supplied official tariff URLs from the editing instructions", async () => {
  const { service, input, parser } = setup();
  const instructions = "Дополнительный официальный тариф https://bank.example/rates.pdf";
  const { jobId } = await service.start({ ...input, instructions }, request);
  expect((await finish(service, jobId)).status).toBe("completed");
  expect(parser.parseSources).toHaveBeenCalledWith(
    input.sourceUrl,
    instructions,
    input.values.name,
    expect.any(AbortSignal)
  );
});
it("rejects short, oversized, non-text or ambiguous manual sources before any model call", async () => {
  const { service, input, model, doc } = setup();
  for (const sourceText of [42, "Ставка 15%", "x".repeat(AI_AUDITOR_LIMITS.maxInputChars + 1)])
    await expect(service.start({ ...input, sourceText }, request)).rejects.toThrow();
  await expect(
    service.start(
      {
        ...input,
        sourceText: doc.text,
        attachment: {
          name: "rates.txt",
          mimeType: "text/plain",
          base64: Buffer.from(doc.text).toString("base64")
        }
      },
      request
    )
  ).rejects.toThrow("Выберите один источник");
  expect(model.generateProductDraft).not.toHaveBeenCalled();
  expect(parseProductDraftInput({ ...input, sourceText: "  " }).sourceText).toBeUndefined();
});
it("rejects malformed identities, links, attachment formats and input flags", () => {
  const { input } = setup();
  for (const value of [
    { ...input, sourceUrl: "javascript:alert(1)" },
    { ...input, useExamples: "yes" },
    { ...input, values: { ...input.values, bankPublicId: "" } },
    { ...input, attachment: { name: "x", mimeType: "image/png", base64: "AAAA" } }
  ])
    expect(() => parseProductDraftInput(value)).toThrow();
});
it("uses published examples as presentation only while keeping source facts intact", async () => {
  const { service, input, database, model } = setup();
  const bankQuery = database.select.getMockImplementation()!();
  const samples = {
    from: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi
      .fn()
      .mockResolvedValue([
        { bankName: "Bank", productName: "Старый продукт", extra: { editorValues: input.values } }
      ])
  };
  database.select.mockReset().mockReturnValueOnce(bankQuery).mockReturnValueOnce(samples);
  const started = await service.start({ ...input, useExamples: true }, request);
  const job = await finish(service, started.jobId);
  expect(job.status).toBe("completed");
  expect(job.result!.styleExamples).toEqual([{ bankName: "Bank", productName: "Старый продукт" }]);
  const prompt = JSON.parse(model.generateProductDraft.mock.calls[0]![2]);
  expect(prompt.styleExamples).toHaveLength(1);
  expect(JSON.stringify(prompt.styleExamples)).not.toContain("ratePercent");
  expect(prompt.documents[0].text).toContain("11,75%");
});

it("cancels before source loading, enforces ownership and allows another job", async () => {
  const { service, input, auditor, parser } = setup();
  let resolveConfig!: (value: unknown) => void;
  auditor.productDraftConnectionConfig.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveConfig = resolve;
      })
  );
  const { jobId } = await service.start(input, request);
  expect(() => service.cancel(jobId, "another-owner")).toThrow("недоступно");
  expect(service.cancel(jobId, "owner").status).toBe("cancelled");
  expect(service.cancel(jobId, "owner").status).toBe("cancelled");
  resolveConfig({ provider: "gemini", apiKey: "secret" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(parser.parseSources).not.toHaveBeenCalled();
  const next = await service.start(input, request);
  expect(next.jobId).not.toBe(jobId);
  expect((await finish(service, next.jobId)).status).toBe("completed");
});
it("aborts in-flight generation and never exposes a late result or starts condition review", async () => {
  const { service, input, model, database } = setup();
  let signal!: AbortSignal;
  let resolveModel!: (value: { text: string }) => void;
  model.generateProductDraft.mockImplementationOnce((_config, _system, _prompt, activeSignal) => {
    signal = activeSignal;
    return new Promise((resolve) => {
      resolveModel = resolve;
    });
  });
  const { jobId } = await service.start(input, request);
  await vi.waitFor(() => expect(signal).toBeDefined());
  expect(service.cancel(jobId, "owner").status).toBe("cancelled");
  expect(signal.aborted).toBe(true);
  resolveModel({ text: "late model response" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(service.get(jobId, "owner")).toEqual({ jobId, status: "cancelled" });
  expect(model.reviewProductDraftConditions).not.toHaveBeenCalled();
  expect(database.insert).not.toHaveBeenCalled();
});
it("interrupts source collection and preserves already finished results", async () => {
  const { service, input, parser, model } = setup();
  let signal!: AbortSignal;
  parser.parseSources.mockImplementationOnce((_url, _instructions, _product, activeSignal) => {
    signal = activeSignal;
    return new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });
  const first = await service.start(input, request);
  await vi.waitFor(() => expect(signal).toBeDefined());
  service.cancel(first.jobId, "owner");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(model.generateProductDraft).not.toHaveBeenCalled();
  expect(service.get(first.jobId, "owner").status).toBe("cancelled");
  const next = await service.start(input, request);
  const completed = await finish(service, next.jobId);
  expect(service.cancel(next.jobId, "owner")).toEqual(completed);
});

it("does not swallow cancellation during the optional condition review", async () => {
  const { service, input, answer, model, database } = setup();
  answer.values.rates[0]!.conditions = [
    {
      id: "full",
      title: "Покупки",
      description: "Покупки от 20 000 рублей в месяц по карте банка."
    },
    { id: "short", title: "Оборот", description: "Ежемесячные покупки по карте от 20 000 рублей." }
  ];
  model.generateProductDraft.mockResolvedValue({
    text: JSON.stringify(answer),
    usage: { inputTokens: 10, outputTokens: 20, weightedTokens: 90 }
  });
  let signal!: AbortSignal;
  model.reviewProductDraftConditions.mockImplementationOnce((_config, _prompt, activeSignal) => {
    signal = activeSignal;
    return new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });
  const { jobId } = await service.start(input, request);
  await vi.waitFor(() => expect(signal).toBeDefined());
  service.cancel(jobId, "owner");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(service.get(jobId, "owner")).toEqual({ jobId, status: "cancelled" });
  expect(database.insert).not.toHaveBeenCalled();
});
